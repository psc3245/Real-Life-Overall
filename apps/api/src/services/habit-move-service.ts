import {
  ALL_DAYS,
  cutHabitProblem,
  localDateIn,
  normalizeHabitConfig,
  type CutDetailDto,
  type moveToCapBodySchema,
  type moveToCutBodySchema,
  type SalaryCapDto,
} from "@rlo/shared";
import type { z } from "zod";
import type { Database } from "../db/client";
import { badRequest, conflict, notFound } from "../errors";
import * as habitRepo from "../repos/habit-repo";
import * as capRepo from "../repos/salary-cap-repo";
import * as userRepo from "../repos/user-repo";
import { checkCutRoom, checkReplacement, getCut, requireCut } from "./cut-service";
import { getSalaryCap, insertCapHabit, requireHabit } from "./salary-cap-service";

/**
 * Moves a bad habit between the cap and cut (DESIGN.md §7.17). What past entries mean depends on
 * which it was, so a move archives the habit and starts a linked one from today.
 */

async function requireUser(db: Database, userId: string) {
  const user = await userRepo.findById(db, userId);
  if (!user) throw notFound("User not found");
  return user;
}

export async function moveToCut(
  db: Database,
  userId: string,
  cappedId: string,
  input: z.output<typeof moveToCutBodySchema>,
): Promise<CutDetailDto> {
  const [user, capped, habits] = await Promise.all([
    requireUser(db, userId),
    requireHabit(db, userId, cappedId),
    habitRepo.findAllByUser(db, userId),
  ]);
  const problem = cutHabitProblem(capped.name);
  if (problem) throw badRequest(problem);
  checkCutRoom(habits);
  checkReplacement(habits, input.replacementId);
  const cut = await db.transaction(async (tx) => {
    await capRepo.updateHabit(tx, cappedId, { archivedAt: new Date() });
    return habitRepo.insert(tx, {
      userId,
      name: capped.name,
      type: "checkbox",
      config: normalizeHabitConfig("checkbox", { direction: "avoid", cut: input }),
      days: ALL_DAYS,
      startsOn: localDateIn(user.timezone),
      sortOrder: habits.length,
      movedFromCapId: cappedId,
    });
  });
  return getCut(db, userId, cut.id);
}

export async function moveToCap(
  db: Database,
  userId: string,
  cutId: string,
  { cap, ...input }: z.output<typeof moveToCapBodySchema>,
): Promise<SalaryCapDto> {
  const [user, , caps] = await Promise.all([
    requireUser(db, userId),
    requireCut(db, userId, cutId),
    capRepo.findCaps(db, userId),
  ]);
  if (!caps.length && cap === undefined) throw conflict("Set a weekly cap first");
  await db.transaction(async (tx) => {
    await insertCapHabit(tx, user, input, { movedFromHabitId: cutId });
    await habitRepo.update(tx, cutId, { archivedAt: new Date() });
    if (!caps.length) await capRepo.setCap(tx, userId, localDateIn(user.timezone), cap!);
  });
  return getSalaryCap(db, userId);
}
