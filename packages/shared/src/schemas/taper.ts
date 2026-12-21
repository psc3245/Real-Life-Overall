import { z } from "zod";
import { addDays, daysBetween } from "../dates";
import type { CapKind } from "./salary-cap";

/**
 * Weekly limits and tapering for habits on the cap, and moving a habit between the cap and cut
 * (DESIGN.md §7.17). A limit is about one habit and only informs: going over it never changes the
 * week's result against the cap. The player sets every number; the app never proposes a schedule.
 */

/** The most a weekly limit can be, in the habit's own units (days for check, minutes for time). */
export const MAX_WEEKLY_LIMIT: Record<CapKind, number> = { check: 7, count: 7000, time: 7 * 1440 };
export const TAPER_EVERY = [1, 2, 4] as const;
export const TAPER_EVERY_LABELS: Record<number, string> = {
  1: "every week",
  2: "every 2 weeks",
  4: "every 4 weeks",
};

/** A limit as the player set it. With a step, it lowers itself until it reaches zero. */
export interface CapLimitRow {
  fromDate: string;
  /** Null: the limit was removed. */
  weekly: number | null;
  step: number | null;
  everyWeeks: number | null;
}

export interface CapLimitDto {
  /** This week's limit, after any steps down so far. */
  weekly: number;
  used: number;
  step: number | null;
  everyWeeks: number | null;
  /** The next step down and the week it starts; null when holding or already at zero. */
  next: { weekly: number; start: string } | null;
}

/** The limit in force for a week, or null. Weeks before the first limit had none. */
export function limitForWeek(rows: CapLimitRow[], start: string): Omit<CapLimitDto, "used"> | null {
  const end = addDays(start, 6);
  const row = rows
    .filter((r) => r.fromDate <= end)
    .sort((a, b) => a.fromDate.localeCompare(b.fromDate))
    .at(-1);
  if (!row || row.weekly === null) return null;
  const { step, everyWeeks } = row;
  if (!step || !everyWeeks) return { weekly: row.weekly, step: null, everyWeeks: null, next: null };
  // Whole weeks since the one it was set in, whatever day the player's week starts on.
  const weeks = Math.max(0, Math.ceil(daysBetween(row.fromDate, start) / 7));
  const weekly = Math.max(0, row.weekly - step * Math.floor(weeks / everyWeeks));
  return {
    weekly,
    step,
    everyWeeks,
    next: weekly
      ? {
          weekly: Math.max(0, weekly - step),
          start: addDays(start, 7 * (everyWeeks - (weeks % everyWeeks))),
        }
      : null,
  };
}

/** A weekly amount: "4 days", "6 drinks", "5h", "none". */
export function weeklyAmount(kind: CapKind, unit: string | null, n: number): string {
  if (n === 0) return "none";
  if (kind === "check") return `${n} ${n === 1 ? "day" : "days"}`;
  if (kind === "count") return `${n} ${unit ?? "times"}`;
  const h = Math.floor(n / 60);
  const m = Math.round(n % 60);
  return [h && `${h}h`, m && `${m}m`].filter(Boolean).join(" ");
}

/** A step or an overage, next to a limit that already names the unit: "2", "1 day", "30m". */
export const limitStep = (kind: CapKind, n: number) =>
  kind === "count" ? String(n) : weeklyAmount(kind, null, n);

/** "4 of 6 drinks this week", "2 over this week's limit of 6 drinks". */
export function limitText(
  h: { kind: CapKind; unit: string | null; limit: CapLimitDto | null },
  used = h.limit?.used ?? 0,
): string {
  if (!h.limit) return "";
  const { weekly } = h.limit;
  const say = (n: number) => weeklyAmount(h.kind, h.unit, n);
  if (used > weekly)
    return `${limitStep(h.kind, used - weekly)} over this week's limit of ${say(weekly)}`;
  if (weekly === 0) return "Limit is none this week";
  const shown = used === 0 ? "0" : h.kind === "time" ? say(used) : String(used);
  return `${shown} of ${say(weekly)} this week`;
}

/** Limits are typed in hours for time, and in the habit's own units otherwise. */
export const limitInput = (kind: CapKind, n: number) => String(kind === "time" ? n / 60 : n);
export const parseLimitInput = (kind: CapKind, text: string) => {
  const n = text.trim() ? Number(text.replace(",", ".")) : NaN;
  return kind === "time" ? Math.round(n * 60) : n;
};
/** "drinks a week", "hours a week". */
export const limitUnit = (kind: CapKind, unit: string | null) =>
  `${{ check: "days", count: unit ?? "times", time: "hours" }[kind]} a week`;

/** "It reaches none in 6 weeks." */
export function taperLength(weekly: number, step: number, everyWeeks: number): string {
  const weeks = Math.ceil(weekly / step) * everyWeeks;
  return `It reaches none in ${weeks} ${weeks === 1 ? "week" : "weeks"}. You can hold or change it any time.`;
}

/** What a habit was before it moved here, oldest first. */
export interface HabitPhaseDto {
  id: string;
  kind: "cap" | "cut";
  from: string;
  to: string;
  /** "About 6 drinks a week", "61 of 63 days clean". */
  detail: string;
}

/** Average use of a capped habit from its first day to its last. */
export function phaseUse(kind: CapKind, unit: string | null, total: number, days: number): string {
  if (!total) return "Nothing logged";
  const weeks = Math.max(1, days / 7);
  const each = Math.round(total / weeks);
  return each
    ? `About ${weeklyAmount(kind, unit, each)} a week`
    : `${weeklyAmount(kind, unit, total)} in all`;
}

/** Why a limit doesn't fit its habit, or null. */
export function limitProblem(
  kind: CapKind,
  { weekly, step }: { weekly: number | null; step: number | null },
): string | null {
  if (weekly === null) return step ? "Set a limit to lower" : null;
  if (weekly > MAX_WEEKLY_LIMIT[kind]) {
    return kind === "check" ? "A week only has 7 days" : "That limit is too high";
  }
  if (step && weekly === 0) return "The limit is already zero";
  if (step && step > weekly) return "Lower it by less than the limit itself";
  return null;
}

// Request bodies

export const setCapLimitBodySchema = z
  .object({
    weekly: z.number().int().min(0).max(MAX_WEEKLY_LIMIT.time).nullable(),
    step: z.number().int().min(1).max(MAX_WEEKLY_LIMIT.time).nullable().default(null),
    everyWeeks: z
      .union([z.literal(1), z.literal(2), z.literal(4)])
      .nullable()
      .default(null),
  })
  .refine((b) => (b.step === null) === (b.everyWeeks === null), "Pick how often to lower it");
export type SetCapLimitBody = z.input<typeof setCapLimitBodySchema>;
