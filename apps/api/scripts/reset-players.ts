import { and, isNotNull, ne } from "drizzle-orm";
import type { Database } from "../src/db/client";
import { authRateLimits, authUsers, authVerifications, llmCalls, users } from "../src/db/schema";
import { ADMIN_EMAIL } from "./admin-account";

/**
 * Deletes every player and everything they own (ratings, seasons, days, habits, goals, chats),
 * then puts back a blank one for each account that can sign in. Logins, sessions, names, units and
 * account types are kept, so people stay signed in and land on onboarding's first step.
 * The admin account (admin-account.ts) is left alone.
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
      .where(and(isNotNull(users.authSubject), ne(users.email, ADMIN_EMAIL)));
    // Every table a player owns cascades from here (llm_calls keeps its rows, without the player).
    const deleted = await tx
      .delete(users)
      .where(ne(users.email, ADMIN_EMAIL))
      .returning({ id: users.id });
    if (keep.length) await tx.insert(users).values(keep);
    return { deleted: deleted.length, kept: keep.map((u) => u.username) };
  });
}

/** Deletes every account, login and AI usage record too. Only the admin account is left. */
export async function deleteEverything(db: Database) {
  return db.transaction(async (tx) => {
    const deleted = await tx
      .delete(users)
      .where(ne(users.email, ADMIN_EMAIL))
      .returning({ id: users.id });
    // Sessions and sign-in methods cascade.
    await tx.delete(authUsers).where(ne(authUsers.email, ADMIN_EMAIL));
    await tx.delete(authVerifications);
    await tx.delete(authRateLimits);
    await tx.delete(llmCalls);
    return { deleted: deleted.length };
  });
}
