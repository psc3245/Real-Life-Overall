import { PGlite } from "@electric-sql/pglite";
import { computeNodeValues } from "@rlo/shared";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";

const dir = resolve(import.meta.dirname, "../drizzle");
const journal = JSON.parse(readFileSync(`${dir}/meta/_journal.json`, "utf8")) as {
  entries: { tag: string }[];
};
const TAG = "0045_rating_scale";
const sqlOf = (tag: string) => readFileSync(`${dir}/${tag}.sql`, "utf8");

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

/** A player on the old 0-100 scale: one archived season and one active one, same tree. */
async function oldScaleDb() {
  const db = new PGlite();
  for (const { tag } of journal.entries) {
    if (tag === TAG) break;
    await db.exec(sqlOf(tag));
  }
  await db.exec(
    `INSERT INTO users (id, email, username, display_name) VALUES ('${id(1)}', 'a@b.c', 'a', 'A')`,
  );
  for (const [s, status, label] of [
    [10, "archived", "2026-Q4"],
    [20, "active", "2026-12"],
  ] as const) {
    await db.exec(`
      INSERT INTO seasons (id, user_id, label, starts_on, ends_on, status)
        VALUES ('${id(s)}', '${id(1)}', '${label}', '2026-10-01', '2026-11-30', '${status}');
      INSERT INTO rating_nodes (id, user_id, season_id, parent_id, name, depth, weight) VALUES
        ('${id(s + 1)}', '${id(1)}', '${id(s)}', NULL, 'Overall', 0, 1),
        ('${id(s + 2)}', '${id(1)}', '${id(s)}', '${id(s + 1)}', 'Fitness', 1, 3),
        ('${id(s + 3)}', '${id(1)}', '${id(s)}', '${id(s + 1)}', 'Career', 1, 1),
        ('${id(s + 4)}', '${id(1)}', '${id(s)}', '${id(s + 2)}', 'Cardio', 2, 2),
        ('${id(s + 5)}', '${id(1)}', '${id(s)}', '${id(s + 2)}', 'Strength', 2, 1);
      INSERT INTO rating_events (node_id, season_id, delta, source, reason, voided_at) VALUES
        ('${id(s + 3)}', '${id(s)}', 95, 'onboarding', 'x', NULL),
        ('${id(s + 4)}', '${id(s)}', 68, 'onboarding', 'x', NULL),
        ('${id(s + 4)}', '${id(s)}', 2, 'daily_recap', 'x', NULL),
        ('${id(s + 4)}', '${id(s)}', 3, 'daily_recap', 'x', now()),
        ('${id(s + 5)}', '${id(s)}', 30, 'onboarding', 'x', NULL);
      INSERT INTO decay_rules (node_id, grace_days, per_day, floor) VALUES ('${id(s + 4)}', 3, 0.2, 50);
      INSERT INTO goals (node_id, target_value) VALUES ('${id(s + 4)}', 80);`);
  }
  const node = (n: number, value: number | null) => ({ id: id(n), name: "n", value, growth: 2 });
  await db.query("UPDATE seasons SET final_snapshot = $1 WHERE id = $2", [
    JSON.stringify({
      mode: "rating",
      overall: 66.25,
      growth: 2,
      nodes: [node(11, 66.25), node(12, 56.67), node(13, 95), node(14, 70), node(15, null)],
    }),
    id(10),
  ]);
  await db.query(
    `INSERT INTO recaps (user_id, season_id, kind, period_start, period_end, narrative, prompt_version, output)
     VALUES ($1, $2, 'weekly', '2026-12-01', '2026-12-07', 'x', 'v', $3)`,
    [id(1), id(20), JSON.stringify({ projections: [{ nodeId: id(21), value: 70 }] })],
  );
  return db;
}

describe("the 25-100 scale migration", () => {
  it("restates ratings, floors, goals, projections and season cards once", async () => {
    const db = await oldScaleDb();
    await db.exec(`BEGIN; ${sqlOf(TAG)}; COMMIT;`);

    const values = await db.query<{ node_id: string; value: string }>(
      "SELECT node_id, sum(delta) AS value FROM rating_events WHERE voided_at IS NULL GROUP BY node_id",
    );
    const leaves = new Map(values.rows.map((r) => [r.node_id, Number(r.value)]));
    for (const s of [10, 20]) {
      expect(leaves.get(id(s + 3))).toBe(95); // 90+ is unchanged
      expect(leaves.get(id(s + 4))).toBe(75); // 70
      expect(leaves.get(id(s + 5))).toBe(46); // 30
    }
    const updates = await db.query<{ n: number }>(
      "SELECT count(*)::int AS n FROM rating_events WHERE source = 'ratings_update'",
    );
    expect(updates.rows[0]!.n).toBe(4);

    const one = async (q: string) => Number(Object.values((await db.query<object>(q)).rows[0]!)[0]);
    expect(await one("SELECT floor FROM decay_rules LIMIT 1")).toBe(60);
    expect(await one("SELECT target_value FROM goals LIMIT 1")).toBe(82.5);
    expect(await one("SELECT output->'projections'->0->>'value' FROM recaps")).toBe(75);

    // The card's parents match what the app would roll up from the restated leaves.
    const rolled = computeNodeValues(
      [
        { id: id(11), parentId: null, depth: 0, weight: 1 },
        { id: id(12), parentId: id(11), depth: 1, weight: 3 },
        { id: id(13), parentId: id(11), depth: 1, weight: 1 },
        { id: id(14), parentId: id(12), depth: 2, weight: 2 },
        { id: id(15), parentId: id(12), depth: 2, weight: 1 },
      ],
      leaves,
    );
    const card = (
      await db.query<{ s: { overall: number; growth: number; nodes: { value: number | null }[] } }>(
        "SELECT final_snapshot AS s FROM seasons WHERE status = 'archived'",
      )
    ).rows[0]!.s;
    expect(card.overall).toBeCloseTo(rolled.get(id(11))!, 2);
    expect(card.growth).toBe(2);
    expect(card.nodes[1]!.value).toBeCloseTo(rolled.get(id(12))!, 2);
    expect(card.nodes[4]!.value).toBeNull();
  });
});
