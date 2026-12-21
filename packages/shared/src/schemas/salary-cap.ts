import { z } from "zod";
import { addDays } from "../dates";
import type { CapLimitDto, HabitPhaseDto } from "./taper";

/**
 * The Salary Cap (DESIGN.md §7.17): a weekly budget for bad habits the player is moderating. Each
 * capped habit has a cap hit (points per unit), and what's logged adds up against one cap that
 * resets every week. Nothing rolls over and good habits never add room.
 *
 * Capped habits are kept apart from regular ones, so they can't count as done, kept or slipped.
 */
export const CAP_KINDS = ["check", "count", "time"] as const;
export type CapKind = (typeof CAP_KINDS)[number];
export const CAP_KIND_LABELS: Record<CapKind, string> = {
  check: "Yes / no",
  count: "Count",
  time: "Time spent",
};

export const MAX_CAP = 1000;
export const MAX_CAP_HIT = 100;
export const MAX_CAPPED_HABITS = 20;
export const DEFAULT_CAP = 20;
/** The most of one habit that can be logged in a day, in its own units (minutes for time). */
export const MAX_CAP_AMOUNT: Record<CapKind, number> = { check: 1, count: 1000, time: 1440 };
/** Past this multiple of the cap, "over" becomes "luxury tax". */
export const LUXURY_TAX_AT = 1.25;
/** Reported days a week needs before being under the cap counts. */
export const MIN_REPORTED_DAYS = 5;

export interface CapHabitDto {
  id: string;
  name: string;
  kind: CapKind;
  /** count only, e.g. "drinks". */
  unit: string | null;
  /** Points per unit this week: per day for check, per one for count, per hour for time. */
  hit: number;
  /** A safety note to show with it, if it needs one. */
  note: string | null;
  /** Its own weekly limit, for the asked-for day's week. */
  limit: CapLimitDto | null;
  /** Set when it was moved here from being cut. */
  before: HabitPhaseDto[];
}

export type CapStatus = "under" | "over" | "tax";
/** open: the week isn't over. neutral: paused, a partial first week, or too few reported days. */
export type CapResult = "open" | "under" | "over" | "neutral";

export interface CapWeekItemDto {
  habitId: string;
  name: string;
  kind: CapKind;
  unit: string | null;
  hit: number;
  /** Units logged this week (minutes for time). */
  amount: number;
  points: number;
}

export interface CapWeekDayDto {
  date: string;
  points: number;
  reported: boolean;
  paused: boolean;
  future: boolean;
}

export interface CapWeekDto {
  start: string;
  end: string;
  /** Null until the player sets one. */
  cap: number | null;
  total: number;
  status: CapStatus | null;
  result: CapResult;
  items: CapWeekItemDto[];
  days: CapWeekDayDto[];
}

export interface CapDayDto {
  date: string;
  editable: boolean;
  /** The player said there was nothing to log. */
  clear: boolean;
  /** Units logged per capped habit. */
  amounts: Record<string, number>;
}

export interface SalaryCapDto {
  today: string;
  /** The cap in force this week. */
  cap: number | null;
  habits: CapHabitDto[];
  /** The day asked for, and its week. */
  day: CapDayDto;
  week: CapWeekDto;
  /** Weeks in a row under the cap (neutral weeks are skipped). */
  streak: { current: number; best: number };
  /** Finished weeks since the cap was set, newest first. */
  history: Pick<CapWeekDto, "start" | "end" | "cap" | "total" | "status" | "result">[];
}

/** One decimal, so prorated time never shows as 1.3333. */
const round1 = (n: number) => Math.round((n + Number.EPSILON) * 10) / 10;

/** Points for an amount of a habit; time is prorated by the hour. */
export function capPoints(kind: CapKind, hit: number, amount: number): number {
  return round1(kind === "time" ? (hit * amount) / 60 : hit * amount);
}

export function capStatus(total: number, cap: number): CapStatus {
  if (total <= cap) return "under";
  return total <= cap * LUXURY_TAX_AT ? "over" : "tax";
}

/** The value in force for a week: the latest one set by its end, or the first one ever set. */
export function valueForWeek<T extends { fromDate: string }>(rows: T[], end: string): T | null {
  const sorted = [...rows].sort((a, b) => a.fromDate.localeCompare(b.fromDate));
  return sorted.filter((r) => r.fromDate <= end).at(-1) ?? sorted[0] ?? null;
}

export interface CapFacts {
  today: string;
  /** Every cap the player has set, by the day they set it. */
  caps: { fromDate: string; cap: number }[];
  habits: {
    id: string;
    name: string;
    kind: CapKind;
    unit: string | null;
    hits: { fromDate: string; hit: number }[];
  }[];
  entries: { habitId: string; date: string; amount: number }[];
  clearDays: Set<string>;
  isPaused: (date: string) => boolean;
}

/** One week against the cap, from its first day. */
export function capWeek(facts: CapFacts, start: string): CapWeekDto {
  const end = addDays(start, 6);
  const { today, clearDays } = facts;
  const firstSet = facts.caps.reduce<string | null>(
    (min, c) => (min === null || c.fromDate < min ? c.fromDate : min),
    null,
  );
  const cap = firstSet && firstSet <= end ? valueForWeek(facts.caps, end)!.cap : null;
  const entries = facts.entries.filter((e) => e.date >= start && e.date <= end && e.amount > 0);

  const hitOf = new Map(facts.habits.map((h) => [h.id, valueForWeek(h.hits, end)?.hit ?? 0]));
  const items = facts.habits
    .map((h): CapWeekItemDto => {
      const amount = entries
        .filter((e) => e.habitId === h.id)
        .reduce((sum, e) => sum + e.amount, 0);
      const hit = hitOf.get(h.id)!;
      return {
        habitId: h.id,
        name: h.name,
        kind: h.kind,
        unit: h.unit,
        hit,
        amount,
        points: capPoints(h.kind, hit, amount),
      };
    })
    .filter((i) => i.amount > 0);
  const total = round1(items.reduce((sum, i) => sum + i.points, 0));

  const kindOf = new Map(facts.habits.map((h) => [h.id, h.kind]));
  const days = Array.from({ length: 7 }, (_, i): CapWeekDayDto => {
    const date = addDays(start, i);
    const logged = entries.filter((e) => e.date === date && kindOf.has(e.habitId));
    return {
      date,
      points: round1(
        logged.reduce(
          (sum, e) => sum + capPoints(kindOf.get(e.habitId)!, hitOf.get(e.habitId)!, e.amount),
          0,
        ),
      ),
      reported: logged.length > 0 || clearDays.has(date),
      paused: facts.isPaused(date),
      future: date > today,
    };
  });

  const status = cap === null ? null : capStatus(total, cap);
  const result = (): CapResult => {
    if (end >= today) return "open";
    if (status === null || firstSet! > start || days.some((d) => d.paused)) return "neutral";
    // Over is over, however few days were reported, so not logging can't hide it.
    if (status !== "under") return "over";
    return days.filter((d) => d.reported).length >= MIN_REPORTED_DAYS ? "under" : "neutral";
  };
  return { start, end, cap, total, status, result: result(), items, days };
}

/** Runs of weeks under the cap, oldest result first. Neutral and open weeks are skipped. */
export function capStreak(results: CapResult[]): { current: number; best: number } {
  let current = 0;
  let best = 0;
  for (const r of results) {
    if (r === "under") current += 1;
    if (r === "over") current = 0;
    best = Math.max(best, current);
  }
  return { current, best };
}

/** Points without a trailing ".0": "12", "1.5". */
export const formatPoints = (n: number) => String(round1(n));

/** "3 drinks", "1h 30m", "yes". */
export function formatCapAmount(kind: CapKind, unit: string | null, amount: number): string {
  if (kind === "check") return amount === 1 ? "once" : `${amount} times`;
  if (kind === "count") return `${amount} ${unit ?? "times"}`;
  const h = Math.floor(amount / 60);
  const m = Math.round(amount % 60);
  return [h && `${h}h`, (m || !h) && `${m}m`].filter(Boolean).join(" ");
}

/** "2 points each", "1 point an hour". */
export function describeHit(kind: CapKind, hit: number): string {
  const per = { check: "a day", count: "each", time: "an hour" }[kind];
  return `${formatPoints(hit)} ${hit === 1 ? "point" : "points"} ${per}`;
}

/** "4 left", "2 over", "right at the limit". */
export function capRoom(total: number, cap: number): string {
  const room = round1(cap - total);
  if (room === 0) return "right at the limit";
  return room > 0 ? `${formatPoints(room)} left` : `${formatPoints(-room)} over`;
}

/** "1 point", "2.5 points". */
export const pointsText = (points: number) =>
  `${formatPoints(points)} ${formatPoints(points) === "1" ? "point" : "points"}`;

/** Under a habit's name in the day log: what the amount costs, or the price when it's zero. */
export const capEntryText = (h: Pick<CapHabitDto, "kind" | "hit">, amount: number) =>
  amount > 0 ? pointsText(capPoints(h.kind, h.hit, amount)) : describeHit(h.kind, h.hit);

/** The streak line on the Habits page. */
export function capStreakText({ current, best }: { current: number; best: number }): string {
  if (!current && !best) return "Finish a week under to start a streak.";
  const now = `${current} ${current === 1 ? "week" : "weeks"} in a row under`;
  return best > current ? `${now} · best ${best}` : now;
}

/** How far one tap of a stepper moves an amount. */
export const CAP_STEP: Record<CapKind, number> = { check: 1, count: 1, time: 15 };

/** Starting points for the add form; the player changes anything they like. */
export const CAP_IDEAS: { name: string; kind: CapKind; unit: string | null; hit: number }[] = [
  { name: "Fast food", kind: "count", unit: "meals", hit: 3 },
  { name: "Scrolling", kind: "time", unit: null, hit: 1 },
  { name: "Drinks", kind: "count", unit: "drinks", hit: 2 },
  { name: "Impulse buys", kind: "count", unit: "buys", hit: 3 },
  { name: "Gaming", kind: "time", unit: null, hit: 1 },
  { name: "Late night", kind: "check", unit: null, hit: 2 },
];

// Safety (DESIGN.md §7.17): word lists in code, so they hold without the model.

const words = (list: string) => new RegExp(`\\b(?:${list})\\b`, "i");

/** Stopping these suddenly can be medically dangerous after heavy use. */
const WITHDRAWAL_RISK = words(
  "alcohol\\w*|drink|drinks|drinking|booze|beers?|wines?|liquor|vodka|whiske?y|tequila|rum|gin|" +
    "cocktails?|hard seltzers?|benzos?|benzodiazepines?|xanax|alprazolam|valium|diazepam|klonopin|" +
    "clonazepam|ativan|lorazepam|opioids?|opiates?|heroin|fentanyl|oxy|oxycodone|oxycontin|" +
    "percocets?|percs?|vicodin|hydrocodone|codeine|morphine|tramadol|ghb|phenibut|kratom",
);
const NOT_ALCOHOL =
  /\b(?:soda|soft|energy|sugary|sugar|coffee|caffeinated|caffeine|fizzy|sweet|diet|milk|tea)\s+(?:drinks?|drinking)\b|\b(?:root|ginger)\s+beers?\b/gi;
const OTHER_SUBSTANCE = words(
  "smok(?:e|es|ing)|cigarettes?|cigs?|cigars?|tobacco|nicotine|vap(?:e|es|ing)|juul|zyns?|" +
    "weed|marijuana|cannabis|thc|edibles?|joints?|drugs?|cocaine|coke lines?|meth|mdma|ecstasy|" +
    "molly|lsd|acid|shrooms|ketamine|adderall",
);
/** Eating less and weighing less are never budgets to spend. */
const FOOD_NUMBERS = words(
  "calories?|kcals?|cals?|macros?|carbs?|body ?weight|weigh(?:ing)?[- ]?ins?|bmi",
);

const plain = (text: string) => text.replace(NOT_ALCOHOL, " ");

/** Advice shown with a capped habit that can be dangerous to stop suddenly. */
export const WITHDRAWAL_NOTE =
  "If you use this heavily or every day, talk to a doctor before cutting back a lot: stopping " +
  "suddenly can be dangerous. A doctor or a local support line can help you do it safely. In the " +
  "US, SAMHSA's helpline is free and confidential, day and night: 1-800-662-4357.";

export function capSafetyNote(name: string, unit: string | null = null): string | null {
  return WITHDRAWAL_RISK.test(plain(`${name} ${unit ?? ""}`)) ? WITHDRAWAL_NOTE : null;
}

/** Why this can't go on the cap, or null. `minor`: the player is under 18. */
export function capHabitProblem(
  input: { name: string; unit?: string | null },
  minor: boolean,
): string | null {
  const text = plain(`${input.name} ${input.unit ?? ""}`);
  if (FOOD_NUMBERS.test(text)) {
    return "Calories and body weight can't go on the cap. Try the habit itself, like fast food";
  }
  if (minor && (WITHDRAWAL_RISK.test(text) || OTHER_SUBSTANCE.test(text))) {
    return "Under 18, this can't go on the cap. Cut it instead";
  }
  return null;
}

/** Eating itself is never something to quit. */
const FOOD_ITSELF = /^\s*(?:eating|food|meals?|breakfast|lunch|dinner)\s*$/i;

/** Why this can't be cut (DESIGN.md §7.17), or null. */
export function cutHabitProblem(name: string): string | null {
  return FOOD_NUMBERS.test(plain(name)) || FOOD_ITSELF.test(name)
    ? "Food and body weight can't be cut. Try the habit itself, like fast food"
    : null;
}

// Request bodies

const hitSchema = z
  .number()
  .min(0.5)
  .max(MAX_CAP_HIT)
  .refine((n) => Number.isInteger(n * 2), "Use whole or half points");
const nameSchema = z.string().trim().min(1).max(60);
const unitSchema = z.string().trim().max(20).nullable();

export const setCapBodySchema = z.object({ cap: z.number().int().min(1).max(MAX_CAP) });
export const createCapHabitBodySchema = z.object({
  name: nameSchema,
  kind: z.enum(CAP_KINDS),
  unit: unitSchema.default(null),
  hit: hitSchema,
});
export type CreateCapHabitBody = z.input<typeof createCapHabitBodySchema>;
/** The kind is fixed after creation: it decides what past amounts mean. */
export const updateCapHabitBodySchema = z
  .object({ name: nameSchema, unit: unitSchema, hit: hitSchema })
  .partial();
export type UpdateCapHabitBody = z.input<typeof updateCapHabitBodySchema>;
/** Puts a cut habit back on the cap; `cap` sets the weekly cap when there isn't one. */
export const moveToCapBodySchema = createCapHabitBodySchema.extend({
  cap: setCapBodySchema.shape.cap.optional(),
});
export type MoveToCapBody = z.input<typeof moveToCapBodySchema>;
/** 0 clears the day's entry. */
export const saveCapEntryBodySchema = z.object({
  amount: z.number().int().min(0).max(MAX_CAP_AMOUNT.time),
});
export const saveCapClearBodySchema = z.object({ clear: z.boolean() });
