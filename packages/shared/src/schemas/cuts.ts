import { z } from "zod";
import { addDays, daysBetween, isValidDate } from "../dates";
import { formatTimeOfDay, isAvoid, MINUTES_PER_DAY, type HabitDto } from "./habits";
import type { HabitPhaseDto } from "./taper";

/**
 * Cut habits (DESIGN.md §7.17): bad habits the player is quitting. Each is an avoid habit where any
 * amount is a slip, plus a reason, urges resisted ("blocks") and what set them off.
 */

export const CUT_EVENT_KINDS = ["block", "slip"] as const;
export type CutEventKind = (typeof CUT_EVENT_KINDS)[number];

export const MAX_CUTS = 10;
export const MAX_CUT_REASON = 280;
export const MAX_CUT_TRIGGER = 30;
export const MAX_CUT_NOTE = 280;
/** Logged on one day for one habit, blocks and slips together. */
export const MAX_CUT_EVENTS_A_DAY = 50;
/** Offered as one-tap tags; the player can type their own. */
export const CUT_TRIGGERS = ["Stress", "Boredom", "Friends", "Tired", "Late night", "Argument"];
export const CUT_IDEAS = [
  "Smoking",
  "Vaping",
  "Alcohol",
  "Gambling",
  "Energy drinks",
  "Nail biting",
];

/** Days clean in a row worth marking. */
export const CUT_MILESTONES: { days: number; label: string }[] = [
  { days: 1, label: "1 day" },
  { days: 7, label: "1 week" },
  { days: 30, label: "30 days" },
  { days: 90, label: "90 days" },
  { days: 365, label: "1 year" },
];

export interface CutStreaks {
  /** Finished clean days in a row, so quitting today starts at 0. */
  current: number;
  best: number;
  /** Clean days out of every finished day since quitting (today counts once it has a slip). */
  clean: number;
  total: number;
  slips: number;
}

/** A day with nothing logged was clean, as for every avoid habit (DESIGN.md §7.6). */
export function cutStreaks(startsOn: string, today: string, slipDates: Iterable<string>) {
  const slips = [...new Set(slipDates)].filter((d) => d >= startsOn && d <= today).sort();
  let best = 0;
  let last = addDays(startsOn, -1);
  for (const d of slips) {
    best = Math.max(best, daysBetween(last, d) - 1);
    last = d;
  }
  const current = Math.max(0, daysBetween(last, today) - 1);
  const total = Math.max(0, daysBetween(startsOn, today)) + (last === today ? 1 : 0);
  return {
    current,
    best: Math.max(best, current),
    clean: total - slips.length,
    total,
    slips: slips.length,
  } satisfies CutStreaks;
}

/** An avoid habit that already means "none at all", so it can be cut as it is. */
export function canCut(h: Pick<HabitDto, "type" | "config" | "parentId">): boolean {
  if (!isAvoid(h.config) || h.config.cut || h.parentId) return false;
  return (
    h.type === "checkbox" ||
    h.type === "checknote" ||
    (h.type === "counter" && (h.config.target ?? 0) === 0)
  );
}

export interface CutEventDto {
  id: string;
  kind: CutEventKind;
  date: string;
  /** Minutes after midnight, if the player gave a time. */
  minutes: number | null;
  trigger: string | null;
  note: string | null;
}

export interface CutDto {
  id: string;
  name: string;
  reason: string;
  /** The habit to do instead. */
  replacement: { id: string; name: string } | null;
  startsOn: string;
  /** Safety advice, for things that can be dangerous to stop suddenly. */
  note: string | null;
  streaks: CutStreaks;
  /** Urges resisted since quitting. */
  blocks: number;
  /** The asked-for day. */
  day: { started: boolean; slipped: boolean; events: CutEventDto[] };
}

export interface CutsDto {
  today: string;
  date: string;
  editable: boolean;
  cuts: CutDto[];
}

export interface CutDetailDto extends CutDto {
  today: string;
  /** Newest first. */
  events: CutEventDto[];
  /** Days with a slip logged but no detail (from the day log or the coach), newest first. */
  otherSlips: string[];
  triggers: { trigger: string; blocks: number; slips: number }[];
  pattern: string | null;
  /** Set when it was moved here from the cap. */
  before: HabitPhaseDto[];
}

/** `eventId`: what was just logged, so details can be added to it. */
export interface CutEventResultDto {
  cut: CutDetailDto;
  eventId: string;
}

/** "3 days clean", "Day one" on the day of quitting or a slip. */
export function cleanText(streaks: Pick<CutStreaks, "current">): string {
  const n = streaks.current;
  return n === 0 ? "Day one" : `${n} ${n === 1 ? "day" : "days"} clean`;
}

/** "61 of 63 days clean"; null until a day has finished. */
export function cleanTotalText({ clean, total }: Pick<CutStreaks, "clean" | "total">) {
  return total ? `${clean} of ${total} ${total === 1 ? "day" : "days"} clean` : null;
}

/** "9:40 PM · Stress · bar with friends". */
export function cutEventText(e: Pick<CutEventDto, "minutes" | "trigger" | "note">): string {
  return [e.minutes === null ? null : formatTimeOfDay(e.minutes), e.trigger, e.note]
    .filter(Boolean)
    .join(" · ");
}

/** How often each tag came up, most first. */
export function cutTriggers(events: Pick<CutEventDto, "kind" | "trigger">[]) {
  const counts = new Map<string, { trigger: string; blocks: number; slips: number }>();
  for (const e of events) {
    if (!e.trigger) continue;
    const key = e.trigger.toLowerCase();
    const row = counts.get(key) ?? { trigger: e.trigger, blocks: 0, slips: 0 };
    row[e.kind === "block" ? "blocks" : "slips"]++;
    counts.set(key, row);
  }
  return [...counts.values()].sort((a, b) => b.blocks + b.slips - (a.blocks + a.slips));
}

const DAY_PARTS: { name: string; from: number; to: number }[] = [
  { name: "in the morning", from: 5 * 60, to: 12 * 60 },
  { name: "in the afternoon", from: 12 * 60, to: 17 * 60 },
  { name: "in the evening", from: 17 * 60, to: 21 * 60 },
  // Runs past midnight, until 5 AM.
  { name: "after 9 PM", from: 21 * 60, to: 29 * 60 },
];

/** Fewer slips than this say nothing about a habit. */
const MIN_PATTERN_SLIPS = 3;

/** What most slips have in common ("4 of 5 slips were after 9 PM"), or null. */
export function cutPattern(
  events: Pick<CutEventDto, "kind" | "minutes" | "trigger">[],
): string | null {
  const slips = events.filter((e) => e.kind === "slip");
  if (slips.length < MIN_PATTERN_SLIPS) return null;
  const common = (n: number) => n >= MIN_PATTERN_SLIPS - 1 && n / slips.length >= 0.6;
  const parts: string[] = [];
  for (const p of DAY_PARTS) {
    const n = slips.filter((e) => {
      if (e.minutes === null) return false;
      const m = e.minutes < DAY_PARTS[0]!.from ? e.minutes + MINUTES_PER_DAY : e.minutes;
      return m >= p.from && m < p.to;
    }).length;
    if (common(n)) parts.push(`${n} of ${slips.length} slips were ${p.name}`);
  }
  const top = cutTriggers(slips)[0];
  if (top && common(top.slips)) {
    parts.push(`${top.slips} of ${slips.length} slips were tagged ${top.trigger.toLowerCase()}`);
  }
  return parts.join("; ") || null;
}

// Request bodies

const dateSchema = z.string().refine(isValidDate, "Use a valid YYYY-MM-DD date");
const nameSchema = z.string().trim().min(1).max(60);
const reasonSchema = z.string().trim().max(MAX_CUT_REASON);

const emptyToNull = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .nullable()
    .transform((s) => s || null);

export const createCutBodySchema = z
  .object({
    /** Cuts an existing avoid habit, keeping its history; otherwise `name` starts a new one. */
    habitId: z.uuid().optional(),
    name: nameSchema.optional(),
    reason: reasonSchema.default(""),
    /** The day they quit; defaults to today. */
    startsOn: dateSchema.optional(),
    replacementId: z.uuid().nullable().default(null),
  })
  .refine((b) => b.habitId || b.name, "Name the habit");
export type CreateCutBody = z.input<typeof createCutBodySchema>;

/** Moves a habit from the cap to cut, from today. */
export const moveToCutBodySchema = z.object({
  reason: reasonSchema.default(""),
  replacementId: z.uuid().nullable().default(null),
});
export type MoveToCutBody = z.input<typeof moveToCutBodySchema>;

export const updateCutBodySchema = z
  .object({
    name: nameSchema,
    reason: reasonSchema,
    startsOn: dateSchema,
    replacementId: z.uuid().nullable(),
  })
  .partial();
export type UpdateCutBody = z.input<typeof updateCutBodySchema>;

const minutesSchema = z
  .number()
  .int()
  .min(0)
  .max(MINUTES_PER_DAY - 1)
  .nullable();

export const createCutEventBodySchema = z.object({
  kind: z.enum(CUT_EVENT_KINDS),
  /** Defaults to today. */
  date: dateSchema.optional(),
  minutes: minutesSchema.default(null),
});
export type CreateCutEventBody = z.input<typeof createCutEventBodySchema>;

export const updateCutEventBodySchema = z
  .object({
    minutes: minutesSchema,
    trigger: emptyToNull(MAX_CUT_TRIGGER),
    note: emptyToNull(MAX_CUT_NOTE),
  })
  .partial();
export type UpdateCutEventBody = z.input<typeof updateCutEventBodySchema>;
