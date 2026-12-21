import {
  cleanTotalText,
  cutStreaks,
  daysBetween,
  isSlip,
  localDateIn,
  phaseUse,
  type HabitConfig,
  type HabitPhaseDto,
} from "@rlo/shared";
import type { Database } from "../db/client";
import * as habitRepo from "../repos/habit-repo";
import type { HabitRow } from "../repos/habit-repo";
import * as capRepo from "../repos/salary-cap-repo";
import type { CappedHabitRow } from "../repos/salary-cap-repo";
import type { PublicUser } from "../repos/user-repo";

/**
 * What a habit was before it moved between the cap and cut (DESIGN.md §7.17). Each move starts a
 * new habit linked to the old, archived one, so the pages can show the whole story.
 */
export async function loadPhases(db: Database, user: PublicUser) {
  const today = localDateIn(user.timezone);
  const [habits, capped, used] = await Promise.all([
    habitRepo.findAllByUser(db, user.id),
    capRepo.findHabits(db, user.id),
    capRepo.findEntriesBetween(db, user.id, "1970-01-01", today),
  ]);
  const pastCuts = capped.flatMap((c) => c.movedFromHabitId ?? []);
  const entries = await habitRepo.findEntriesBetween(db, pastCuts, "1950-01-01", today);
  const dateOf = (at: Date) => localDateIn(user.timezone, at);

  const cutPhase = (h: HabitRow): HabitPhaseDto => {
    const to = h.archivedAt ? dateOf(h.archivedAt) : today;
    const slips = entries
      .filter(
        (e) =>
          e.habitId === h.id &&
          isSlip(h.type, h.config as HabitConfig, { num: e.valueNum, text: e.valueText }),
      )
      .map((e) => e.localDate);
    return {
      id: h.id,
      kind: "cut",
      from: h.startsOn,
      to,
      detail: cleanTotalText(cutStreaks(h.startsOn, to, slips)) ?? "Less than a day",
    };
  };
  const capPhase = (c: CappedHabitRow): HabitPhaseDto => {
    const mine = used.filter((e) => e.habitId === c.id);
    const to = c.archivedAt ? dateOf(c.archivedAt) : today;
    // Backfilled days can come before the day it was added.
    const from = mine.reduce((min, e) => (e.date < min ? e.date : min), dateOf(c.createdAt));
    const total = mine.reduce((sum, e) => sum + e.amount, 0);
    return {
      id: c.id,
      kind: "cap",
      from,
      to,
      detail: phaseUse(c.kind, c.unit, total, daysBetween(from, to) + 1),
    };
  };

  /** Oldest first. A link always points at an earlier habit, so this ends. */
  const beforeCapped = (c: CappedHabitRow): HabitPhaseDto[] => {
    const from = habits.find((h) => h.id === c.movedFromHabitId);
    return from ? [...beforeCut(from), cutPhase(from)] : [];
  };
  const beforeCut = (h: HabitRow): HabitPhaseDto[] => {
    const from = capped.find((c) => c.id === h.movedFromCapId);
    return from ? [...beforeCapped(from), capPhase(from)] : [];
  };
  return { beforeCapped, beforeCut };
}
