import {
  addDays,
  capHabitProblem,
  capRoom,
  capSafetyNote,
  capStreak,
  capWeek,
  describeHit,
  formatCapAmount,
  formatPoints,
  isEditableDate,
  isValidDate,
  limitForWeek,
  limitProblem,
  limitStep,
  limitText,
  localDateIn,
  MAX_CAP_AMOUNT,
  MAX_CAPPED_HABITS,
  statPeriod,
  TAPER_EVERY_LABELS,
  valueForWeek,
  type CapFacts,
  type CapHabitDto,
  type CapStatus,
  type CapWeekDto,
  type CapLimitDto,
  type CapLimitRow,
  type createCapHabitBodySchema,
  type SalaryCapDto,
  type setCapLimitBodySchema,
  type updateCapHabitBodySchema,
} from "@rlo/shared";
import type { z } from "zod";
import type { Database, Executor } from "../db/client";
import { badRequest, conflict, notFound } from "../errors";
import * as dayRepo from "../repos/day-repo";
import * as pauseRepo from "../repos/pause-repo";
import * as capRepo from "../repos/salary-cap-repo";
import * as userRepo from "../repos/user-repo";
import type { PublicUser } from "../repos/user-repo";
import { pausedOn } from "./decay-service";
import { loadPhases } from "./habit-phases";

/** The Salary Cap (DESIGN.md §7.17): a weekly budget for bad habits the player is moderating. */

/** Finished weeks shown in the history. */
const HISTORY_WEEKS = 8;

async function load(db: Database, userId: string) {
  const user = await userRepo.findById(db, userId);
  if (!user) throw notFound("User not found");
  const today = localDateIn(user.timezone);
  const [caps, habits, hits, limits, entries, clearDays, pauses] = await Promise.all([
    capRepo.findCaps(db, userId),
    capRepo.findHabits(db, userId),
    capRepo.findHits(db, userId),
    capRepo.findLimits(db, userId),
    capRepo.findEntriesBetween(db, userId, "1970-01-01", today),
    capRepo.findClearDays(db, userId),
    pauseRepo.findByUser(db, userId),
  ]);
  const facts: CapFacts = {
    today,
    caps,
    habits: habits.map((h) => ({
      id: h.id,
      name: h.name,
      kind: h.kind,
      unit: h.unit,
      hits: hits.filter((x) => x.habitId === h.id),
    })),
    entries,
    clearDays: new Set(clearDays),
    isPaused: pausedOn(pauses),
  };
  return { user, today, habits, limits, facts };
}

/** A habit's own limit for a week, with what the week used. */
function limitFor(
  limits: ({ habitId: string } & CapLimitRow)[],
  week: CapWeekDto,
  habitId: string,
): CapLimitDto | null {
  const limit = limitForWeek(
    limits.filter((l) => l.habitId === habitId),
    week.start,
  );
  return limit && { ...limit, used: week.items.find((i) => i.habitId === habitId)?.amount ?? 0 };
}

const weekStartOf = (date: string, weekStart: number) => statPeriod("week", date, weekStart).start;

/** Every week from the one the first cap was set in through this one, oldest first. */
function allWeeks(facts: CapFacts, weekStart: number): CapWeekDto[] {
  if (!facts.caps.length) return [];
  const first = facts.caps.map((c) => c.fromDate).sort()[0]!;
  const weeks: CapWeekDto[] = [];
  for (let d = weekStartOf(first, weekStart); d <= facts.today; d = addDays(d, 7)) {
    weeks.push(capWeek(facts, d));
  }
  return weeks;
}

export async function getSalaryCap(
  db: Database,
  userId: string,
  date?: string,
): Promise<SalaryCapDto> {
  const { user, today, habits, limits, facts } = await load(db, userId);
  const day = date ?? today;
  if (!isValidDate(day) || day > today) throw badRequest("Invalid date");
  const weekEnd = statPeriod("week", today, user.weekStart).end;
  const weeks = allWeeks(facts, user.weekStart);
  const week = capWeek(facts, weekStartOf(day, user.weekStart));
  const active = habits.filter((h) => !h.archivedAt);
  const phases = active.some((h) => h.movedFromHabitId) ? await loadPhases(db, user) : null;
  return {
    today,
    cap: valueForWeek(facts.caps, weekEnd)?.cap ?? null,
    habits: active.map((h) => ({
      id: h.id,
      name: h.name,
      kind: h.kind,
      unit: h.unit,
      hit: valueForWeek(facts.habits.find((f) => f.id === h.id)!.hits, weekEnd)?.hit ?? 0,
      note: capSafetyNote(h.name, h.unit),
      limit: limitFor(limits, week, h.id),
      before: phases?.beforeCapped(h) ?? [],
    })),
    day: {
      date: day,
      editable: isEditableDate(day, today),
      clear: facts.clearDays.has(day),
      amounts: Object.fromEntries(
        facts.entries.filter((e) => e.date === day).map((e) => [e.habitId, e.amount]),
      ),
    },
    week,
    streak: capStreak(weeks.map((w) => w.result)),
    history: weeks
      .filter((w) => w.result !== "open")
      .slice(-HISTORY_WEEKS)
      .reverse()
      .map(({ start, end, cap, total, status, result }) => ({
        start,
        end,
        cap,
        total,
        status,
        result,
      })),
  };
}

export async function bestCapStreak(db: Database, userId: string): Promise<number> {
  if (!(await capRepo.findCaps(db, userId)).length) return 0;
  const { user, facts } = await load(db, userId);
  return capStreak(allWeeks(facts, user.weekStart).map((w) => w.result)).best;
}

/** Applies to the current week and later ones; past weeks keep theirs. */
export async function setCap(db: Database, userId: string, cap: number) {
  const user = await userRepo.findById(db, userId);
  if (!user) throw notFound("User not found");
  await capRepo.setCap(db, userId, localDateIn(user.timezone), cap);
  return getSalaryCap(db, userId);
}

/** Adds a habit to the cap in a transaction. `extra` links one that used to be cut. */
export async function insertCapHabit(
  tx: Executor,
  user: PublicUser,
  input: z.output<typeof createCapHabitBodySchema>,
  extra: { movedFromHabitId?: string } = {},
) {
  const problem = capHabitProblem(input, user.ageStatus === "minor");
  if (problem) throw badRequest(problem);
  const active = (await capRepo.findHabits(tx, user.id)).filter((h) => !h.archivedAt);
  if (active.length >= MAX_CAPPED_HABITS) {
    throw conflict(`Up to ${MAX_CAPPED_HABITS} habits on the cap at a time`);
  }
  const habit = await capRepo.insertHabit(tx, {
    userId: user.id,
    name: input.name,
    kind: input.kind,
    unit: input.kind === "count" ? input.unit || "times" : null,
    ...extra,
  });
  await capRepo.setHit(tx, habit.id, localDateIn(user.timezone), input.hit);
}

export async function createCapHabit(
  db: Database,
  userId: string,
  input: z.output<typeof createCapHabitBodySchema>,
) {
  const user = await userRepo.findById(db, userId);
  if (!user) throw notFound("User not found");
  await db.transaction((tx) => insertCapHabit(tx, user, input));
  return getSalaryCap(db, userId);
}

export async function requireHabit(db: Database, userId: string, id: string) {
  const habit = await capRepo.findHabit(db, userId, id);
  if (!habit || habit.archivedAt) throw notFound("Habit not found");
  return habit;
}

export async function updateCapHabit(
  db: Database,
  userId: string,
  id: string,
  input: z.output<typeof updateCapHabitBodySchema>,
) {
  const [habit, user] = await Promise.all([
    requireHabit(db, userId, id),
    userRepo.findById(db, userId),
  ]);
  if (!user) throw notFound("User not found");
  const name = input.name ?? habit.name;
  const unit =
    habit.kind !== "count" ? null : input.unit === undefined ? habit.unit : input.unit || "times";
  if (name !== habit.name || unit !== habit.unit) {
    const problem = capHabitProblem({ name, unit }, user.ageStatus === "minor");
    if (problem) throw badRequest(problem);
  }
  await db.transaction(async (tx) => {
    await capRepo.updateHabit(tx, id, { name, unit });
    if (input.hit !== undefined) {
      await capRepo.setHit(tx, id, localDateIn(user.timezone), input.hit);
    }
  });
  return getSalaryCap(db, userId);
}

/** Applies from the current week on, like the cap. A step starts a taper from this week's limit. */
export async function setCapLimit(
  db: Database,
  userId: string,
  id: string,
  input: z.output<typeof setCapLimitBodySchema>,
) {
  const [habit, user] = await Promise.all([
    requireHabit(db, userId, id),
    userRepo.findById(db, userId),
  ]);
  if (!user) throw notFound("User not found");
  const problem = limitProblem(habit.kind, input);
  if (problem) throw badRequest(problem);
  await capRepo.setLimit(db, id, localDateIn(user.timezone), input);
  return getSalaryCap(db, userId);
}

/** Off the list; what it already cost stays in its weeks. */
export async function removeCapHabit(db: Database, userId: string, id: string) {
  await requireHabit(db, userId, id);
  await capRepo.updateHabit(db, id, { archivedAt: new Date() });
}

async function requireEditable(db: Database, userId: string, date: string) {
  const user = await userRepo.findById(db, userId);
  if (!user) throw notFound("User not found");
  const today = localDateIn(user.timezone);
  if (!isValidDate(date)) throw badRequest("Invalid date");
  if (date > today) throw badRequest("Can't log days in the future");
  if (!isEditableDate(date, today)) {
    throw conflict("That day is past the backfill window and can no longer be edited");
  }
}

/** What a habit used on a day; 0 clears it. Using anything makes the day no longer clear. */
export async function saveCapEntry(
  db: Database,
  userId: string,
  date: string,
  habitId: string,
  amount: number,
) {
  await requireEditable(db, userId, date);
  const habit = await requireHabit(db, userId, habitId);
  if (amount > MAX_CAP_AMOUNT[habit.kind]) {
    throw badRequest(
      habit.kind === "check"
        ? "Mark it yes or no"
        : `Enter a number up to ${MAX_CAP_AMOUNT[habit.kind]}`,
    );
  }
  await db.transaction(async (tx) => {
    if (amount > 0) {
      await capRepo.setEntry(tx, habitId, date, amount);
      await capRepo.setClear(tx, userId, date, false);
    } else {
      await capRepo.deleteEntry(tx, habitId, date);
    }
    await dayRepo.markStaleIfRecapped(tx, userId, date);
  });
  return getSalaryCap(db, userId, date);
}

export async function setCapClear(db: Database, userId: string, date: string, clear: boolean) {
  await requireEditable(db, userId, date);
  if (clear && (await capRepo.findEntriesBetween(db, userId, date, date)).length) {
    throw conflict("Something is logged that day already");
  }
  await capRepo.setClear(db, userId, date, clear);
  return getSalaryCap(db, userId, date);
}

// What the model sees. The headings carry the rules, so every call reads the cap the same way.

const CAP_RULES =
  "bad habits the user chose to moderate, not quit, on a weekly points budget they set. " +
  "Spending within the cap is planned: never call it a setback or a slip";

export const SALARY_CAP_HEADING =
  `Salary Cap (${CAP_RULES}, and don't lower a rating for it by itself; real consequences they ` +
  "describe still count. Being over the cap is weighed once, in the weekly review, so don't " +
  "lower anything for it here. State it plainly, without shame)";

export const SALARY_CAP_WEEK_HEADING =
  `Salary Cap this week (${CAP_RULES}. If they finished over, weigh that once here, against how ` +
  "far over they were; the daily recaps didn't. Under the cap with most days reported is " +
  "self-control worth noting. Unreported days are unknown, not clean. A habit may have its own " +
  "weekly limit, which they may be lowering step by step: note progress or a miss in a sentence, " +
  "but it doesn't change the result against the cap. State it plainly, without " +
  "shame, and never propose earning room with exercise or good habits)";

export const SALARY_CAP_COACH_HEADING =
  `Salary Cap (${CAP_RULES}. They log it and change it themselves on the Habits page; you have no ` +
  "tool for it. Help them plan the room they have left. A habit can also have its own weekly " +
  "limit, lowered in steps if they choose; at zero they can move it to quitting there. " +
  "Never shame them, suggest earning room " +
  "with exercise or good habits, or put calories or body weight on it. For alcohol or drugs, " +
  "never write a plan for cutting down or stopping: heavy use can be dangerous to stop suddenly, " +
  "so point them to a doctor)";

const STATUS_WORDS: Record<CapStatus, string> = {
  under: "under the cap",
  over: "over the cap",
  tax: "well over the cap",
};

const renderTotal = (week: CapWeekDto) =>
  week.cap === null || week.status === null
    ? `${formatPoints(week.total)} points (no cap set)`
    : `${formatPoints(week.total)} of ${week.cap} points, ${STATUS_WORDS[week.status]}` +
      ` (${capRoom(week.total, week.cap)})`;

/** "4 of 6 drinks this week; lowering it by 1 every week". */
const renderLimit = (h: Pick<CapHabitDto, "kind" | "unit"> & { limit: CapLimitDto }) =>
  limitText(h) +
  (h.limit.step && h.limit.everyWeeks
    ? `; lowering it by ${limitStep(h.kind, h.limit.step)} ` +
      TAPER_EVERY_LABELS[h.limit.everyWeeks]
    : "");

const renderItems = (week: CapWeekDto) =>
  week.items.map(
    (i) =>
      `- ${i.name}: ${formatCapAmount(i.kind, i.unit, i.amount)}, ${formatPoints(i.points)} points`,
  );

/** The day's spending and the week's total as of that day; null with nothing reported. */
export async function capForRecap(db: Database, userId: string, date: string) {
  const { user, facts } = await load(db, userId);
  const spent = facts.entries.filter((e) => e.date === date);
  if (!spent.length && !facts.clearDays.has(date)) return null;
  const start = weekStartOf(date, user.weekStart);
  const soFar = { ...facts, entries: facts.entries.filter((e) => e.date <= date) };
  const week = capWeek(soFar, start);
  const today = capWeek({ ...facts, entries: spent }, start);
  return [
    spent.length ? "This day:" : "This day: reported nothing to log.",
    ...renderItems(today),
    `Week so far: ${renderTotal(week)}`,
  ].join("\n");
}

/** A finished week for the weekly review; null when the cap wasn't in use. */
export async function capForReview(db: Database, userId: string, weekStart: string) {
  const { facts, habits, limits } = await load(db, userId);
  const week = capWeek(facts, weekStart);
  const reported = week.days.filter((d) => d.reported).length;
  if (week.cap === null || !reported) return null;
  return [
    `Total: ${renderTotal(week)}. ${reported} of 7 days reported.`,
    ...renderItems(week),
    ...habits.flatMap((h) => {
      // Moved or removed part way through the week: its limit no longer means anything.
      const limit = h.archivedAt ? null : limitFor(limits, week, h.id);
      return limit ? [`- ${h.name}, own limit: ${renderLimit({ ...h, limit })}`] : [];
    }),
  ].join("\n");
}

/** This week and the habits on the cap; null when there are none. */
export async function capForCoach(db: Database, userId: string) {
  const { cap, habits, week, streak } = await getSalaryCap(db, userId);
  if (!habits.length) return null;
  return [
    `This week so far: ${cap === null ? "no cap set yet" : renderTotal(week)}. ` +
      `Weeks in a row under the cap: ${streak.current}.`,
    ...habits.map((h) => {
      const used = week.items.find((i) => i.habitId === h.id);
      return (
        `- ${h.name} (${describeHit(h.kind, h.hit)}): ` +
        (used ? `${formatCapAmount(h.kind, h.unit, used.amount)} this week` : "none this week") +
        (h.limit ? `. Own limit: ${renderLimit({ ...h, limit: h.limit })}` : "")
      );
    }),
  ].join("\n");
}
