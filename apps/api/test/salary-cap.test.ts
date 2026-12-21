import {
  addDays,
  type BadgesDto,
  type DayDto,
  type HabitDto,
  type SalaryCapDto,
  statPeriod,
} from "@rlo/shared";
import { eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { capClearDays, capEntries, cappedHabits, salaryCaps, users } from "../src/db/schema";
import { bestCapStreak, capForReview } from "../src/services/salary-cap-service";
import { createRatedApp, json } from "./flows";
import { jsonResult } from "./helpers";

const body = async <T>(res: Response) => (await res.json()) as T;
const recap = jsonResult({ changes: [], narrative: "A night out.", flags: [], nextPrompts: [] });
const coachReply = jsonResult({ reply: "You have room.", suggestions: [] });

async function setup(responses: ReturnType<typeof jsonResult>[] = []) {
  const t = await createRatedApp(responses);
  const put = (path: string, value: unknown) =>
    t.request(`/salary-cap${path}`, { method: "PUT", ...json(value) });
  const add = (input: Record<string, unknown>) =>
    t.request("/salary-cap/habits", { method: "POST", ...json(input) });
  const get = async (query = "") => body<SalaryCapDto>(await t.request(`/salary-cap${query}`));
  const { today } = await get();
  const drink = { name: "Drink", kind: "count", unit: "drinks", hit: 2 };
  return { ...t, put, add, get, today, drink };
}

describe("salary cap", () => {
  it("starts empty, then adds spending up against one cap", async () => {
    const t = await setup();
    expect(await t.get()).toMatchObject({ cap: null, habits: [], week: { status: null } });

    expect((await t.put("", { cap: 10 })).status).toBe(200);
    expect((await t.add(t.drink)).status).toBe(201);
    const created = await body<SalaryCapDto>(
      await t.add({ name: "Scrolling", kind: "time", unit: "ignored", hit: 1.5 }),
    );
    expect(created.habits).toMatchObject([
      { name: "Drink", unit: "drinks", hit: 2, note: expect.stringContaining("doctor") },
      { name: "Scrolling", unit: null, hit: 1.5, note: null },
    ]);
    const [drink, scroll] = created.habits;
    await t.put(`/days/${t.today}/habits/${drink!.id}`, { amount: 3 });
    const after = await body<SalaryCapDto>(
      await t.put(`/days/${t.today}/habits/${scroll!.id}`, { amount: 120 }),
    );
    expect(after.week).toMatchObject({ total: 9, cap: 10, status: "under", result: "open" });
    expect(after.day.amounts).toEqual({ [drink!.id]: 3, [scroll!.id]: 120 });

    const over = await body<SalaryCapDto>(
      await t.put(`/days/${t.today}/habits/${drink!.id}`, { amount: 5 }),
    );
    expect(over.week).toMatchObject({ total: 13, status: "tax" });
    const cleared = await body<SalaryCapDto>(
      await t.put(`/days/${t.today}/habits/${drink!.id}`, { amount: 0 }),
    );
    expect(cleared.week.total).toBe(3);
  });

  it("reports clear days, and spending makes a day not clear", async () => {
    const t = await setup();
    await t.put("", { cap: 10 });
    const { habits } = await body<SalaryCapDto>(await t.add(t.drink));
    const reported = (dto: SalaryCapDto) => dto.week.days.find((d) => d.date === t.today)!.reported;
    expect(reported(await t.get())).toBe(false);
    const clear = await body<SalaryCapDto>(await t.put(`/days/${t.today}/clear`, { clear: true }));
    expect(clear.day.clear).toBe(true);
    expect(reported(clear)).toBe(true);
    const spent = await body<SalaryCapDto>(
      await t.put(`/days/${t.today}/habits/${habits[0]!.id}`, { amount: 1 }),
    );
    expect(spent.day.clear).toBe(false);
    expect((await t.put(`/days/${t.today}/clear`, { clear: true })).status).toBe(409);
  });

  it("edits, removes, validates, and keeps players apart", async () => {
    const t = await setup();
    await t.put("", { cap: 10 });
    const { habits } = await body<SalaryCapDto>(await t.add(t.drink));
    const id = habits[0]!.id;
    await t.put(`/days/${t.today}/habits/${id}`, { amount: 2 });
    const patch = (input: unknown, user?: string) =>
      t.request(`/salary-cap/habits/${id}`, { method: "PATCH", ...json(input), user });
    const edited = await body<SalaryCapDto>(await patch({ name: "Beer", hit: 3 }));
    expect(edited.habits[0]).toMatchObject({ name: "Beer", unit: "drinks", hit: 3 });
    expect(edited.week.total).toBe(6); // the current week follows the new hit

    expect((await patch({ hit: 1 }, "someone-else")).status).toBe(404);
    expect((await t.put("", { cap: 0 })).status).toBe(400);
    expect((await t.add({ ...t.drink, hit: 0.3 })).status).toBe(400);
    expect((await t.add({ name: "Snacks", kind: "count", unit: "calories", hit: 1 })).status).toBe(
      400,
    );
    const at = (date: string) => t.put(`/days/${date}/habits/${id}`, { amount: 1 });
    expect((await at(addDays(t.today, 1))).status).toBe(400);
    expect((await at(addDays(t.today, -10))).status).toBe(409);

    // Removing it doesn't refund the week.
    const gone = await t.request(`/salary-cap/habits/${id}`, { method: "DELETE" });
    expect(gone.status).toBe(204);
    expect(await t.get()).toMatchObject({ habits: [], week: { total: 6 } });
    expect((await at(t.today)).status).toBe(404);
  });

  it("keeps substances off the cap under 18", async () => {
    const t = await setup();
    await t.db.update(users).set({ birthDate: addDays(t.today, -365 * 16) });
    expect((await t.add(t.drink)).status).toBe(400);
    expect((await t.add({ name: "Scrolling", kind: "time", hit: 1 })).status).toBe(201);
  });

  it("stays out of regular habits", async () => {
    const t = await setup();
    await t.put("", { cap: 10 });
    const { habits } = await body<SalaryCapDto>(await t.add(t.drink));
    await t.put(`/days/${t.today}/habits/${habits[0]!.id}`, { amount: 1 });
    expect(await body<HabitDto[]>(await t.request("/habits"))).toEqual([]);
    const day = await body<DayDto>(await t.request("/days/today"));
    expect(day.habits).toEqual([]);
    expect(day.capLogged).toBe(true);
  });

  it("goes to the recap with the week so far, marks it stale, and goes to the coach", async () => {
    const t = await setup([recap, coachReply]);
    await t.put("", { cap: 10 });
    const { habits } = await body<SalaryCapDto>(await t.add(t.drink));
    const path = `/days/${t.today}/habits/${habits[0]!.id}`;
    await t.put(path, { amount: 2 });
    const done = await t.request(`/days/${t.today}/recap`, { method: "POST" });
    expect(done.status).toBe(200); // spending alone is something logged
    const daily = JSON.stringify(t.model.doGenerateCalls.at(-1)!.prompt);
    expect(daily).toContain("never call it a setback");
    expect(daily).toContain("- Drink: 2 drinks, 4 points");
    expect(daily).toContain("Week so far: 4 of 10 points, under the cap (6 left)");

    await t.put(path, { amount: 3 });
    expect((await body<DayDto>(await t.request("/days/today"))).status).toBe("stale");

    await t.request("/coach/messages", { method: "POST", ...json({ content: "Night out?" }) });
    const coach = JSON.stringify(t.model.doGenerateCalls.at(-1)!.prompt);
    expect(coach).toContain("- Drink (2 points each): 3 drinks this week");
  });

  it("builds a streak from finished weeks, with a private badge", async () => {
    const t = await setup();
    await t.add(t.drink);
    const [user] = await t.db.select().from(users).where(eq(users.username, "tester"));
    const [habit] = await t.db.select().from(cappedHabits);
    const thisWeek = statPeriod("week", t.today, user!.weekStart).start;
    const start = addDays(thisWeek, -21);
    await t.db.insert(salaryCaps).values({ userId: user!.id, fromDate: start, cap: 10 });
    // Three weeks back: over. Two back and last week: under, reported.
    await t.db.insert(capEntries).values([
      { habitId: habit!.id, localDate: start, amount: 6 },
      { habitId: habit!.id, localDate: addDays(start, 7), amount: 5 },
      { habitId: habit!.id, localDate: addDays(start, 14), amount: 1 },
    ]);
    await t.db.insert(capClearDays).values(
      [8, 9, 10, 11, 15, 16, 17, 18].map((n) => ({
        userId: user!.id,
        localDate: addDays(start, n),
      })),
    );
    const dto = await t.get();
    expect(dto.history.map((w) => [w.total, w.result])).toEqual([
      [2, "under"],
      [10, "under"],
      [12, "over"],
    ]);
    expect(dto.streak).toEqual({ current: 2, best: 2 });
    expect(await bestCapStreak(t.db, user!.id)).toBe(2);
    expect(await capForReview(t.db, user!.id, start)).toContain(
      "Total: 12 of 10 points, over the cap (2 over). 1 of 7 days reported.",
    );

    const badges = await body<BadgesDto>(await t.request("/badges"));
    expect(badges.progress.find((b) => b.key === "under-the-cap")).toMatchObject({
      value: 2,
      tier: "bronze",
    });
    await t.db.execute(
      sql`update users set birth_date = '1990-01-01', profile_visibility = 'public'`,
    );
    const profile = await t.request("/profiles/tester", { user: "tester" });
    expect(profile.status).toBe(200);
    expect(JSON.stringify(await profile.json())).not.toContain("under-the-cap");
  });
});
