import { z } from "zod";
import { COUNTRIES } from "../countries";
import { isValidDate } from "../dates";

/**
 * The player profile (DESIGN.md §4.9, §5.10): a date of birth, which sets who a rating is compared
 * with and whether the card can be shared, plus optional background that helps the scout ask
 * better questions. Only age changes the scale.
 */

/** Below this there's no account; below ADULT_AGE nothing is shared. */
export const MIN_AGE = 13;
export const ADULT_AGE = 18;
const MAX_AGE = 120;

/** Whole years between a birth date and `today`, both YYYY-MM-DD. */
export function ageOn(birthDate: string, today: string): number {
  const years = Number(today.slice(0, 4)) - Number(birthDate.slice(0, 4));
  return today.slice(5) < birthDate.slice(5) ? years - 1 : years;
}

export const AGE_BANDS = ["13-17", "18-24", "25-34", "35-44", "45-54", "55-64", "65+"] as const;
export type AgeBand = (typeof AGE_BANDS)[number];

/** The band the model sees; it never gets the date of birth. */
export function ageBand(age: number): AgeBand {
  if (age < 18) return "13-17";
  if (age < 25) return "18-24";
  if (age < 35) return "25-34";
  if (age < 45) return "35-44";
  if (age < 55) return "45-54";
  if (age < 65) return "55-64";
  return "65+";
}

/** "unknown" until the player gives a date of birth; sharing needs "adult". */
export const AGE_STATUSES = ["unknown", "minor", "adult"] as const;
export type AgeStatus = (typeof AGE_STATUSES)[number];

export function ageStatus(birthDate: string | null, today: string): AgeStatus {
  if (!birthDate) return "unknown";
  return ageOn(birthDate, today) >= ADULT_AGE ? "adult" : "minor";
}

/** Why a birth date can't be used, or null when it can. */
export function birthDateProblem(birthDate: string, today: string): string | null {
  if (!isValidDate(birthDate) || birthDate > today) return "Enter a real date";
  const age = ageOn(birthDate, today);
  if (age > MAX_AGE) return "Enter a real date";
  if (age < MIN_AGE) return `You need to be at least ${MIN_AGE} to play`;
  return null;
}

/**
 * What saving a new date of birth would do, for the forms: `error` blocks it, `confirm` is shown
 * for a second tap because an under-18 date can't be changed afterwards.
 */
export function birthDateNotice(
  next: string | null,
  current: string | null,
  today: string,
): { error: string | null; confirm: string | null } {
  if (!next) return { error: "Enter your date of birth", confirm: null };
  if (next === current) return { error: null, confirm: null };
  const error = birthDateProblem(next, today);
  if (error || ageStatus(next, today) !== "minor") return { error, confirm: null };
  return {
    error: null,
    confirm:
      `You're ${ageOn(next, today)}, so your profile stays private: no friends or leaderboards ` +
      `until you're ${ADULT_AGE}, and any friends you have now are removed. You can't change ` +
      "this date yourself later, so check it's right.",
  };
}

export const WORK_STATUSES = [
  "employed",
  "self_employed",
  "student",
  "caregiver",
  "looking",
  "retired",
  "other",
] as const;
export type WorkStatus = (typeof WORK_STATUSES)[number];
export const WORK_STATUS_LABELS: Record<WorkStatus, string> = {
  employed: "Employed",
  self_employed: "Self-employed",
  student: "Student",
  caregiver: "Home or caregiving",
  looking: "Between jobs",
  retired: "Retired",
  other: "Other",
};

export const EDUCATION_LEVELS = [
  "some_school",
  "high_school",
  "trade",
  "some_college",
  "bachelors",
  "graduate",
] as const;
export type EducationLevel = (typeof EDUCATION_LEVELS)[number];
export const EDUCATION_LABELS: Record<EducationLevel, string> = {
  some_school: "Some school",
  high_school: "High school",
  trade: "Trade or vocational",
  some_college: "Some college",
  bachelors: "Bachelor's degree",
  graduate: "Graduate degree",
};

export const MAX_OCCUPATION = 80;
export const MAX_REGION = 60;

/** The optional answers; null is "not given". */
export interface PlayerBackground {
  workStatus: WorkStatus | null;
  /** Job, or field of study. */
  occupation: string | null;
  education: EducationLevel | null;
  /** ISO 3166-1 code. */
  country: string | null;
  /** State, province or region, in the player's words. */
  region: string | null;
}

export interface PlayerProfileDto extends PlayerBackground {
  birthDate: string | null;
}

const COUNTRY_CODES = new Set(COUNTRIES.map(([code]) => code));
const text = (max: number) =>
  z
    .string()
    .trim()
    .max(max)
    .transform((s) => s || null)
    .nullable();
const backgroundShape = {
  workStatus: z.enum(WORK_STATUSES).nullable(),
  occupation: text(MAX_OCCUPATION),
  education: z.enum(EDUCATION_LEVELS).nullable(),
  country: z
    .string()
    .refine((c) => COUNTRY_CODES.has(c), "Pick a country from the list")
    .nullable(),
  region: text(MAX_REGION),
};

/** Reads stored background; anything missing or malformed is "not given". */
export function parseBackground(raw: unknown): PlayerBackground {
  const from = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const read = <K extends keyof PlayerBackground>(key: K) => {
    const result = backgroundShape[key].safeParse(from[key]);
    return (result.success ? result.data : null) as PlayerBackground[K];
  };
  return {
    workStatus: read("workStatus"),
    occupation: read("occupation"),
    education: read("education"),
    country: read("country"),
    region: read("region"),
  };
}

/** PATCH /me/profile and PUT /onboarding/profile: fields left out keep their value. */
export const playerProfileBodySchema = z
  .object({ birthDate: z.string().refine(isValidDate, "Enter a real date"), ...backgroundShape })
  .partial();
export type PlayerProfileBody = z.input<typeof playerProfileBodySchema>;
