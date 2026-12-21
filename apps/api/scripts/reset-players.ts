import { isNotNull } from "drizzle-orm";
import type { Database } from "../src/db/client";
import { users } from "../src/db/schema";

/**
 * Deletes every player and everything they own (ratings, seasons, days, habits, goals, chats),
 * then puts back a blank one for each account that can sign in. Logins, sessions, names, units and
 * account types are kept, so people stay signed in and land on onboarding's first step.
 */
export async function resetPlayers(db: Database) {
  return db.transaction(async (tx) => {
    const keep = await tx
      .select({
        email: users.email,
        username: users.username,
        displayName: users.displayName,
        timezone: users.timezone,
        weekStart: users.weekStart,
        unitSystem: users.unitSystem,
        authSubject: users.authSubject,
        role: users.role,
        premiumSince: users.premiumSince,
      })
      .from(users)
      .where(isNotNull(users.authSubject));
    // Every table a player owns cascades from here (llm_calls keeps its rows, without the player).
    const deleted = await tx.delete(users).returning({ id: users.id });
    if (keep.length) await tx.insert(users).values(keep);
    return { deleted: deleted.length, kept: keep.map((u) => u.username) };
  });
}
