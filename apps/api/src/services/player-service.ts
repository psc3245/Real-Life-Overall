import {
  ageBand,
  ageOn,
  ageStatus,
  birthDateProblem,
  countryName,
  EDUCATION_LABELS,
  GOAL_HORIZON_LABELS,
  GOAL_HORIZONS,
  areaName,
  localDateIn,
  WORK_STATUS_LABELS,
  type LifeGoals,
  type playerProfileBodySchema,
  type PlayerProfileDto,
  type ScoutingReport,
} from "@rlo/shared";
import { HTTPException } from "hono/http-exception";
import type { z } from "zod";
import type { Database } from "../db/client";
import { badRequest, notFound } from "../errors";
import * as friendshipRepo from "../repos/friendship-repo";
import * as userRepo from "../repos/user-repo";
import type { PublicUser } from "../repos/user-repo";

/** The player's own profile (DESIGN.md §4.9, §5.10). Never sent to anyone else. */
export async function getPlayerProfile(db: Database, userId: string): Promise<PlayerProfileDto> {
  return userRepo.findPlayerProfile(db, userId);
}

/**
 * Saves the fields given. A date of birth under 18 turns all sharing off, and only an adult can
 * change theirs afterwards, so nobody edits their way out of the limits.
 */
export async function savePlayerProfile(
  db: Database,
  userId: string,
  changes: z.output<typeof playerProfileBodySchema>,
): Promise<PlayerProfileDto> {
  const user = await userRepo.findById(db, userId);
  if (!user) throw notFound("User not found");
  const today = localDateIn(user.timezone);
  const current = await userRepo.findPlayerProfile(db, userId);
  const { birthDate = current.birthDate, ...background } = changes;

  if (birthDate && birthDate !== current.birthDate) {
    const problem = birthDateProblem(birthDate, today);
    if (problem) throw badRequest(problem);
    if (ageStatus(current.birthDate, today) === "minor") {
      throw new HTTPException(403, { message: "Your date of birth is already set" });
    }
  }
  const next = { ...current, ...background, birthDate };
  const minor = ageStatus(birthDate, today) === "minor";
  await db.transaction(async (tx) => {
    await userRepo.setPlayerProfile(tx, userId, next);
    if (minor) {
      await userRepo.stopSharing(tx, userId);
      await friendshipRepo.deleteAllFor(tx, userId);
    }
  });
  return next;
}

/** Cards, friends and boards are for adults who've given a date of birth (DESIGN.md §4.9). */
export function assertCanShare(user: Pick<PublicUser, "ageStatus">) {
  if (user.ageStatus === "adult") return;
  throw new HTTPException(403, {
    message:
      user.ageStatus === "minor"
        ? "Friends and sharing are for players 18 and over"
        : "Add your date of birth first",
  });
}

/** Who the ratings are compared with. Every prompt that sets or moves ratings gets this line. */
export function renderAge(birthDate: string | null, today: string): string {
  if (!birthDate) return "The user's age: not given; compare with a typical adult.";
  const band = ageBand(ageOn(birthDate, today));
  return band === "13-17"
    ? `The user's age: ${band}; compare with people their age, not adults.`
    : `The user's age: ${band}; compare with adults that age.`;
}

/** Age plus the optional background, for prompts that ask questions or read answers. */
export function renderPlayer(profile: PlayerProfileDto, today: string): string {
  const place = [profile.region, profile.country && countryName(profile.country)].filter(Boolean);
  const work = [
    profile.workStatus && WORK_STATUS_LABELS[profile.workStatus],
    profile.occupation,
  ].filter(Boolean);
  const lines = [
    work.length ? `- Work: ${work.join(", ")}` : null,
    profile.education ? `- Education: ${EDUCATION_LABELS[profile.education]}` : null,
    place.length ? `- Lives in: ${place.join(", ")}` : null,
  ].filter(Boolean);
  return [
    renderAge(profile.birthDate, today),
    lines.length ? `Background:\n${lines.join("\n")}` : null,
  ]
    .filter(Boolean)
    .join("\n");
}

export async function playerContext(db: Database, userId: string): Promise<string> {
  const [user, profile] = await Promise.all([
    userRepo.findById(db, userId),
    userRepo.findPlayerProfile(db, userId),
  ]);
  return renderPlayer(profile, localDateIn(user?.timezone ?? "UTC"));
}

export async function ageContext(db: Database, userId: string): Promise<string> {
  const [user, { birthDate }] = await Promise.all([
    userRepo.findById(db, userId),
    userRepo.findPlayerProfile(db, userId),
  ]);
  return renderAge(birthDate, localDateIn(user?.timezone ?? "UTC"));
}

/** The onboarding form's areas and goals, as the scout reads them. */
export function renderLifeGoals(input: LifeGoals | null): string {
  if (!input || (!input.areas.length && !input.goals.length)) return "Life goals: (not stated)";
  return [
    input.areas.length
      ? `Areas that matter to them: ${input.areas.map(areaName).join(", ")}`
      : null,
    ...GOAL_HORIZONS.map((h) => {
      const goals = input.goals.filter((g) => g.horizon === h);
      const lines = goals.map((g) => `- ${g.text}${g.area ? ` (${areaName(g.area)})` : ""}`);
      return `${GOAL_HORIZON_LABELS[h]}${h === "short" ? " (next six months)" : ""}:\n${lines.join("\n") || "(none)"}`;
    }),
  ]
    .filter(Boolean)
    .join("\n");
}

/** The Scouting Report's goals, for the daily recap. */
export function renderReportGoals(report: ScoutingReport): string {
  const list = (items: string[]) => items.map((i) => `- ${i}`).join("\n") || "(none)";
  return `Life goals, long term:\n${list(report.aspirations)}\nLife goals, next six months:\n${list(report.focuses)}`;
}
