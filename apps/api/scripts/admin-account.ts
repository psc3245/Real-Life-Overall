import { eq } from "drizzle-orm";
import { passwordHasher } from "../src/auth/password";
import type { Database } from "../src/db/client";
import { authAccounts, authSessions, authUsers, users } from "../src/db/schema";

/**
 * The Commissioner: an account that exists only for /admin. It never plays, and dev resets skip it
 * (reset-players.ts). `.test` addresses can't receive mail, so nobody can confirm it as theirs.
 */
export const ADMIN_EMAIL = "commissioner@accounts.test";
const USERNAME = "commissioner";
const NAME = "The Commissioner";

/** Creates the account, or gives it a new password and signs it out everywhere. */
export async function saveAdminAccount(db: Database, password: string) {
  const hash = await passwordHasher(100_000).hash(password);
  return db.transaction(async (tx) => {
    const [existing] = await tx.select().from(authUsers).where(eq(authUsers.email, ADMIN_EMAIL));
    const authId = existing?.id ?? crypto.randomUUID();
    if (existing) {
      await tx.update(authUsers).set({ emailVerified: true }).where(eq(authUsers.id, authId));
      await tx.delete(authSessions).where(eq(authSessions.userId, authId));
      await tx.delete(authAccounts).where(eq(authAccounts.userId, authId));
    } else {
      await tx
        .insert(authUsers)
        .values({ id: authId, name: NAME, email: ADMIN_EMAIL, emailVerified: true });
    }
    await tx.insert(authAccounts).values({
      id: crypto.randomUUID(),
      userId: authId,
      accountId: authId,
      providerId: "credential",
      password: hash,
    });
    await tx
      .insert(users)
      .values({
        email: ADMIN_EMAIL,
        username: USERNAME,
        displayName: NAME,
        authSubject: authId,
        role: "admin",
        premiumSince: new Date(),
      })
      .onConflictDoUpdate({ target: users.email, set: { authSubject: authId, role: "admin" } });
    return { created: !existing };
  });
}
