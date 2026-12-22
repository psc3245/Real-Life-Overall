import { z } from "zod";
import { DEFAULT_IMPORTANCE, IMPORTANCE_MAX, MAX_NODE_NAME_LENGTH } from "../constants";
import { CATEGORY_TEMPLATES } from "../templates";
import { MAX_REPORT_LINE } from "./scouting-report";
import type { TreeDraftNode } from "./tree";

/**
 * Life goals (DESIGN.md §5.10): what the player wants, long term and in the next six months. They
 * decide what gets measured and how much it counts. Setting a goal never earns points; progress
 * toward one does, through the recaps. After onboarding they live in the Scouting Report, as
 * aspirations (long) and focuses (short).
 */
export const GOAL_HORIZONS = ["long", "short"] as const;
export type GoalHorizon = (typeof GOAL_HORIZONS)[number];
export const GOAL_HORIZON_LABELS: Record<GoalHorizon, string> = {
  long: "Long-term goals",
  short: "Short-term goals",
};
export const GOAL_HORIZON_DETAILS: Record<GoalHorizon, string> = {
  long: "Where you want your life to go.",
  short: "What you want to get done in the next six months.",
};

export const MAX_GOALS_PER_HORIZON = 3;
export const MAX_LIFE_AREAS = 7;

export interface LifeGoal {
  text: string;
  horizon: GoalHorizon;
  /** One of the picked areas, or null. */
  area: string | null;
}

export interface LifeGoals {
  /** Starter category keys ("fitness") or the player's own names. */
  areas: string[];
  goals: LifeGoal[];
}

const area = z.string().trim().min(1).max(MAX_NODE_NAME_LENGTH);

/** PUT /onboarding/goals. Empty lists skip the step. */
export const lifeGoalsBodySchema = z
  .object({
    areas: z.array(area).max(MAX_LIFE_AREAS),
    goals: z.array(
      z.object({
        text: z.string().trim().min(1).max(MAX_REPORT_LINE),
        horizon: z.enum(GOAL_HORIZONS),
        area: area.nullable().default(null),
      }),
    ),
  })
  .superRefine((v, ctx) => {
    for (const h of GOAL_HORIZONS) {
      if (v.goals.filter((g) => g.horizon === h).length > MAX_GOALS_PER_HORIZON) {
        ctx.addIssue({
          code: "custom",
          message: `At most ${MAX_GOALS_PER_HORIZON} goals of each kind`,
        });
      }
    }
  })
  .transform((v): LifeGoals => {
    const seen = new Set<string>();
    const areas = v.areas.filter((a) => {
      const key = areaName(a).toLowerCase();
      return !seen.has(key) && seen.add(key);
    });
    const known = new Set(areas);
    return {
      areas,
      goals: v.goals.map((g) => ({ ...g, area: g.area && known.has(g.area) ? g.area : null })),
    };
  });
/** `build` goes straight to the tree, started from the picked areas, instead of the chat. */
export const saveGoalsBodySchema = z.intersection(
  lifeGoalsBodySchema,
  z.object({ build: z.boolean().default(false) }),
);
export type LifeGoalsBody = z.input<typeof saveGoalsBodySchema>;

/** "fitness" → "Fitness"; the player's own areas are already names. */
export const areaName = (area: string): string =>
  CATEGORY_TEMPLATES.find((t) => t.key === area)?.name ?? area;

/** Areas and goals as the scout reports them from the chat: free text, in any amount. */
export interface HeardGoals {
  areas: string[];
  longTermGoals: { text: string; area: string | null }[];
  shortTermGoals: { text: string; area: string | null }[];
}

/**
 * Fits what the scout heard to the same limits as the form: starter areas become their keys,
 * repeats go, and a goal's area is added to the list when there's room.
 */
export function heardToGoals(heard: HeardGoals): LifeGoals {
  const areas: string[] = [];
  const read = (raw: string | null): string | null => {
    const name = raw?.trim().slice(0, MAX_NODE_NAME_LENGTH).trim().toLowerCase();
    if (!name) return null;
    const starter = CATEGORY_TEMPLATES.find((t) => t.key === name || t.name.toLowerCase() === name);
    const own = starter?.key ?? raw!.trim().slice(0, MAX_NODE_NAME_LENGTH).trim();
    const known = areas.find((a) => areaName(a).toLowerCase() === areaName(own).toLowerCase());
    if (known) return known;
    if (areas.length >= MAX_LIFE_AREAS) return null;
    areas.push(own);
    return own;
  };
  heard.areas.forEach(read);
  const goals = (list: HeardGoals["longTermGoals"], horizon: GoalHorizon): LifeGoal[] => {
    const seen = new Set<string>();
    return list
      .map((g) => ({ text: g.text.trim().slice(0, MAX_REPORT_LINE).trim(), area: g.area }))
      .filter(({ text }) => {
        const key = text.toLowerCase();
        return key !== "" && !seen.has(key) && seen.add(key);
      })
      .slice(0, MAX_GOALS_PER_HORIZON)
      .map(({ text, area }) => ({ text, horizon, area: read(area) }));
  };
  const all = [...goals(heard.longTermGoals, "long"), ...goals(heard.shortTermGoals, "short")];
  return { areas, goals: all };
}

export const goalTexts = (goals: LifeGoals | null, horizon: GoalHorizon): string[] =>
  goals?.goals.filter((g) => g.horizon === horizon).map((g) => g.text) ?? [];

/** What a goal adds to its area's starting weight. */
const LONG_GOAL_WEIGHT = 2;
const SHORT_GOAL_WEIGHT = 1;

/**
 * The starting tree when there's no scout to draft one: a starter category per picked area (a
 * plain category for the player's own), weighted up where they have goals. They edit it next.
 */
export function starterTree({ areas, goals }: LifeGoals): TreeDraftNode[] {
  return areas.flatMap((a) => {
    const template = CATEGORY_TEMPLATES.find((t) => t.key === a);
    const mine = goals.filter((g) => g.area === a);
    const weight = Math.min(
      IMPORTANCE_MAX,
      DEFAULT_IMPORTANCE +
        mine.reduce(
          (sum, g) => sum + (g.horizon === "long" ? LONG_GOAL_WEIGHT : SHORT_GOAL_WEIGHT),
          0,
        ),
    );
    return [
      {
        key: a,
        parentKey: null,
        name: areaName(a),
        description: template?.description ?? "",
        weight,
        templateKey: template?.key ?? null,
      },
      ...(template?.attributes ?? []).map((t) => ({
        key: t.key,
        parentKey: a,
        name: t.name,
        description: t.description,
        weight: DEFAULT_IMPORTANCE,
        templateKey: t.key,
      })),
    ];
  });
}
