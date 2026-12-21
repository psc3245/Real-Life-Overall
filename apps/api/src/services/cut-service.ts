import {
  ALL_DAYS,
  canCut,
  capSafetyNote,
  cleanText,
  cleanTotalText,
  cutEventText,
  cutHabitProblem,
  cutPattern,
  cutStreaks,
  cutTriggers,
  isAvoid,
  isCut,
  isEditableDate,
  isSlip,
  isValidDate,
  localDateIn,
  MAX_CUT_EVENTS_A_DAY,
  MAX_CUTS,
  normalizeHabitConfig,
  type createCutBodySchema,
  type createCutEventBodySchema,
  type CutDetailDto,
  type CutDto,
  type CutEventDto,
  type CutEventResultDto,
  type CutsDto,
  type HabitConfig,
  type HabitCut,
  type updateCutBodySchema,
  type updateCutEventBodySchema,
} from "@rlo/shared";
import type { z } from "zod";
import type { Database, Executor } from "../db/client";
import { badRequest, conflict, notFound } from "../errors";
import * as cutRepo from "../repos/cut-repo";
import type { CutEventRow } from "../repos/cut-repo";
import * as dayRepo from "../repos/day-repo";
import * as habitRepo from "../repos/habit-repo";
import type { HabitRow } from "../repos/habit-repo";
import * as userRepo from "../repos/user-repo";
import type { PublicUser } from "../repos/user-repo";
import { invalidateDecay } from "./decay-service";
import { loadPhases } from "./habit-phases";
import { archiveHabit } from "./habit-service";

/**
 * Bad habits the player is quitting (DESIGN.md §7.17). Each is an avoid habit, so entries, recaps,
 * goals and Souls runs already treat a slip as a slip. This adds the reason, blocks and triggers.
 */

/** Quit dates can be backfilled, within reason. */
const EARLIEST_START = "1950-01-01";

const configOf = (h: HabitRow) => h.config as HabitConfig;

const toEventDto = (e: CutEventRow): CutEventDto => ({
  id: e.id,
  kind: e.kind,
  date: e.localDate,
  minutes: e.minutes,
  trigger: e.trigger,
  note: e.note,
});

async function todayOf(db: Database, userId: string) {
  const user = await userRepo.findById(db, userId);
  if (!user) throw notFound("User not found");
  return localDateIn(user.timezone);
}

interface Loaded {
  habit: HabitRow;
  cut: HabitCut;
  replacement: { id: string; name: string } | null;
  slipDates: string[];
  events: CutEventDto[];
}

/** The player's active cut habits with everything logged on them up to today. */
async function load(
  db: Database,
  userId: string,
): Promise<{ user: PublicUser; today: string; cuts: Loaded[] }> {
  const [user, all] = await Promise.all([
    userRepo.findById(db, userId),
    habitRepo.findAllByUser(db, userId),
  ]);
  if (!user) throw notFound("User not found");
  const today = localDateIn(user.timezone);
  const habits = all.filter((h) => !h.archivedAt && isCut(configOf(h)));
  const ids = habits.map((h) => h.id);
  const [entries, events] = await Promise.all([
    habitRepo.findEntriesBetween(db, ids, EARLIEST_START, today),
    cutRepo.findEvents(db, ids),
  ]);
  return {
    user,
    today,
    cuts: habits.map((habit) => {
      const cut = configOf(habit).cut!;
      const other = all.find((h) => h.id === cut.replacementId && !h.archivedAt);
      return {
        habit,
        cut,
        replacement: other ? { id: other.id, name: other.name } : null,
        slipDates: entries
          .filter(
            (e) =>
              e.habitId === habit.id &&
              e.localDate >= habit.startsOn &&
              isSlip(habit.type, configOf(habit), { num: e.valueNum, text: e.valueText }),
          )
          .map((e) => e.localDate),
        events: events
          .filter((e) => e.habitId === habit.id && e.localDate >= habit.startsOn)
          .map(toEventDto),
      };
    }),
  };
}

function toCutDto(c: Loaded, today: string, date: string): CutDto {
  return {
    id: c.habit.id,
    name: c.habit.name,
    reason: c.cut.reason,
    replacement: c.replacement,
    startsOn: c.habit.startsOn,
    note: capSafetyNote(c.habit.name),
    streaks: cutStreaks(c.habit.startsOn, today, c.slipDates),
    blocks: c.events.filter((e) => e.kind === "block").length,
    day: {
      started: c.habit.startsOn <= date,
      slipped: c.slipDates.includes(date),
      events: c.events.filter((e) => e.date === date),
    },
  };
}

export async function listCuts(db: Database, userId: string, date?: string): Promise<CutsDto> {
  const { today, cuts } = await load(db, userId);
  const day = date ?? today;
  if (!isValidDate(day) || day > today) throw badRequest("Invalid date");
  return {
    today,
    date: day,
    editable: isEditableDate(day, today),
    cuts: cuts.map((c) => toCutDto(c, today, day)),
  };
}

export async function getCut(db: Database, userId: string, id: string): Promise<CutDetailDto> {
  const { user, today, cuts } = await load(db, userId);
  const c = cuts.find((x) => x.habit.id === id);
  if (!c) throw notFound("Habit not found");
  const before = c.habit.movedFromCapId ? (await loadPhases(db, user)).beforeCut(c.habit) : [];
  const detailed = new Set(c.events.filter((e) => e.kind === "slip").map((e) => e.date));
  return {
    ...toCutDto(c, today, today),
    today,
    events: [...c.events].reverse(),
    otherSlips: c.slipDates
      .filter((d) => !detailed.has(d))
      .sort()
      .reverse(),
    triggers: cutTriggers(c.events),
    pattern: cutPattern(c.events),
    before,
  };
}

export async function bestCleanStreak(db: Database, userId: string): Promise<number> {
  const { today, cuts } = await load(db, userId);
  return Math.max(0, ...cuts.map((c) => cutStreaks(c.habit.startsOn, today, c.slipDates).best));
}

export function checkCutRoom(habits: HabitRow[]) {
  if (habits.filter((h) => !h.archivedAt && isCut(configOf(h))).length >= MAX_CUTS) {
    throw conflict(`Up to ${MAX_CUTS} habits at a time`);
  }
}

function checkStart(startsOn: string, today: string) {
  if (startsOn > today) throw badRequest("Pick today or an earlier day");
  if (startsOn < EARLIEST_START) throw badRequest("Pick a later day");
}

/** The habit to do instead has to be one the player is building. */
export function checkReplacement(habits: HabitRow[], id: string | null) {
  if (!id) return;
  const habit = habits.find((h) => h.id === id && !h.archivedAt);
  if (!habit || isAvoid(configOf(habit))) throw badRequest("Pick one of your regular habits");
}

export async function createCut(
  db: Database,
  userId: string,
  input: z.output<typeof createCutBodySchema>,
): Promise<CutDetailDto> {
  const [today, habits] = await Promise.all([
    todayOf(db, userId),
    habitRepo.findAllByUser(db, userId),
  ]);
  const active = habits.filter((h) => !h.archivedAt);
  checkCutRoom(habits);
  if (input.startsOn) checkStart(input.startsOn, today);
  checkReplacement(habits, input.replacementId);
  const cut: HabitCut = { reason: input.reason, replacementId: input.replacementId };

  const existing = input.habitId ? active.find((h) => h.id === input.habitId) : undefined;
  if (input.habitId && !existing) throw notFound("Habit not found");
  const name = input.name ?? existing!.name;
  const problem = cutHabitProblem(name);
  if (problem) throw badRequest(problem);

  if (existing) {
    if (!canCut({ ...existing, config: configOf(existing) })) {
      throw badRequest("Only an avoid habit with no daily allowance can be cut");
    }
    await habitRepo.update(db, existing.id, {
      name,
      // Quitting has no days off.
      days: ALL_DAYS,
      config: normalizeHabitConfig(existing.type, { ...configOf(existing), cut }),
      ...(input.startsOn && { startsOn: input.startsOn }),
    });
    return getCut(db, userId, existing.id);
  }
  const created = await habitRepo.insert(db, {
    userId,
    name,
    type: "checkbox",
    config: normalizeHabitConfig("checkbox", { direction: "avoid", cut }),
    days: ALL_DAYS,
    startsOn: input.startsOn ?? today,
    sortOrder: habits.length,
  });
  return getCut(db, userId, created.id);
}

export async function requireCut(db: Database, userId: string, id: string) {
  const habit = await habitRepo.findById(db, userId, id);
  if (!habit || habit.archivedAt || !isCut(configOf(habit))) throw notFound("Habit not found");
  return habit;
}

export async function updateCut(
  db: Database,
  userId: string,
  id: string,
  input: z.output<typeof updateCutBodySchema>,
): Promise<CutDetailDto> {
  const habit = await requireCut(db, userId, id);
  if (input.name && input.name !== habit.name) {
    const problem = cutHabitProblem(input.name);
    if (problem) throw badRequest(problem);
  }
  if (input.startsOn && input.startsOn !== habit.startsOn) {
    checkStart(input.startsOn, await todayOf(db, userId));
    // Before it moved, what was used is on the cap, so those days can't count as clean.
    if (habit.movedFromCapId) {
      const user = await userRepo.findById(db, userId);
      if (input.startsOn < localDateIn(user!.timezone, habit.createdAt)) {
        throw badRequest("It was on the cap before then");
      }
    }
  }
  if (input.replacementId) {
    checkReplacement(await habitRepo.findAllByUser(db, userId), input.replacementId);
  }
  const config = configOf(habit);
  await habitRepo.update(db, id, {
    config: {
      ...config,
      cut: {
        reason: input.reason ?? config.cut!.reason,
        replacementId:
          input.replacementId === undefined ? config.cut!.replacementId : input.replacementId,
      },
    },
    ...(input.name && { name: input.name }),
    ...(input.startsOn && { startsOn: input.startsOn }),
  });
  return getCut(db, userId, id);
}

/** Off the list; history is kept, like any archived habit. */
export async function stopCut(db: Database, userId: string, id: string) {
  await requireCut(db, userId, id);
  await archiveHabit(db, userId, id);
}

async function requireEditable(db: Database, userId: string, date: string) {
  const today = await todayOf(db, userId);
  if (date > today) throw badRequest("Can't log days in the future");
  if (!isEditableDate(date, today)) {
    throw conflict("That day is past the backfill window and can no longer be edited");
  }
}

/** A day changed: its recap is out of date, and so is decay on anything the habit is linked to. */
async function touchDay(db: Database, userId: string, date: string) {
  await dayRepo.markStaleIfRecapped(db, userId, date);
  await invalidateDecay(db, userId, date);
}

async function entryOn(db: Executor, habitId: string, date: string) {
  const [entry] = await habitRepo.findEntriesOn(db, [habitId], date);
  return entry ?? null;
}

/**
 * Logs an urge resisted or a slip. The habit's entry follows: a slip crosses its line, and a block
 * on a day with nothing logged reports the day as clean so far.
 */
export async function logCutEvent(
  db: Database,
  userId: string,
  id: string,
  input: z.output<typeof createCutEventBodySchema>,
): Promise<CutEventResultDto> {
  const habit = await requireCut(db, userId, id);
  const date = input.date ?? (await todayOf(db, userId));
  await requireEditable(db, userId, date);
  if (date < habit.startsOn) throw badRequest(`You quit on ${habit.startsOn}`);
  if ((await cutRepo.findEventsOn(db, id, date)).length >= MAX_CUT_EVENTS_A_DAY) {
    throw conflict("That's a lot for one day. Add the rest to a note");
  }
  const event = await db.transaction(async (tx) => {
    const entry = await entryOn(tx, id, date);
    if (input.kind === "slip") {
      const num = habit.type === "counter" ? (entry?.valueNum ?? 0) + 1 : 1;
      await habitRepo.upsertEntry(tx, id, date, {
        valueNum: num,
        valueText: entry?.valueText ?? null,
      });
    } else if (!entry) {
      await habitRepo.upsertEntry(tx, id, date, { valueNum: 0, valueText: null });
    }
    return cutRepo.insertEvent(tx, {
      habitId: id,
      localDate: date,
      kind: input.kind,
      minutes: input.minutes,
    });
  });
  await touchDay(db, userId, date);
  return { cut: await getCut(db, userId, id), eventId: event.id };
}

async function requireEvent(db: Database, userId: string, eventId: string) {
  const event = await cutRepo.findEvent(db, userId, eventId);
  if (!event) throw notFound("Entry not found");
  const habit = await requireCut(db, userId, event.habitId);
  await requireEditable(db, userId, event.localDate);
  return { event, habit };
}

export async function updateCutEvent(
  db: Database,
  userId: string,
  eventId: string,
  input: z.output<typeof updateCutEventBodySchema>,
): Promise<CutDetailDto> {
  const { event, habit } = await requireEvent(db, userId, eventId);
  await cutRepo.updateEvent(db, eventId, input);
  await dayRepo.markStaleIfRecapped(db, userId, event.localDate);
  return getCut(db, userId, habit.id);
}

/** Undo: the entry goes back to what the day's other blocks and slips say. */
export async function removeCutEvent(
  db: Database,
  userId: string,
  eventId: string,
): Promise<CutDetailDto> {
  const { event, habit } = await requireEvent(db, userId, eventId);
  const date = event.localDate;
  await db.transaction(async (tx) => {
    await cutRepo.deleteEvent(tx, eventId);
    const left = await cutRepo.findEventsOn(tx, habit.id, date);
    const entry = await entryOn(tx, habit.id, date);
    if (!entry) return;
    const value = { num: entry.valueNum, text: entry.valueText };
    const slipped = isSlip(habit.type, configOf(habit), value);
    // A slip logged elsewhere (the day log, the coach) isn't this block's to undo.
    if (event.kind === "block" && slipped) return;
    const amount =
      event.kind === "block"
        ? 0
        : habit.type === "counter"
          ? Math.max(0, (entry.valueNum ?? 0) - 1)
          : left.some((e) => e.kind === "slip")
            ? 1
            : 0;
    if (amount === 0 && !left.length) await habitRepo.deleteEntry(tx, habit.id, date);
    else {
      await habitRepo.upsertEntry(tx, habit.id, date, {
        valueNum: amount,
        valueText: entry.valueText,
      });
    }
  });
  await touchDay(db, userId, date);
  return getCut(db, userId, habit.id);
}

// What the model sees. The headings carry the rules, so every call reads cuts the same way.

const CUT_RULES = "bad habits the user is quitting completely; any amount is a slip";
const CUT_TONE =
  "State slips plainly and without shame, next to how many days have been clean, and use no sports " +
  "talk or jokes about addiction";

export const CUTS_HEADING =
  `Quitting (${CUT_RULES}. These habits are in the day above too, so count each slip once. Urges ` +
  `resisted are context: credit them lightly. ${CUT_TONE})`;

export const CUTS_WEEK_HEADING =
  `Quitting (${CUT_RULES}. The daily recaps already weighed the slips. If a pattern is given, ` +
  `mention it and one small way to be ready for it. ${CUT_TONE})`;

export const CUTS_COACH_HEADING =
  `Quitting (${CUT_RULES}. They log urges and slips themselves on Today or the Habits page. Help ` +
  "them plan for the times and triggers that are hard, and lean on their own reason. If they keep " +
  "slipping and ask what to do, one option is putting it back on the Salary Cap from its page; " +
  "never suggest that for alcohol, nicotine or drugs. " +
  `${CUT_TONE}. For alcohol or drugs, never write a plan for cutting down or stopping: heavy use ` +
  "can be dangerous to stop suddenly, so point them to a doctor)";

const times = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

const renderEvents = (events: CutEventDto[]) => {
  const details = events.map(cutEventText).filter(Boolean);
  return details.length ? ` (${details.join("; ")})` : "";
};

/** Cut habits with a block or slip on the day, and the days clean going in; null without any. */
export async function cutsForRecap(db: Database, userId: string, date: string) {
  const { cuts } = await load(db, userId);
  const lines = cuts.flatMap((c) => {
    const blocks = c.events.filter((e) => e.date === date && e.kind === "block");
    const slips = c.events.filter((e) => e.date === date && e.kind === "slip");
    const slipped = c.slipDates.includes(date);
    if (!blocks.length && !slipped) return [];
    const before = cutStreaks(
      c.habit.startsOn,
      date,
      c.slipDates.filter((d) => d < date),
    );
    return [
      `- ${c.habit.name}: ` +
        [
          slipped ? `slipped${renderEvents(slips)}` : "no slip",
          blocks.length &&
            `${times(blocks.length, "urge", "urges")} resisted${renderEvents(blocks)}`,
          `${times(before.current, "day", "days")} clean going into this day`,
        ]
          .filter(Boolean)
          .join("; "),
    ];
  });
  return lines.length ? lines.join("\n") : null;
}

/** A finished week for the weekly review; null with nothing being quit. */
export async function cutsForReview(db: Database, userId: string, start: string, end: string) {
  const { cuts } = await load(db, userId);
  const within = (d: string) => d >= start && d <= end;
  const lines = cuts
    .filter((c) => c.habit.startsOn <= end)
    .map((c) => {
      const past = c.events.filter((e) => e.date <= end);
      const slips = c.slipDates.filter(within).length;
      const blocks = past.filter((e) => e.kind === "block" && within(e.date)).length;
      const pattern = cutPattern(past);
      return (
        `- ${c.habit.name}: ${times(slips, "day", "days")} with a slip this week, ` +
        `${times(blocks, "urge", "urges")} resisted, quit since ${c.habit.startsOn}` +
        (pattern ? `. Pattern so far: ${pattern}` : "")
      );
    });
  return lines.length ? lines.join("\n") : null;
}

/** What they're quitting and why; null when there's nothing. */
export async function cutsForCoach(db: Database, userId: string) {
  const { today, cuts } = await load(db, userId);
  if (!cuts.length) return null;
  return cuts
    .map((c) => {
      const s = cutStreaks(c.habit.startsOn, today, c.slipDates);
      const triggers = cutTriggers(c.events).slice(0, 3);
      return [
        `- ${c.habit.name}: ${cleanText(s)}`,
        cleanTotalText(s),
        s.best > s.current && `longest streak ${s.best}`,
        c.cut.reason && `their reason: "${c.cut.reason}"`,
        c.replacement && `does ${c.replacement.name} instead`,
        triggers.length && `triggers: ${triggers.map((t) => t.trigger).join(", ")}`,
        cutPattern(c.events),
      ]
        .filter(Boolean)
        .join("; ");
    })
    .join("\n");
}
