import { and, asc, eq, inArray, type SQL } from "drizzle-orm";
import type { Executor } from "../db/client";
import { cutEvents, habits } from "../db/schema";

export type CutEventRow = typeof cutEvents.$inferSelect;

/** Every block and slip on these habits, oldest first. */
export async function findEvents(db: Executor, habitIds: string[]): Promise<CutEventRow[]> {
  if (!habitIds.length) return [];
  return db
    .select()
    .from(cutEvents)
    .where(inArray(cutEvents.habitId, habitIds))
    .orderBy(asc(cutEvents.localDate), asc(cutEvents.createdAt));
}

export async function findEvent(db: Executor, userId: string, id: string) {
  const rows = await db
    .select({ event: cutEvents })
    .from(cutEvents)
    .innerJoin(habits, eq(habits.id, cutEvents.habitId))
    .where(and(eq(cutEvents.id, id), eq(habits.userId, userId)));
  return rows[0]?.event ?? null;
}

const onDay = (habitId: string, localDate: string, ...more: SQL[]) =>
  and(eq(cutEvents.habitId, habitId), eq(cutEvents.localDate, localDate), ...more);

export async function findEventsOn(db: Executor, habitId: string, localDate: string) {
  return db.select().from(cutEvents).where(onDay(habitId, localDate));
}

export async function insertEvent(db: Executor, row: typeof cutEvents.$inferInsert) {
  const rows = await db.insert(cutEvents).values(row).returning();
  return rows[0]!;
}

export async function updateEvent(
  db: Executor,
  id: string,
  changes: Partial<Pick<CutEventRow, "minutes" | "trigger" | "note">>,
) {
  if (!Object.keys(changes).length) return;
  await db.update(cutEvents).set(changes).where(eq(cutEvents.id, id));
}

export async function deleteEvent(db: Executor, id: string) {
  await db.delete(cutEvents).where(eq(cutEvents.id, id));
}

export async function deleteSlipsOn(db: Executor, habitId: string, localDate: string) {
  await db.delete(cutEvents).where(onDay(habitId, localDate, eq(cutEvents.kind, "slip")));
}
