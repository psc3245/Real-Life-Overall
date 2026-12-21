import { eq } from "drizzle-orm";
import { expect, it } from "vitest";
import { resetPlayers } from "../scripts/reset-players";
import { authUsers, ratingEvents, seasons, users } from "../src/db/schema";
import { createRatedApp } from "./flows";

it("clears every player's data but keeps logins and account types", async () => {
  const t = await createRatedApp();
  await t.request("/me", { user: "nologin" });
  await t.db.insert(authUsers).values({ id: "auth-1", name: "T", email: "t@example.test" });
  await t.db.update(users).set({ authSubject: "auth-1" }).where(eq(users.username, "tester"));

  expect(await resetPlayers(t.db)).toEqual({ deleted: 2, kept: ["tester"] });

  const [user, ...others] = await t.db.select().from(users);
  expect(others).toEqual([]);
  expect(user).toMatchObject({ authSubject: "auth-1", role: "premium", birthDate: null });
  expect(await t.db.select().from(authUsers)).toHaveLength(1);
  expect(await t.db.select().from(seasons)).toEqual([]);
  expect(await t.db.select().from(ratingEvents)).toEqual([]);
  const state = (await (await t.request("/onboarding")).json()) as { stage: string };
  expect(state.stage).toBe("profile");
});
