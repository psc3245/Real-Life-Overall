/**
 * Resets the dev database so you can go through onboarding again:
 *   npm run db:reset:dev            (asks first)
 *   npm run db:reset:dev -- --yes   (doesn't)
 *
 * Applies any missing migrations, then clears every player's data and keeps the logins (see
 * reset-players.ts). Seeded history goes too; `seed:demo` and `seed:accounts` bring it back.
 * Uses DATABASE_URL from apps/api/.env and refuses to run on any database but dev.
 */
import { execFileSync } from "node:child_process";
import { createInterface } from "node:readline/promises";
import { createNeonDb } from "../src/db/client";
import { users } from "../src/db/schema";
import { resetPlayers } from "./reset-players";

/** The dev project's Neon endpoint; scripts/phone.sh checks the same one. */
const DEV_ENDPOINT = "ep-holy-brook-b5uu3zjq";

const url = process.env.DATABASE_URL ?? "";
const endpoint = URL.canParse(url) ? new URL(url).hostname.split(".")[0]! : "";
if (endpoint.replace(/-pooler$/, "") !== DEV_ENDPOINT) {
  console.error(
    `Not the dev database (${endpoint || "DATABASE_URL is not set"}). Nothing changed.`,
  );
  process.exit(1);
}

const { db, dispose } = createNeonDb(url);
try {
  const names = (await db.select({ username: users.username }).from(users)).map((u) => u.username);
  console.log(`Dev database ${DEV_ENDPOINT}: ${names.length} players (${names.join(", ")}).`);
  if (!process.argv.includes("--yes")) {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    const answer = await rl.question("Delete all their data for good? Logins are kept. [y/N] ");
    rl.close();
    if (!/^y(es)?$/i.test(answer.trim())) {
      console.log("Nothing changed.");
      process.exit(0);
    }
  }
  execFileSync("npx", ["drizzle-kit", "migrate"], { stdio: "inherit" });
  const { deleted, kept } = await resetPlayers(db);
  console.log(`Cleared ${deleted} players. Ready to start over: ${kept.join(", ") || "(nobody)"}.`);
} finally {
  await dispose();
}
