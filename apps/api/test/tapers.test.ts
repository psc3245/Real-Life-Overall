import {
  addDays,
  statPeriod,
  type CutDetailDto,
  type CutsDto,
  type SalaryCapDto,
} from "@rlo/shared";
import { describe, expect, it } from "vitest";
import { capEntries, capLimits, cappedHabits, salaryCaps, users } from "../src/db/schema";
import { capForCoach, capForReview } from "../src/services/salary-cap-service";
import { createRatedApp, json } from "./flows";

const body = async <T>(res: Response) => (await res.json()) as T;

async function setup() {
  const t = await createRatedApp([]);
  const send = (method: string, path: string, value: unknown) =>
    t.request(path, { method, ...json(value) });
  const get = async (query = "") => body<SalaryCapDto>(await t.request(`/salary-cap${query}`));
  await send("PUT", "/salary-cap", { cap: 20 });
  const { habits, today } = await body<SalaryCapDto>(
    await send("POST", "/salary-cap/habits", {
      name: "Fast food",
      kind: "count",
      unit: "meals",
      hit: 3,
    }),
  );
  const [user] = await t.db.select().from(users);
  return {
    ...t,
    send,
    get,
    today,
    id: habits[0]!.id,
    userId: user!.id,
    weekStart: user!.weekStart,
  };
}

describe("weekly limits", () => {
  it("sets, lowers, holds and removes one without touching the cap's result", async () => {
    const t = await setup();
    const limit = (value: unknown) => t.send("PUT", `/salary-cap/habits/${t.id}/limit`, value);
    const start = statPeriod("week", t.today, t.weekStart).start;

    const set = await body<SalaryCapDto>(await limit({ weekly: 3, step: 1, everyWeeks: 1 }));
    expect(set.habits[0]!.limit).toEqual({
      weekly: 3,
      used: 0,
      step: 1,
      everyWeeks: 1,
      next: { weekly: 2, start: addDays(start, 7) },
    });
    await t.send("PUT", `/salary-cap/days/${t.today}/habits/${t.id}`, { amount: 4 });
    const over = await t.get();
    expect(over.habits[0]!.limit).toMatchObject({ used: 4 });
    expect(over.week.status).toBe("under");
    expect(await capForCoach(t.db, t.userId)).toContain("1 over this week's limit");

    // Set two weeks ago, it has stepped down twice; last week still reads what it was then.
    await t.db.update(capLimits).set({ fromDate: addDays(start, -14) });
    await t.db.update(salaryCaps).set({ fromDate: addDays(start, -14) });
    expect((await t.get()).habits[0]!.limit).toMatchObject({ weekly: 1 });
    const lastWeek = addDays(start, -7);
    expect((await t.get(`?date=${lastWeek}`)).habits[0]!.limit).toMatchObject({ weekly: 2 });
    await t.db.insert(capEntries).values({ habitId: t.id, localDate: lastWeek, amount: 2 });
    expect(await capForReview(t.db, t.userId, lastWeek)).toContain(
      "Fast food, own limit: 2 of 2 meals this week; lowering it by 1 every week",
    );

    const held = await body<SalaryCapDto>(await limit({ weekly: 1 }));
    expect(held.habits[0]!.limit).toMatchObject({ weekly: 1, next: null });
    const none = await body<SalaryCapDto>(await limit({ weekly: null }));
    expect(none.habits[0]!.limit).toBeNull();
    expect((await limit({ weekly: 2, step: 3, everyWeeks: 1 })).status).toBe(400);
  });

  it("belongs to its player", async () => {
    const t = await setup();
    const other = await t.db
      .insert(users)
      .values({ email: "other@example.com", username: "someone_else", displayName: "Other" })
      .returning();
    await t.db.update(cappedHabits).set({ userId: other[0]!.id });
    expect((await t.send("PUT", `/salary-cap/habits/${t.id}/limit`, { weekly: 2 })).status).toBe(
      404,
    );
    expect((await t.send("POST", `/salary-cap/habits/${t.id}/cut`, {})).status).toBe(404);
  });
});

describe("moving between the cap and cut", () => {
  it("cuts from the cap and back, keeping both histories", async () => {
    const t = await setup();
    await t.send("PUT", `/salary-cap/days/${t.today}/habits/${t.id}`, { amount: 2 });
    const moved = await t.send("POST", `/salary-cap/habits/${t.id}/cut`, { reason: "Energy" });
    expect(moved.status).toBe(201);
    const cut = await body<CutDetailDto>(moved);
    expect(cut).toMatchObject({
      name: "Fast food",
      reason: "Energy",
      startsOn: t.today,
      day: { slipped: false },
      before: [{ kind: "cap", from: t.today, to: t.today, detail: "About 2 meals a week" }],
    });
    // Off the cap, but what it used this week still counts.
    expect(await t.get()).toMatchObject({ habits: [], week: { total: 6 } });
    // Days it was on the cap can't become clean days.
    const early = await t.send("PATCH", `/cuts/${cut.id}`, { startsOn: addDays(t.today, -5) });
    expect(early.status).toBe(400);
    expect((await t.send("PATCH", `/cuts/${cut.id}`, { startsOn: t.today })).status).toBe(200);

    const back = await t.send("POST", `/cuts/${cut.id}/cap`, {
      name: "Fast food",
      kind: "count",
      unit: "meals",
      hit: 4,
    });
    expect(back.status).toBe(201);
    expect((await body<SalaryCapDto>(back)).habits).toMatchObject([
      { name: "Fast food", hit: 4, limit: null, before: [{ kind: "cap" }, { kind: "cut" }] },
    ]);
    expect((await body<CutsDto>(await t.request("/cuts"))).cuts).toEqual([]);
    expect(
      (await t.send("POST", `/cuts/${cut.id}/cap`, { name: "x", kind: "check", hit: 1 })).status,
    ).toBe(404);
  });

  it("asks for a cap when there isn't one, and keeps substances off it under 18", async () => {
    const t = await createRatedApp([]);
    const send = (path: string, value: unknown) =>
      t.request(path, { method: "POST", ...json(value) });
    const cut = await body<CutDetailDto>(await send("/cuts", { name: "Vaping" }));
    const move = (more = {}) =>
      send(`/cuts/${cut.id}/cap`, { name: "Vaping", kind: "check", hit: 2, ...more });
    expect((await move()).status).toBe(409);

    await t.db.update(users).set({ birthDate: addDays(cut.today, -365 * 16) });
    expect((await move({ cap: 15 })).status).toBe(400);
    // A refused move changes nothing.
    expect((await body<CutsDto>(await t.request("/cuts"))).cuts).toHaveLength(1);
    await t.db.update(users).set({ birthDate: null });
    expect(await body<SalaryCapDto>(await move({ cap: 15 }))).toMatchObject({ cap: 15 });
  });
});
