-- The 25-100 scale (DESIGN.md §4.8): a typical adult is now 60. Every rating is restated once with
-- one curve through 0 -> 25, 50 -> 60 and 90 -> 90, as a "ratings_update" ledger event per leaf.

-- Recreated rather than ALTER TYPE ... ADD VALUE: a new enum value can't be used in the
-- transaction that adds it, and all pending migrations run in one.
ALTER TYPE "public"."rating_event_source" RENAME TO "rating_event_source_old";--> statement-breakpoint
CREATE TYPE "public"."rating_event_source" AS ENUM('onboarding', 'daily_recap', 'weekly_review', 'decay', 'recalibration', 'ratings_update');--> statement-breakpoint
ALTER TABLE "rating_events" ALTER COLUMN "source" TYPE "public"."rating_event_source" USING "source"::text::"public"."rating_event_source";--> statement-breakpoint
DROP TYPE "public"."rating_event_source_old";--> statement-breakpoint

CREATE FUNCTION "rescale_rating"(v numeric) RETURNS numeric LANGUAGE sql IMMUTABLE AS $$
  SELECT CASE
    WHEN v < 50 THEN 25 + 0.7 * GREATEST(v, 0)
    WHEN v < 90 THEN 60 + 0.75 * (v - 50)
    ELSE v
  END
$$;--> statement-breakpoint

-- Finished seasons too, so old seasons and season cards stay comparable with new ones.
INSERT INTO "rating_events" ("node_id", "season_id", "delta", "source", "reason")
SELECT t."node_id", t."season_id", round("rescale_rating"(t."total"), 2) - t."total", 'ratings_update',
  'Scale update: a typical adult is now 60 and the floor is 25.'
FROM (
  SELECT "node_id", "season_id", sum("delta") AS "total"
  FROM "rating_events" WHERE "voided_at" IS NULL GROUP BY "node_id", "season_id"
) t
WHERE round("rescale_rating"(t."total"), 2) <> t."total";--> statement-breakpoint

UPDATE "decay_rules" SET "floor" = round("rescale_rating"("floor"), 1);--> statement-breakpoint

-- Goals are in the season mode's units; only Rating seasons' goals are ratings.
UPDATE "goals" g SET "target_value" = round("rescale_rating"(g."target_value"), 1)
FROM "rating_nodes" n JOIN "seasons" s ON s."id" = n."season_id"
WHERE n."id" = g."node_id" AND s."mode" = 'rating';--> statement-breakpoint

UPDATE "recaps" r SET "output" = jsonb_set(r."output", '{projections}', (
  SELECT COALESCE(jsonb_agg(p || jsonb_build_object('value', round("rescale_rating"((p->>'value')::numeric), 1)) ORDER BY i), '[]'::jsonb)
  FROM jsonb_array_elements(r."output"->'projections') WITH ORDINALITY AS x(p, i)
))
WHERE r."kind" = 'weekly' AND jsonb_typeof(r."output"->'projections') = 'array'
  AND COALESCE(r."output"->>'mode', 'rating') = 'rating';--> statement-breakpoint

-- Season cards: leaves from the restated ledger, parents rolled up again from them.
CREATE TEMP TABLE "restated" ON COMMIT DROP AS
SELECT e."node_id" AS "id", LEAST(100, GREATEST(25, sum(e."delta"))) AS "value"
FROM "rating_events" e JOIN "seasons" s ON s."id" = e."season_id"
WHERE e."voided_at" IS NULL AND s."status" = 'archived'
  AND NOT EXISTS (
    SELECT 1 FROM "rating_nodes" c WHERE c."parent_id" = e."node_id" AND c."archived_at" IS NULL
  )
GROUP BY e."node_id";--> statement-breakpoint
DO $$
BEGIN
  FOR d IN REVERSE 3..1 LOOP
    INSERT INTO "restated" ("id", "value")
    SELECT c."parent_id", sum(r."value" * c."weight") / sum(c."weight")
    FROM "rating_nodes" c JOIN "restated" r ON r."id" = c."id"
    WHERE c."depth" = d AND c."archived_at" IS NULL
    GROUP BY c."parent_id";
  END LOOP;
END $$;--> statement-breakpoint
UPDATE "seasons" s SET "final_snapshot" = s."final_snapshot" || jsonb_build_object(
  'overall', (
    SELECT round(COALESCE(
      (SELECT r."value" FROM "restated" r JOIN "rating_nodes" n ON n."id" = r."id"
       WHERE n."season_id" = s."id" AND n."parent_id" IS NULL),
      "rescale_rating"((s."final_snapshot"->>'overall')::numeric)
    ), 2)
  ),
  'nodes', (
    SELECT COALESCE(jsonb_agg(
      CASE WHEN x."node"->>'value' IS NULL THEN x."node"
      ELSE x."node" || jsonb_build_object('value', round(COALESCE(
        (SELECT r."value" FROM "restated" r WHERE r."id"::text = x."node"->>'id'),
        "rescale_rating"((x."node"->>'value')::numeric)
      ), 2)) END ORDER BY x."i"
    ), '[]'::jsonb)
    FROM jsonb_array_elements(COALESCE(s."final_snapshot"->'nodes', '[]'::jsonb)) WITH ORDINALITY AS x("node", "i")
  )
)
WHERE s."status" = 'archived' AND s."final_snapshot" IS NOT NULL;--> statement-breakpoint
DROP TABLE "restated";--> statement-breakpoint
DROP FUNCTION "rescale_rating"(numeric);
