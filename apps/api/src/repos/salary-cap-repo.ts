import { and, asc, between, eq } from "drizzle-orm";
import type { Executor } from "../db/client";
import {
  capClearDays,
  capEntries,
  capHits,
  capLimits,
  cappedHabits,
  salaryCaps,
} from "../db/schema";

export type CappedHabitRow = typeof cappedHabits.$inferSelect;

/** Every capped habit, archived ones included (past weeks still count them). */
export async function findHabits(db: Executor, userId: string): Promise<CappedHabitRow[]> {
  return db
    .select()
    .from(cappedHabits)
    .where(eq(cappedHabits.userId, userId))
    .orderBy(asc(cappedHabits.createdAt), asc(cappedHabits.id));
}

export async function findHabit(
  db: Executor,
  userId: string,
  id: string,
): Promise<CappedHabitRow | null> {
  const rows = await db
    .select()
    .from(cappedHabits)
    .where(and(eq(cappedHabits.id, id), eq(cappedHabits.userId, userId)));
  return rows[0] ?? null;
}

export async function insertHabit(
  db: Executor,
  row: typeof cappedHabits.$inferInsert,
): Promise<CappedHabitRow> {
  const rows = await db.insert(cappedHabits).values(row).returning();
  return rows[0]!;
}

export async function updateHabit(
  db: Executor,
  id: string,
  changes: Partial<Pick<CappedHabitRow, "name" | "unit" | "archivedAt">>,
): Promise<void> {
  if (!Object.keys(changes).length) return;
  await db.update(cappedHabits).set(changes).where(eq(cappedHabits.id, id));
}

export async function findHits(db: Executor, userId: string) {
  return db
    .select({ habitId: capHits.habitId, fromDate: capHits.fromDate, hit: capHits.hit })
    .from(capHits)
    .innerJoin(cappedHabits, eq(capHits.habitId, cappedHabits.id))
    .where(eq(cappedHabits.userId, userId));
}

/** Sets a habit's hit from a day on; a second change the same day replaces the first. */
export async function setHit(db: Executor, habitId: string, fromDate: string, hit: number) {
  await db
    .insert(capHits)
    .values({ habitId, fromDate, hit })
    .onConflictDoUpdate({ target: [capHits.habitId, capHits.fromDate], set: { hit } });
}

export async function findLimits(db: Executor, userId: string) {
  return db
    .select({
      habitId: capLimits.habitId,
      fromDate: capLimits.fromDate,
      weekly: capLimits.weekly,
      step: capLimits.step,
      everyWeeks: capLimits.everyWeeks,
    })
    .from(capLimits)
    .innerJoin(cappedHabits, eq(capLimits.habitId, cappedHabits.id))
    .where(eq(cappedHabits.userId, userId));
}

/** Sets a habit's weekly limit from a day on, like `setHit`. */
export async function setLimit(
  db: Executor,
  habitId: string,
  fromDate: string,
  limit: Pick<typeof capLimits.$inferSelect, "weekly" | "step" | "everyWeeks">,
) {
  await db
    .insert(capLimits)
    .values({ habitId, fromDate, ...limit })
    .onConflictDoUpdate({ target: [capLimits.habitId, capLimits.fromDate], set: limit });
}

export async function findCaps(db: Executor, userId: string) {
  return db
    .select({ fromDate: salaryCaps.fromDate, cap: salaryCaps.cap })
    .from(salaryCaps)
    .where(eq(salaryCaps.userId, userId));
}

export async function setCap(db: Executor, userId: string, fromDate: string, cap: number) {
  await db
    .insert(salaryCaps)
    .values({ userId, fromDate, cap })
    .onConflictDoUpdate({ target: [salaryCaps.userId, salaryCaps.fromDate], set: { cap } });
}

export async function findEntriesBetween(db: Executor, userId: string, from: string, to: string) {
  return db
    .select({
      habitId: capEntries.habitId,
      date: capEntries.localDate,
      amount: capEntries.amount,
    })
    .from(capEntries)
    .innerJoin(cappedHabits, eq(capEntries.habitId, cappedHabits.id))
    .where(and(eq(cappedHabits.userId, userId), between(capEntries.localDate, from, to)));
}

export async function setEntry(db: Executor, habitId: string, localDate: string, amount: number) {
  await db
    .insert(capEntries)
    .values({ habitId, localDate, amount })
    .onConflictDoUpdate({ target: [capEntries.habitId, capEntries.localDate], set: { amount } });
}

export async function deleteEntry(db: Executor, habitId: string, localDate: string) {
  await db
    .delete(capEntries)
    .where(and(eq(capEntries.habitId, habitId), eq(capEntries.localDate, localDate)));
}

export async function findClearDays(db: Executor, userId: string): Promise<string[]> {
  const rows = await db
    .select({ date: capClearDays.localDate })
    .from(capClearDays)
    .where(eq(capClearDays.userId, userId));
  return rows.map((r) => r.date);
}

export async function setClear(db: Executor, userId: string, localDate: string, clear: boolean) {
  if (clear) {
    await db.insert(capClearDays).values({ userId, localDate }).onConflictDoNothing();
  } else {
    await db
      .delete(capClearDays)
      .where(and(eq(capClearDays.userId, userId), eq(capClearDays.localDate, localDate)));
  }
}
