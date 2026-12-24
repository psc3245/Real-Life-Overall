import { z } from "zod";
import type { SeasonMode } from "../rating/growth";
import type { LifeGoals } from "./life-goals";
import type { PlayerProfileDto } from "./player";
import type { Answers, ChatMessageDto, QuestionDto } from "./questionnaire";
import {
  IMPORTANCE_MAX,
  IMPORTANCE_MIN,
  MAX_NODE_DESCRIPTION_LENGTH,
  MAX_NODE_NAME_LENGTH,
} from "../constants";

export const ONBOARDING_STAGES = [
  "profile",
  "goals",
  "discovery",
  "tree",
  "weights",
  "questionnaire",
  "followup",
  "rating",
  "complete",
] as const;
export type OnboardingStage = (typeof ONBOARDING_STAGES)[number];

const importance = z.number().int().min(IMPORTANCE_MIN).max(IMPORTANCE_MAX);

export interface RatingNodeDto {
  id: string;
  parentId: string | null;
  name: string;
  description: string;
  depth: number;
  weight: number;
  sortOrder: number;
  templateKey: string | null;
}

export interface SeasonDto {
  id: string;
  label: string;
  startsOn: string;
  endsOn: string;
  status: "setup" | "active" | "archived";
  mode: SeasonMode;
  /** The days before a late joiner's first full season: off the record (DESIGN.md §7.1). */
  preseason: boolean;
}

/**
 * How starting ratings are set (DESIGN.md §5.1): the AI scout (questionnaire, follow-up chat,
 * model ratings; Premium) or the Combine (standard questions with fixed scores, no AI).
 */
export const ONBOARDING_METHODS = ["scout", "combine"] as const;
export type OnboardingMethod = (typeof ONBOARDING_METHODS)[number];

export const generateQuestionnaireBodySchema = z.object({
  method: z.enum(ONBOARDING_METHODS).optional(),
});

export interface OnboardingStateDto {
  stage: OnboardingStage;
  /** Picked when the questionnaire is generated. */
  method: OnboardingMethod;
  season: SeasonDto;
  /** The player's own date of birth and background (DESIGN.md §5.10). */
  profile: PlayerProfileDto;
  /** Areas and goals, from the scout's chat or the form; null until there are any. */
  goals: LifeGoals | null;
  priorities: string | null;
  weightRationale: string | null;
  /** The discovery conversation; `done` once the scout has enough to draft a tree. */
  discovery: { messages: ChatMessageDto[]; done: boolean };
  /** Why the scout drafted the tree it did, shown on the build step. */
  templateRationale: string | null;
  /** Includes the Overall root (parentId null). Empty until the tree is first saved. */
  nodes: RatingNodeDto[];
  /** Null until generated; once it exists the tree and weights are locked. */
  questionnaire: QuestionDto[] | null;
  answers: Answers;
  chat: ChatMessageDto[];
}

// Request bodies

export const suggestAttributesBodySchema = z.object({
  name: z.string().trim().min(1).max(MAX_NODE_NAME_LENGTH),
  description: z.string().trim().max(MAX_NODE_DESCRIPTION_LENGTH).default(""),
  existing: z.array(z.string().max(MAX_NODE_NAME_LENGTH)).max(20).default([]),
});

export const suggestWeightsBodySchema = z.object({
  priorities: z.string().trim().max(1000).default(""),
});

export const saveWeightsBodySchema = z.object({
  weights: z
    .array(z.object({ nodeId: z.uuid(), weight: importance }))
    .min(1)
    .max(100),
});

// Responses

export interface AttributeSuggestionDto {
  name: string;
  description: string;
}

export interface WeightSuggestionDto {
  weights: { nodeId: string; weight: number }[];
  rationale: string;
}

// LLM outputs. Every field is required (nullable where optional) so the schemas work with
// providers' strict structured-output modes.

export const attributeSuggestionOutputSchema = z.object({
  attributes: z
    .array(
      z.object({
        name: z.string().describe(`Short attribute name, at most ${MAX_NODE_NAME_LENGTH} chars`),
        description: z.string().describe("One short sentence describing what it measures"),
      }),
    )
    .describe("3 to 5 attributes"),
});

export const weightSuggestionOutputSchema = z.object({
  weights: z.array(
    z.object({
      ref: z.string().describe("The node ref exactly as given, e.g. n3"),
      importance: z.number().describe("Integer 1-10, relative to the node's siblings"),
    }),
  ),
  rationale: z.string().describe("2-4 neutral sentences explaining the weighting"),
});

// Discovery (DESIGN.md §5.1): a short conversation, then an AI-drafted tree.

export const MAX_DISCOVERY_TURNS = 8;
/** User answers needed before a template can be drafted. */
export const MIN_DISCOVERY_ANSWERS = 2;

const heardGoal = z.object({
  text: z.string().describe("The goal in their words, one short line"),
  area: z.string().nullable().describe("The one of `areas` it belongs to, or null"),
});

export const discoveryOutputSchema = z.object({
  reply: z.string().describe("Your next message: one question, or a short wrap-up when done"),
  done: z.boolean().describe("true once you know enough to draft their rating tree"),
  areas: z
    .array(z.string())
    .describe(
      "Every area of life they care about so far, at most 7. A starter area's name when it " +
        "fits, else 1-3 words of their own. [] when none are clear yet",
    ),
  longTermGoals: z.array(heardGoal).describe("Every long-term life goal so far, at most 3"),
  shortTermGoals: z
    .array(heardGoal)
    .describe("Every goal for the next six months so far, at most 3"),
});

const templateLeaf = z.object({
  name: z.string().describe(`Short attribute name, at most ${MAX_NODE_NAME_LENGTH} chars`),
  description: z.string().describe("One short sentence on what it measures"),
  weight: z.number().describe("Importance among its siblings, 1-10"),
});

export const templateOutputSchema = z.object({
  categories: z
    .array(
      z.object({
        name: z.string(),
        description: z.string(),
        weight: z.number().describe("Importance among categories, 1-10"),
        templateKey: z
          .string()
          .nullable()
          .describe("The matching starter category key if it is one of them, else null"),
        attributes: z
          .array(
            templateLeaf.extend({
              subAttributes: z
                .array(templateLeaf)
                .describe("Usually []; only when the user cares about finer detail here"),
            }),
          )
          .describe("2-5 attributes"),
      }),
    )
    .describe("3-7 categories covering what matters to this user"),
  rationale: z.string().describe("2-4 sentences to the user on why this shape and these weights"),
  longTermGoals: z
    .array(z.string())
    .describe("Every long-term life goal they have now, in their words, short lines, at most 3"),
  shortTermGoals: z
    .array(z.string())
    .describe("Every goal for the next six months, in their words, short lines, at most 3"),
  priorities: z
    .string()
    .describe("A compact summary of the user's goals and what matters to them, for later steps"),
});
