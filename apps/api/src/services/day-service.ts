import {
  dayOfWeek,
  isCut,
  isSlip,
  isEditableDate,
  isValidDate,
  localDateIn,
  validateHabitEntry,
  type DayDto,
  type DayHabitDto,
  mergeDayPrompts,
  type GuidedPromptDto,
  type HabitConfig,
  type HabitEntryValue,
} from "@rlo/shared";
import type { Database } from "../db/client";
import { badRequest, conflict, notFound } from "../errors";
import * as dayRepo from "../repos/day-repo";
import * as capRepo from "../repos/salary-cap-repo";
import * as cutRepo from "../repos/cut-repo";
import * as habitRepo from "../repos/habit-repo";
import * as eventRepo from "../repos/rating-event-repo";
import * as recapRepo from "../repos/recap-repo";
import * as userRepo from "../repos/user-repo";
import { loadLeafContext, toHabitDtos } from "./habit-service";
import { badgesByRecap } from "./badge-service";
import { invalidateDecay } from "./decay-service";
import { bodyForDay } from "./body-service";
import { scheduledPrompts } from "./custom-prompt-service";
import { objectivesForDay, saveObjectiveEntry } from "./objective-service";
import { workoutsForDay } from "./workout-service";
import { toRecapDto } from "./recap-view";
import { soulsDay } from "./souls-service";

async function resolveDate(db: Database, userId: string, date: string | undefined) {
  const user = await userRepo.findById(db, userId);
  if (!user) throw notFound("User not found");
  const today = localDateIn(user.timezone);
  const day = date ?? today;
  if (!isValidDate(day)) throw badRequest("Invalid date");
  if (day > today) throw badRequest("Can't log days in the future");
  return { day, today, user };
}

export async function requireEditable(db: Database, userId: string, date: string) {
  const resolved = await resolveDate(db, userId, date);
  if (!isEditableDate(resolved.day, resolved.today)) {
    throw conflict("That day is past the backfill window and can no longer be edited");
  }
  return resolved;
}

/**
 * A day's log: journal plus every habit that existed that day. Habits not scheduled for that
 * weekday are still listed (logging them is a bonus). Archived habits show only if logged.
 */
export async function getDay(db: Database, userId: string, date?: string): Promise<DayDto> {
  const { day, today, user } = await resolveDate(db, userId, date);
  const [log, rows, ctx, recap, objectives, workouts, body, ownPrompts, capEntries] =
    await Promise.all([
      dayRepo.find(db, userId, day),
      habitRepo.findAllByUser(db, userId),
      loadLeafContext(db, userId),
      recapRepo.findActiveDaily(db, userId, day),
      objectivesForDay(db, userId, day),
      workoutsForDay(db, userId, day, user.unitSystem),
      bodyForDay(db, user, day),
      scheduledPrompts(db, userId, day, user.timezone),
      capRepo.findEntriesBetween(db, userId, day, day),
    ]);
  const recapDto =
    recap && ctx
      ? toRecapDto(
          recap,
          ctx.nodes,
          await eventRepo.findActiveBySeason(db, ctx.season.id),
          ctx.season.mode,
          (await badgesByRecap(db, [recap.id])).get(recap.id),
          ctx.season.mode === "souls"
            ? await soulsDay(db, userId, ctx.season, user.timezone, day)
            : undefined,
        )
      : null;
  const entries = new Map(
    (
      await habitRepo.findEntriesOn(
        db,
        rows.map((r) => r.id),
        day,
      )
    ).map((e) => [e.habitId, e]),
  );
  const dtos = await toHabitDtos(db, rows, ctx);
  const weekday = dayOfWeek(day);

  const items = rows
    .map((row, i) => ({ row, dto: dtos[i]!, entry: entries.get(row.id) }))
    .filter(({ row, dto, entry }) => dto.startsOn <= day && (!row.archivedAt || entry))
    .map(({ dto, entry }): DayHabitDto => ({
      habit: dto,
      scheduled: dto.days.includes(weekday),
      entry: entry ? { num: entry.valueNum, text: entry.valueText } : null,
      ...(dto.type === "group" && { children: [] }),
    }));
  // Sub-habits sit under their group; an archived group still shows if a sub-habit was logged.
  const byId = new Map(items.map((item) => [item.habit.id, item]));
  for (const item of items) {
    const parentId = item.habit.parentId;
    if (!parentId) continue;
    let parent = byId.get(parentId);
    if (!parent) {
      const i = rows.findIndex((r) => r.id === parentId);
      if (i < 0) continue;
      parent = { habit: dtos[i]!, scheduled: item.scheduled, entry: null, children: [] };
      byId.set(parentId, parent);
      items.push(parent);
    }
    parent.children!.push(item);
  }
  const habits = items
    .filter((item) => !item.habit.parentId)
    .filter((item) => item.habit.type !== "group" || item.children!.length > 0)
    .sort((a, b) => Number(b.scheduled) - Number(a.scheduled));

  return {
    date: day,
    today,
    editable: isEditableDate(day, today),
    status: log?.status ?? "open",
    journal: log?.journal ?? "",
    habits,
    objectives,
    workouts,
    body,
    units: user.unitSystem,
    prompts: mergeDayPrompts((log?.prompts ?? []) as GuidedPromptDto[], ownPrompts),
    recap: recapDto,
    capLogged: capEntries.length > 0,
  };
}

export async function saveJournal(db: Database, userId: string, date: string, journal: string) {
  const { day } = await requireEditable(db, userId, date);
  await dayRepo.upsertJournal(db, userId, day, journal);
  await dayRepo.markStaleIfRecapped(db, userId, day);
  return getDay(db, userId, day);
}

/** Sets a habit's entry for the day; a value with neither number nor text clears it. */
export async function saveEntry(
  db: Database,
  userId: string,
  date: string,
  habitId: string,
  value: HabitEntryValue,
) {
  const { day } = await requireEditable(db, userId, date);
  const habit = await habitRepo.findById(db, userId, habitId);
  if (!habit || habit.archivedAt) throw notFound("Habit not found");
  if (day < habit.startsOn) throw badRequest(`This habit starts on ${habit.startsOn}`);

  const text = value.text?.trim() || null;
  if (value.num === null && text === null) {
    await habitRepo.deleteEntry(db, habit.id, day);
  } else {
    const problem = validateHabitEntry(habit.type, habit.config as HabitConfig, {
      num: value.num,
      text,
    });
    if (problem) throw badRequest(problem);
    await habitRepo.upsertEntry(db, habit.id, day, { valueNum: value.num, valueText: text });
  }
  // The entry decides whether a cut habit slipped, so clearing a slip drops its details too.
  const config = habit.config as HabitConfig;
  if (isCut(config) && !isSlip(habit.type, config, { num: value.num, text })) {
    await cutRepo.deleteSlipsOn(db, habit.id, day);
  }
  await dayRepo.markStaleIfRecapped(db, userId, day);
  // Completing (or un-completing) a linked habit on a past day changes that day's decay.
  await invalidateDecay(db, userId, day);
  return getDay(db, userId, day);
}

/** Sets what a manual goal gained on the day; null or 0 clears it. */
export async function saveObjective(
  db: Database,
  userId: string,
  date: string,
  objectiveId: string,
  value: number | null,
) {
  const { day } = await requireEditable(db, userId, date);
  await saveObjectiveEntry(db, userId, day, objectiveId, value);
  await dayRepo.markStaleIfRecapped(db, userId, day);
  return getDay(db, userId, day);
}

/** Answers to the day's guided questions, by position; null clears an answer. */
export async function savePromptAnswers(
  db: Database,
  userId: string,
  date: string,
  answers: (string | null)[],
) {
  const { day, user } = await requireEditable(db, userId, date);
  const [log, ownPrompts] = await Promise.all([
    dayRepo.find(db, userId, day),
    scheduledPrompts(db, userId, day, user.timezone),
  ]);
  // Positions match what getDay showed: the scout's questions, then the player's own.
  const prompts = mergeDayPrompts((log?.prompts ?? []) as GuidedPromptDto[], ownPrompts);
  if (answers.length > prompts.length) throw badRequest("There are no questions for that day");
  const updated = prompts.map((p, i) =>
    i < answers.length ? { ...p, answer: answers[i]?.trim() || null } : p,
  );
  await dayRepo.setPrompts(db, userId, day, updated);
  await dayRepo.markStaleIfRecapped(db, userId, day);
  return getDay(db, userId, day);
}
