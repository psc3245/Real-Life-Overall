import {
  addDays,
  type BadgesDto,
  type CutDetailDto,
  type CutEventResultDto,
  type CutsDto,
  type DayDto,
  type HabitDto,
} from "@rlo/shared";
import { sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { cutEvents, habitEntries, users } from "../src/db/schema";
import { cutsForReview } from "../src/services/cut-service";
import { createRatedApp, json } from "./flows";
import { jsonResult } from "./helpers";

const body = async <T>(res: Response) => (await res.json()) as T;
const recap = jsonResult({ changes: [], narrative: "Tough night.", flags: [], nextPrompts: [] });
const coachReply = jsonResult({ reply: "One day at a time.", suggestions: [] });

async function setup(responses: ReturnType<typeof jsonResult>[] = []) {
  const t = await createRatedApp(responses);
  const send = (method: string, path: string, value: unknown) =>
    t.request(path, { method, ...json(value) });
  const list = async (query = "") => body<CutsDto>(await t.request(`/cuts${query}`));
  const { today } = await list();
  const cut = async (input: Record<string, unknown> = {}) =>
    body<CutDetailDto>(await send("POST", "/cuts", { name: "Smoking", ...input }));
  const log = async (id: string, input: Record<string, unknown>) =>
    body<CutEventResultDto>(await send("POST", `/cuts/${id}/events`, input));
  const day = async (date = "today") => body<DayDto>(await t.request(`/days/${date}`));
  return { ...t, send, list, today, cut, log, day };
}

describe("cut habits", () => {
  it("logs urges and slips, and undo puts the day back", async () => {
    const t = await setup();
    const { id, ...created } = await t.cut({ reason: "My kids", startsOn: addDays(t.today, -10) });
    expect(created).toMatchObject({
      reason: "My kids",
      streaks: { current: 10, clean: 10, total: 10 },
    });
    const entry = async () => (await t.day()).habits[0]!.entry;

    const block = await t.log(id, { kind: "block", minutes: 1300 });
    expect(block.cut).toMatchObject({ blocks: 1, streaks: { current: 10 } });
    expect(await entry()).toEqual({ num: 0, text: null }); // reported clean so far

    const slip = await t.log(id, { kind: "slip" });
    expect(slip.cut).toMatchObject({
      streaks: { current: 0, best: 10, clean: 10, total: 11 },
      day: { slipped: true },
    });
    const tagged = await body<CutDetailDto>(
      await t.send("PATCH", `/cuts/events/${slip.eventId}`, { trigger: " Stress ", note: "" }),
    );
    expect(tagged.triggers).toEqual([{ trigger: "Stress", blocks: 0, slips: 1 }]);
    expect(tagged.events[0]).toMatchObject({ kind: "slip", trigger: "Stress", note: null });

    const undo = async (eventId: string) =>
      body<CutDetailDto>(await t.request(`/cuts/events/${eventId}`, { method: "DELETE" }));
    expect(await undo(slip.eventId)).toMatchObject({ day: { slipped: false }, blocks: 1 });
    expect(await entry()).toMatchObject({ num: 0 });
    expect(await undo(block.eventId)).toMatchObject({ blocks: 0, events: [] });
    expect(await entry()).toBeNull();
  });

  it("agrees with the regular day log", async () => {
    const t = await setup();
    const { id } = await t.cut({ startsOn: addDays(t.today, -3) });
    const save = (num: number) => t.send("PUT", `/days/${t.today}/habits/${id}`, { num });
    const get = async () => body<CutDetailDto>(await t.request(`/cuts/${id}`));

    await save(1);
    expect(await get()).toMatchObject({ otherSlips: [t.today], streaks: { slips: 1 } });
    // Undoing a block doesn't undo a slip logged elsewhere.
    const block = await t.log(id, { kind: "block" });
    await t.request(`/cuts/events/${block.eventId}`, { method: "DELETE" });
    expect((await get()).day.slipped).toBe(true);

    await t.log(id, { kind: "slip" });
    expect((await get()).otherSlips).toEqual([]);
    await save(0);
    expect(await get()).toMatchObject({ events: [], streaks: { slips: 0 } });
  });

  it("cuts an avoid habit with its history, and other edits can't undo that", async () => {
    const t = await setup();
    const make = async (config: Record<string, unknown>, type = "counter") =>
      body<HabitDto>(
        await t.send("POST", "/habits", {
          name: "Cigarettes",
          type,
          config: { direction: "avoid", ...config },
          days: [1],
          startsOn: addDays(t.today, -4),
        }),
      );
    const limited = await make({ target: 5 });
    expect((await t.send("POST", "/cuts", { habitId: limited.id })).status).toBe(400);

    const habit = await make({ target: 0, unit: "cigarettes" });
    await t.send("PUT", `/days/${addDays(t.today, -1)}/habits/${habit.id}`, { num: 2 });
    const run = await make({ direction: "build" }, "checkbox");
    const cut = await t.cut({ name: undefined, habitId: habit.id, replacementId: run.id });
    expect(cut).toMatchObject({
      id: habit.id,
      name: "Cigarettes",
      replacement: { id: run.id },
      streaks: { slips: 1, total: 4 },
    });

    // An older app saving the habit doesn't know about `cut`, or that the limit is fixed.
    const saved = await body<HabitDto>(
      await t.send("PATCH", `/habits/${habit.id}`, { config: { target: 5, cut: null } }),
    );
    expect(saved.config).toMatchObject({ target: 0, cut: { replacementId: run.id } });
    expect(saved.days).toHaveLength(7);

    const first = await t.log(habit.id, { kind: "slip" });
    await t.log(habit.id, { kind: "slip" });
    const entry = async () =>
      (await t.day()).habits.find((h) => h.habit.id === habit.id)!.entry?.num;
    expect(await entry()).toBe(2);
    await t.request(`/cuts/events/${first.eventId}`, { method: "DELETE" });
    expect(await entry()).toBe(1);
  });

  it("validates, edits, stops, and keeps players apart", async () => {
    const t = await setup();
    const status = async (input: unknown) => (await t.send("POST", "/cuts", input)).status;
    expect(await status({})).toBe(400);
    expect(await status({ name: "Calories" })).toBe(400);
    expect(await status({ name: "Gambling", startsOn: addDays(t.today, 1) })).toBe(400);
    const { id, note } = await t.cut({ name: "Alcohol" });
    expect(note).toContain("doctor");
    expect(await status({ name: "Gambling", replacementId: id })).toBe(400);

    const event = async (input: unknown, user?: string) =>
      (await t.request(`/cuts/${id}/events`, { method: "POST", ...json(input), user })).status;
    expect(await event({ kind: "slip" }, "someone-else")).toBe(404);
    expect(await event({ kind: "slip", date: addDays(t.today, 1) })).toBe(400);
    expect(await event({ kind: "slip", date: addDays(t.today, -1) })).toBe(400); // before quitting
    expect(await event({ kind: "slip", date: addDays(t.today, -20) })).toBe(409);
    const { eventId } = await t.log(id, { kind: "block" });
    const other = await t.request(`/cuts/events/${eventId}`, {
      method: "DELETE",
      user: "someone-else",
    });
    expect(other.status).toBe(404);

    const edited = await body<CutDetailDto>(
      await t.send("PATCH", `/cuts/${id}`, { reason: "Sleep", startsOn: addDays(t.today, -30) }),
    );
    expect(edited).toMatchObject({ name: "Alcohol", reason: "Sleep", streaks: { current: 30 } });

    expect((await t.request(`/cuts/${id}`, { method: "DELETE" })).status).toBe(204);
    expect((await t.list()).cuts).toEqual([]);
  });

  it("lets under-18s cut what they can't cap", async () => {
    const t = await setup();
    await t.db.update(users).set({ birthDate: addDays(t.today, -365 * 16) });
    expect((await t.send("POST", "/cuts", { name: "Vaping" })).status).toBe(201);
  });

  it("goes to the recap, the review and the coach", async () => {
    const t = await setup([recap, coachReply]);
    const { id } = await t.cut({ reason: "My kids", startsOn: addDays(t.today, -5) });
    const { eventId } = await t.log(id, { kind: "block", minutes: 1300 });
    await t.send("PATCH", `/cuts/events/${eventId}`, { trigger: "Friends" });
    expect((await t.request(`/days/${t.today}/recap`, { method: "POST" })).status).toBe(200);
    const daily = JSON.stringify(t.model.doGenerateCalls.at(-1)!.prompt);
    expect(daily).toContain(
      "- Smoking: no slip; 1 urge resisted (9:40 PM · Friends); 5 days clean going into this day",
    );

    await t.log(id, { kind: "slip" });
    expect((await t.day()).status).toBe("stale");

    await t.send("POST", "/coach/messages", { content: "Rough one" });
    const coach = JSON.stringify(t.model.doGenerateCalls.at(-1)!.prompt);
    expect(coach).toContain("- Smoking: Day one; 5 of 6 days clean; longest streak 5");
    expect(coach).toContain("My kids");

    const [user] = await t.db
      .select()
      .from(users)
      .where(sql`username = 'tester'`);
    expect(await cutsForReview(t.db, user!.id, addDays(t.today, -6), t.today)).toContain(
      "- Smoking: 1 day with a slip this week, 1 urge resisted",
    );
  });

  it("finds patterns, and earns a badge only the player sees", async () => {
    const t = await setup();
    const { id } = await t.cut({ startsOn: addDays(t.today, -40) });
    const dates = [35, 33, 31].map((n) => addDays(t.today, -n));
    await t.db
      .insert(habitEntries)
      .values(dates.map((localDate) => ({ habitId: id, localDate, valueNum: 1 })));
    await t.db.insert(cutEvents).values(
      dates.map((localDate) => ({
        habitId: id,
        localDate,
        kind: "slip" as const,
        minutes: 1400,
      })),
    );
    const detail = await body<CutDetailDto>(await t.request(`/cuts/${id}`));
    expect(detail.pattern).toBe("3 of 3 slips were after 9 PM");
    expect(detail.streaks).toMatchObject({ current: 30, best: 30, clean: 37, total: 40 });

    const badges = await body<BadgesDto>(await t.request("/badges"));
    expect(badges.progress.find((b) => b.key === "clean-sheet")).toMatchObject({
      value: 30,
      tier: "silver",
    });
    await t.db.execute(
      sql`update users set birth_date = '1990-01-01', profile_visibility = 'public'`,
    );
    const profile = await (await t.request("/profiles/tester", { user: "tester" })).text();
    expect(profile).not.toMatch(/clean-sheet|Smoking/);
  });
});
