#!/usr/bin/env bash
# Builds the iOS app and installs it on your plugged-in iPhone.
#
#   npm run phone                uses the dev database, through this Mac's API (keep it running)
#   npm run phone -- --staging   uses the staging site and its database; works without this Mac
#   npm run phone -- --prod      puts the normal app back (https://getovr.dev)
#
# All of them install over the same app. --build-only stops before touching the phone.
set -euo pipefail
cd "$(dirname "$0")/.."

DEV_ENDPOINT="ep-holy-brook-b5uu3zjq" # the dev Neon project; see apps/api/scripts/reset-dev.ts
STAGING_ORIGIN="https://rlo-api-staging.psc3-omaha.workers.dev" # PUBLIC_URL in GitHub's staging environment
BUNDLE_ID="com.psc3245.realifeoverall"
OUT="apps/mobile/ios/build/phone"
TARGET=dev
BUILD_ONLY=
for arg in "$@"; do
  case "$arg" in
    --prod) TARGET=prod ;;
    --staging) TARGET=staging ;;
    --build-only) BUILD_ONLY=1 ;;
    *) echo "Unknown option: $arg" >&2; exit 1 ;;
  esac
done
die() { echo "✖ $*" >&2; exit 1; }
step() { printf '\n▸ %s\n' "$*"; }

find_phone() {
  local json
  json=$(mktemp)
  xcrun devicectl list devices --json-output "$json" >/dev/null 2>&1 || true
  node -e '
    const { result } = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"));
    const phones = result.devices.filter((d) =>
      d.hardwareProperties?.reality === "physical" && d.hardwareProperties?.platform === "iOS" &&
      d.connectionProperties?.transportType === "wired");
    if (phones.length === 1) console.log(phones[0].hardwareProperties.udid);
    else if (phones.length > 1) console.error("More than one iPhone is plugged in.");
  ' "$json"
  rm -f "$json"
}

PHONE=
DESTINATION="generic/platform=iOS"
if [[ -z "$BUILD_ONLY" ]]; then
  PHONE=$(find_phone)
  [[ -n "$PHONE" ]] || die "No iPhone found. Plug in one, unlock it and tap Trust."
  DESTINATION="id=$PHONE"
fi

if [[ "$TARGET" == prod ]]; then
  API_ORIGIN="https://getovr.dev"
  export EXPO_PUBLIC_WEB_URL="https://getovr.dev"
elif [[ "$TARGET" == staging ]]; then
  API_ORIGIN="$STAGING_ORIGIN"
  export EXPO_PUBLIC_WEB_URL="$STAGING_ORIGIN"
  curl -fsS -m 10 "$API_ORIGIN/api/health" >/dev/null || die "Staging isn't answering at $API_ORIGIN."
else
  # wrangler reads .dev.vars and migrations read .env: both must be dev.
  for f in apps/api/.dev.vars apps/api/.env; do
    grep -Eq "^DATABASE_URL=.*@$DEV_ENDPOINT(-pooler)?\." "$f" 2>/dev/null ||
      die "$f doesn't point at the dev database ($DEV_ENDPOINT)."
  done
  IFACE=$(route -n get default 2>/dev/null | awk '/interface:/ {print $2}')
  IP=$(ipconfig getifaddr "${IFACE:-en0}" || ipconfig getifaddr en0 || true)
  [[ -n "$IP" ]] || die "This Mac isn't on a network. Join the same Wi-Fi as the phone."
  API_ORIGIN="http://$IP:8787"
  export EXPO_PUBLIC_WEB_URL="http://$IP:5173"
  if [[ -z "$BUILD_ONLY" ]] && ! curl -fsS -m 3 "$API_ORIGIN/api/health" >/dev/null 2>&1 &&
    lsof -nP -iTCP:8787 -sTCP:LISTEN >/dev/null; then
    die "An API is running on port 8787 that the phone can't reach. Stop it (npm run dev:api) and rerun."
  fi
fi
export EXPO_PUBLIC_API_URL="$API_ORIGIN/api"

[[ -d apps/mobile/ios ]] || (cd apps/mobile && npx expo prebuild -p ios)

step "Building for $EXPO_PUBLIC_API_URL (a few minutes the first time)"
# The bundler caches the API address, so start it clean.
export EXTRA_PACKAGER_ARGS="--reset-cache"
LOG="$OUT/build.log"
mkdir -p "$OUT"
xcodebuild -workspace apps/mobile/ios/RealLifeOverall.xcworkspace -scheme RealLifeOverall \
  -configuration Release -destination "$DESTINATION" -derivedDataPath "$OUT" \
  -allowProvisioningUpdates build >"$LOG" 2>&1 ||
  { grep -E 'error:|errSec' "$LOG" | sort -u | head -20 >&2; die "Build failed. Full log: $LOG"; }
APP="$OUT/Build/Products/Release-iphoneos/RealLifeOverall.app"
grep -aq "$EXPO_PUBLIC_API_URL" "$APP/main.jsbundle" ||
  die "The build doesn't use $EXPO_PUBLIC_API_URL. Not installing it."
echo "✔ Built $APP"
[[ -z "$BUILD_ONLY" ]] || exit 0

if [[ "$TARGET" == dev ]]; then
  step "Updating the dev database's tables"
  npm run db:migrate -w @rlo/api
fi

step "Installing on the iPhone"
xcrun devicectl device install app --device "$PHONE" "$APP" >/dev/null
xcrun devicectl device process launch --device "$PHONE" "$BUNDLE_ID" >/dev/null 2>&1 ||
  echo "Installed. Unlock the phone and open the app."

if [[ "$TARGET" == prod ]]; then
  echo "✔ The phone is back on production."
  exit 0
fi
if [[ "$TARGET" == staging ]]; then
  echo "✔ The phone uses staging. Sign in with your staging account; this Mac isn't needed."
  exit 0
fi

echo "✔ The phone uses the dev database. Sign in with your dev account, on this Mac's Wi-Fi."
echo "  Start over any time, in another terminal: npm run db:reset:dev"
if curl -fsS -m 3 "$API_ORIGIN/api/health" >/dev/null 2>&1; then
  echo "  The API is already running; keep it running while you use the app."
else
  step "Starting the API. Keep this open while you use the app; Ctrl-C stops it."
  cd apps/api && exec npx wrangler dev --ip 0.0.0.0
fi
