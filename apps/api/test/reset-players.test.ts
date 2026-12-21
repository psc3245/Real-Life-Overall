import { eq, getTableName, is } from "drizzle-orm";
import { PgTable } from "drizzle-orm/pg-core";
import { expect, it } from "vitest";
import { ADMIN_EMAIL, saveAdminAccount } from "../scripts/admin-account";
import { deleteEverything, resetPlayers } from "../scripts/reset-players";
import { passwordHasher } from "../src/auth/password";
import * as schema from "../src/db/schema";
import { createRatedApp } from "./flows";

const { authAccounts, authRateLimits, authSessions, authUsers, authVerifications, users } = schema;

/** A rated player who can sign in, one who can't, and the admin account, signed in. */
async function setup() {
  const t = await createRatedApp();
  await t.request("/me", { user: "nologin" });
  await t.db.insert(authUsers).values({ id: "auth-1", name: "T", email: "t@example.test" });
  await t.db.update(users).set({ authSubject: "auth-1" }).where(eq(users.username, "tester"));
  await saveAdminAccount(t.db, "first-password");
  const [admin] = await t.db.select().from(authUsers).where(eq(authUsers.email, ADMIN_EMAIL));
  const expiresAt = new Date(Date.now() + 86_400_000);
  await t.db.insert(authSessions).values([
    { id: "s1", userId: "auth-1", token: "t1", expiresAt },
    { id: "s2", userId: admin!.id, token: "t2", expiresAt },
  ]);
  await t.db.insert(authVerifications).values({ id: "v", identifier: "i", value: "v", expiresAt });
  await t.db.insert(authRateLimits).values({ id: "r", key: "k", count: 1, lastRequest: 1 });
  return t;
}

/** Row counts of every table that isn't empty. */
async function filledTables(db: Awaited<ReturnType<typeof setup>>["db"]) {
  const filled: Record<string, number> = {};
  for (const table of Object.values(schema)) {
    if (!is(table, PgTable)) continue;
    const { length } = await db.select().from(table);
    if (length) filled[getTableName(table)] = length;
  }
  return filled;
}

it("clears every player's data but keeps logins, account types and the admin account", async () => {
  const t = await setup();
  const isAdmin = eq(users.email, ADMIN_EMAIL);
  const adminBefore = await t.db.select().from(users).where(isAdmin);

  expect(await resetPlayers(t.db)).toEqual({ deleted: 2, kept: ["tester"] });

  expect(await t.db.select().from(users).where(isAdmin)).toEqual(adminBefore);
  const [user] = await t.db.select().from(users).where(eq(users.username, "tester"));
  expect(user).toMatchObject({ authSubject: "auth-1", role: "premium", birthDate: null });
  expect(await filledTables(t.db)).toEqual({
    llm_calls: expect.any(Number),
    users: 2,
    auth_users: 2,
    auth_accounts: 1,
    auth_sessions: 2,
    auth_verifications: 1,
    auth_rate_limits: 1,
  });
  const state = (await (await t.request("/onboarding")).json()) as { stage: string };
  expect(state.stage).toBe("profile");
});

it("deletes everything except the admin account and its sign-in", async () => {
  const t = await setup();
  expect(await deleteEverything(t.db)).toEqual({ deleted: 2 });
  expect(await filledTables(t.db)).toEqual({
    users: 1,
    auth_users: 1,
    auth_accounts: 1,
    auth_sessions: 1,
  });
  expect(await t.db.select().from(users)).toMatchObject([{ email: ADMIN_EMAIL, role: "admin" }]);
});

it("gives an existing admin account a new password and signs it out", async () => {
  const t = await setup();
  expect(await saveAdminAccount(t.db, "second-password")).toEqual({ created: false });
  const accounts = await t.db.select().from(authAccounts);
  expect(accounts).toHaveLength(1);
  const verify = (password: string) =>
    passwordHasher(100_000).verify({ hash: accounts[0]!.password!, password });
  expect(await verify("second-password")).toBe(true);
  expect(await verify("first-password")).toBe(false);
  expect(await t.db.select().from(authSessions)).toMatchObject([{ id: "s1" }]);
});
