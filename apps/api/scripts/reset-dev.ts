/**
 * Resets the dev database so you can go through onboarding again:
 *   npm run db:reset:dev                   clears players' data, keeps their logins
 *   npm run db:reset:dev -- --everything   deletes the accounts and logins too
 * Add --seed to seed demo data and test accounts afterwards, and --yes to skip the question.
 *
 * Applies any missing migrations first. The admin account (admin-account.ts) always survives.
 * Seeded history goes; `seed:demo` and `seed:accounts` bring it back.
 * Uses DATABASE_URL from apps/api/.env and refuses to run on any database but dev.
 */
import { execFileSync } from "node:child_process";
import { createInterface } from "node:readline/promises";
import { ne } from "drizzle-orm";
import { createNeonDb } from "../src/db/client";
import { users } from "../src/db/schema";
import { ADMIN_EMAIL } from "./admin-account";
import { deleteEverything, resetPlayers } from "./reset-players";

/** The dev project's Neon endpoint; scripts/phone.sh checks the same one. */
const DEV_ENDPOINT = "ep-holy-brook-b5uu3zjq";

const args = process.argv.slice(2);
const unknown = args.filter((a) => !["--yes", "--everything", "--seed"].includes(a));
if (unknown.length) {
  console.error(`Unknown option: ${unknown.join(" ")}. Nothing changed.`);
  process.exit(1);
}
const everything = args.includes("--everything");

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
  const players = await db
    .select({ username: users.username })
    .from(users)
    .where(ne(users.email, ADMIN_EMAIL));
  const names = players.map((u) => u.username).join(", ");
  console.log(`Dev database ${DEV_ENDPOINT}: ${players.length} players (${names}).`);
  if (!args.includes("--yes")) {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    const answer = await rl.question(
      everything
        ? "Delete all of them for good, logins included? Everyone has to sign up again. [y/N] "
        : "Delete all their data for good? Logins are kept. [y/N] ",
    );
    rl.close();
    if (!/^y(es)?$/i.test(answer.trim())) {
      console.log("Nothing changed.");
      process.exit(0);
    }
  }
  execFileSync("npx", ["drizzle-kit", "migrate"], { stdio: "inherit" });
  if (everything) {
    const { deleted } = await deleteEverything(db);
    console.log(`Deleted ${deleted} players and every login except the admin account's.`);
  } else {
    const { deleted, kept } = await resetPlayers(db);
    console.log(
      `Cleared ${deleted} players. Ready to start over: ${kept.join(", ") || "(nobody)"}.`,
    );
  }
  if (args.includes("--seed")) {
    // Accounts go second: they also set the demo player's and rivals' account types.
    for (const script of ["seed:demo", "seed:accounts"]) {
      execFileSync("npm", ["run", "-s", script], { stdio: "inherit" });
    }
  }
} finally {
  await dispose();
}
