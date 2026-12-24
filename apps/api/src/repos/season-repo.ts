import type { SeasonDto, SeasonMode } from "@rlo/shared";
import { and, desc, eq, ne } from "drizzle-orm";
import { seasons as seasonsTable, users, type seasonStatus } from "../db/schema";
import type { Executor } from "../db/client";
import { seasons } from "../db/schema";

const seasonColumns = {
  id: seasons.id,
  label: seasons.label,
  startsOn: seasons.startsOn,
  endsOn: seasons.endsOn,
  status: seasons.status,
  mode: seasons.mode,
  preseason: seasons.preseason,
};

export async function findLatest(db: Executor, userId: string): Promise<SeasonDto | null> {
  const rows = await db
    .select(seasonColumns)
    .from(seasons)
    .where(eq(seasons.userId, userId))
    .orderBy(desc(seasons.startsOn))
    .limit(1);
  return rows[0] ?? null;
}

/** Select-first so the common path is one query; the unique index settles concurrent creates. */
export async function findOrCreate(
  db: Executor,
  userId: string,
  period: { label: string; startsOn: string; endsOn: string },
): Promise<SeasonDto> {
  const byLabel = and(eq(seasons.userId, userId), eq(seasons.label, period.label));
  const [existing] = await db.select(seasonColumns).from(seasons).where(byLabel);
  if (existing) return existing;
  await db
    .insert(seasons)
    .values({ userId, ...period })
    .onConflictDoNothing({ target: [seasons.userId, seasons.label] });
  const rows = await db.select(seasonColumns).from(seasons).where(byLabel);
  return rows[0]!;
}

/**
 * Moves an onboarding that's still in "setup" from an earlier period into `period`. The season
 * row keeps its id, so its session, tree and answers come along. Does nothing for players who
 * already have a season for `period`, or none in setup.
 */
export async function moveSetupTo(
  db: Executor,
  userId: string,
  period: { label: string; startsOn: string; endsOn: string },
): Promise<void> {
  const mine = await db
    .select({ id: seasons.id, label: seasons.label, status: seasons.status })
    .from(seasons)
    .where(eq(seasons.userId, userId))
    .orderBy(desc(seasons.startsOn));
  if (mine.some((s) => s.label === period.label)) return;
  const unfinished = mine.find((s) => s.status === "setup");
  if (!unfinished) return;
  await db
    .update(seasons)
    .set({ label: period.label, startsOn: period.startsOn, endsOn: period.endsOn })
    .where(
      and(
        eq(seasons.id, unfinished.id),
        eq(seasons.status, "setup"),
        ne(seasons.label, period.label),
      ),
    );
}

export async function findLatestActive(db: Executor, userId: string): Promise<SeasonDto | null> {
  const rows = await db
    .select(seasonColumns)
    .from(seasons)
    .where(and(eq(seasons.userId, userId), eq(seasons.status, "active")))
    .orderBy(desc(seasons.startsOn))
    .limit(1);
  return rows[0] ?? null;
}

export async function findArchetype(db: Executor, seasonId: string) {
  const rows = await db
    .select({ name: seasons.archetype, description: seasons.archetypeDescription })
    .from(seasons)
    .where(eq(seasons.id, seasonId));
  return rows[0]?.name ? { name: rows[0].name, description: rows[0].description ?? "" } : null;
}

export async function update(
  db: Executor,
  id: string,
  changes: {
    status?: (typeof seasonStatus.enumValues)[number];
    mode?: SeasonMode;
    archetype?: string | null;
    archetypeDescription?: string | null;
    finalSnapshot?: unknown;
    setupEndsOn?: string | null;
    preseason?: boolean;
  },
): Promise<void> {
  await db.update(seasons).set(changes).where(eq(seasons.id, id));
}

/** Users with an active season: the ones scheduled jobs care about. */
export async function findActiveUsers(db: Executor) {
  return db
    .selectDistinct({ userId: users.id, timezone: users.timezone })
    .from(seasonsTable)
    .innerJoin(users, eq(users.id, seasonsTable.userId))
    .where(eq(seasonsTable.status, "active"));
}

export async function findById(db: Executor, id: string) {
  const rows = await db.select().from(seasons).where(eq(seasons.id, id));
  return rows[0] ?? null;
}

export async function findArchived(db: Executor, userId: string) {
  return db
    .select()
    .from(seasons)
    .where(and(eq(seasons.userId, userId), eq(seasons.status, "archived")))
    .orderBy(desc(seasons.startsOn));
}

/** Archives `id` only if it is still active; returns whether this call did it. */
export async function archiveIfActive(db: Executor, id: string, finalSnapshot: unknown) {
  const rows = await db
    .update(seasons)
    .set({ status: "archived", finalSnapshot })
    .where(and(eq(seasons.id, id), eq(seasons.status, "active")))
    .returning({ id: seasons.id });
  return rows.length > 0;
}
