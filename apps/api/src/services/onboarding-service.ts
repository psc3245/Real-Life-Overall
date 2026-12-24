import {
  CATEGORY_TEMPLATES,
  discoveryOutputSchema,
  MAX_DISCOVERY_TURNS,
  MIN_DISCOVERY_ANSWERS,
  followupOutputSchema,
  leafIds,
  MAX_FOLLOWUP_TURNS,
  unansweredRequired,
  validateAnswer,
  type Answers,
  type ChatMessageDto,
  type QuestionDto,
  type RatingNodeDto,
  attributeSuggestionOutputSchema,
  DEFAULT_IMPORTANCE,
  DRAFT_ROOT_KEY,
  draftToRatingNodes,
  IMPORTANCE_MAX,
  IMPORTANCE_MIN,
  localDateIn,
  MAX_NODE_NAME_LENGTH,
  isPreseason,
  seasonForDate,
  weightSuggestionOutputSchema,
  type AttributeSuggestionDto,
  type OnboardingStateDto,
  type SeasonMode,
  type TreeDraft,
  type WeightSuggestionDto,
  isPremiumRole,
  RATING_TYPICAL,
  goalTexts,
  heardToGoals,
  MAX_ASPIRATIONS,
  MAX_GOALS_PER_HORIZON,
  MAX_PRIORITIES,
  MAX_REPORT_FOCUSES,
  MAX_REPORT_LINE,
  starterTree,
  type GoalHorizon,
  type LifeGoal,
  type LifeGoals,
  type playerProfileBodySchema,
  buildCombineQuestionnaire,
  combineArchetype,
  combineDecay,
  computeNodeValues,
  scoreCombine,
  type OnboardingMethod,
  type SeasonDto,
} from "@rlo/shared";
import { PremiumRequiredError } from "../middleware/auth";
import type { z } from "zod";
import type { Database, Executor } from "../db/client";
import { badRequest, conflict, notFound } from "../errors";
import type { LlmClient } from "../llm/client";
import type { ModelMessage } from "ai";
import { renderAnswers } from "../llm/prompts/answers";
import {
  discoveryPrompt,
  followupPrompt,
  templatePrompt,
  initialRatingsPrompt,
  questionnairePrompt,
  suggestAttributesPrompt,
  suggestWeightsPrompt,
} from "../llm/prompts/onboarding";
import { refsFor, renderTree, toPromptNodes } from "../llm/prompts/tree";
import * as onboardingRepo from "../repos/onboarding-repo";
import type { OnboardingSessionRow } from "../repos/onboarding-repo";
import * as nodeRepo from "../repos/rating-node-repo";
import * as seasonRepo from "../repos/season-repo";
import * as userRepo from "../repos/user-repo";
import * as decayRuleRepo from "../repos/decay-rule-repo";
import * as eventRepo from "../repos/rating-event-repo";
import { awardBadges } from "./badge-service";
import { playerContext, renderLifeGoals, savePlayerProfile } from "./player-service";
import { ensureCurrentSeason, setSeasonMode } from "./season-service";
import { initialRatingsSchemaFor, normalizeInitialRatings } from "./initial-ratings";
import { templateSchema, templateToDraft } from "./template";
import { normalizeQuestions, questionnaireSchemaFor, targetQuestionCount } from "./questionnaire";

/**
 * The tree and weights stay editable until the questionnaire is generated (structure locks). The
 * goals chat can be skipped straight to a tree; the profile step (date of birth) can't.
 */
function isStructureEditable(session: OnboardingSessionRow): boolean {
  return (
    session.stage === "goals" ||
    session.stage === "discovery" ||
    session.stage === "tree" ||
    session.stage === "weights" ||
    (session.stage === "questionnaire" && session.questionnaire === null)
  );
}

async function loadSession(db: Database, userId: string) {
  const user = await userRepo.findById(db, userId);
  if (!user) throw notFound("User not found");
  // Roll an ended season first, so a returning player isn't sent into a fresh onboarding.
  await ensureCurrentSeason(db, userId);
  const today = localDateIn(user.timezone);
  const period = seasonForDate(today);
  // An onboarding left unfinished when the month turned carries on in the new season.
  await seasonRepo.moveSetupTo(db, userId, period);
  let season = await seasonRepo.findOrCreate(db, userId, period);
  // Free accounts play Growth seasons (DESIGN.md §8.9), including a setup started before.
  if (!isPremiumRole(user.role) && season.status === "setup" && season.mode === "rating") {
    await setSeasonMode(db, season.id, "growth");
    season = { ...season, mode: "growth" };
  }
  // Whoever gets rated this late plays the rest of the season as a preseason (DESIGN.md §7.1).
  // It's saved once they're rated; until then it follows the calendar.
  if (season.status === "setup") season = { ...season, preseason: isPreseason(today, season) };
  // Players who already gave a date of birth start at their goals.
  const session = await onboardingRepo.findOrCreate(
    db,
    userId,
    season.id,
    user.ageStatus === "unknown" ? "profile" : "goals",
  );
  return { season, session, premium: isPremiumRole(user.role) };
}

export async function getState(db: Database, userId: string): Promise<OnboardingStateDto> {
  const { season, session } = await loadSession(db, userId);
  return {
    stage: session.stage,
    method: session.method,
    season,
    profile: await userRepo.findPlayerProfile(db, userId),
    goals: goalsOf(session),
    priorities: session.priorities,
    weightRationale: session.weightRationale,
    nodes: await nodeRepo.findActiveBySeason(db, season.id),
    questionnaire: questionsOf(session),
    answers: answersOf(session),
    chat: chatOf(session),
    discovery: discoveryOf(session),
    templateRationale: session.templateRationale,
  };
}

const discoveryOf = (s: OnboardingSessionRow) =>
  (s.discovery ?? { messages: [], done: false }) as OnboardingStateDto["discovery"];

const goalsOf = (s: OnboardingSessionRow) => s.goals as LifeGoals | null;
// jsonb columns are written only by this service, so their shapes are trusted on read.
const questionsOf = (s: OnboardingSessionRow) => s.questionnaire as QuestionDto[] | null;
const answersOf = (s: OnboardingSessionRow) => (s.answers ?? {}) as Answers;
const chatOf = (s: OnboardingSessionRow) => (s.chat ?? []) as ChatMessageDto[];

/** Picks the first season's mode (DESIGN.md §4.6); open until onboarding is complete. */
export async function setMode(
  db: Database,
  userId: string,
  mode: SeasonMode,
): Promise<OnboardingStateDto> {
  const { season, session } = await loadSession(db, userId);
  if (session.stage === "complete") throw conflict("The mode is locked for this season");
  await setSeasonMode(db, season.id, mode);
  return getState(db, userId);
}

/** Step 1: date of birth (required) and optional background (DESIGN.md §5.10). */
export async function saveProfile(
  db: Database,
  userId: string,
  body: z.output<typeof playerProfileBodySchema>,
): Promise<OnboardingStateDto> {
  const { session } = await loadSession(db, userId);
  const profile = await savePlayerProfile(db, userId, body);
  if (!profile.birthDate) throw badRequest("Enter your date of birth");
  if (session.stage === "profile") await onboardingRepo.update(db, session.id, { stage: "goals" });
  return getState(db, userId);
}

/**
 * Life areas and goals from the form, long and short term. They go in the Scouting Report too.
 * The player either returns to the scout's chat, which picks up from them, or builds the tree
 * by hand from the areas.
 */
export async function saveGoals(
  db: Database,
  userId: string,
  goals: LifeGoals,
  build: boolean,
): Promise<OnboardingStateDto> {
  const { season, session } = await loadSession(db, userId);
  if (session.stage !== "goals" && session.stage !== "discovery") {
    throw conflict("Your goals are set. Change them in your Scouting Report.");
  }
  await reportGoals(db, userId, goalsOf(session), goals);
  await onboardingRepo.update(db, session.id, { goals, stage: "discovery" });
  if (build) await startTree(db, userId, season.id, session.id, goals);
  return getState(db, userId);
}

/** Moves to the build step, with a starter tree when the player picked areas. */
async function startTree(
  db: Database,
  userId: string,
  seasonId: string,
  sessionId: string,
  goals: LifeGoals | null,
) {
  if (goals?.areas.length) {
    await writeTree(db, userId, seasonId, sessionId, starterTree(goals), { stage: "tree" });
  } else await onboardingRepo.update(db, sessionId, { stage: "tree" });
}

/** Puts goals in the Scouting Report in place of the ones onboarding put there before. */
async function reportGoals(
  db: Database,
  userId: string,
  before: LifeGoals | null,
  after: LifeGoals,
) {
  if (!before?.goals.length && !after.goals.length) return;
  const report = await userRepo.findScoutingReport(db, userId);
  const merge = (lines: string[], horizon: GoalHorizon, max: number) => {
    const old = new Set(goalTexts(before, horizon));
    const kept = lines.filter((l) => !old.has(l));
    return [...new Set([...goalTexts(after, horizon), ...kept])].slice(0, max);
  };
  await userRepo.setScoutingReport(db, userId, {
    ...report,
    aspirations: merge(report.aspirations, "long", MAX_ASPIRATIONS),
    focuses: merge(report.focuses, "short", MAX_REPORT_FOCUSES),
    updatedAt: new Date().toISOString(),
    updatedBy: "user",
  });
}

/** With goals to go with them, fills an empty priorities list from the finished tree. */
async function reportPriorities(
  db: Executor,
  userId: string,
  seasonId: string,
  goals: LifeGoals | null,
) {
  if (!goals?.areas.length && !goals?.goals.length) return;
  const report = await userRepo.findScoutingReport(db, userId);
  if (report.priorities.length) return;
  const categories = (await nodeRepo.findActiveWithLineage(db, seasonId)).filter(
    (n) => n.depth === 1,
  );
  await userRepo.setScoutingReport(db, userId, {
    ...report,
    priorities: categories
      .sort((a, b) => b.weight - a.weight)
      .slice(0, MAX_PRIORITIES)
      .map((n) => ({
        area: n.name,
        importance: Math.min(5, Math.max(1, Math.ceil(n.weight / 2))),
        lineageId: n.lineageId,
        note: "",
      })),
    updatedAt: new Date().toISOString(),
    updatedBy: report.updatedBy ?? "scout",
  });
}

/** Replaces the season's whole tree. Safe because nothing is rated during onboarding. */
export async function saveTree(
  db: Database,
  userId: string,
  draft: TreeDraft,
): Promise<OnboardingStateDto> {
  const { season, session } = await loadSession(db, userId);
  if (!isStructureEditable(session)) throw conflict("The rating tree is locked for this season");
  await writeTree(db, userId, season.id, session.id, draft.nodes, {
    stage: "weights",
    weightRationale: null,
  });
  return getState(db, userId);
}

/** Replaces the season's tree (with a fresh Overall root) and updates the session, atomically. */
async function writeTree(
  db: Database,
  userId: string,
  seasonId: string,
  sessionId: string,
  nodes: TreeDraft["nodes"],
  sessionChanges: Parameters<typeof onboardingRepo.update>[2],
) {
  const ids = new Map<string, string>([[DRAFT_ROOT_KEY, crypto.randomUUID()]]);
  for (const node of nodes) ids.set(node.key, crypto.randomUUID());
  const depths = new Map(draftToRatingNodes(nodes).map((n) => [n.id, n.depth]));

  const rows = [
    {
      id: ids.get(DRAFT_ROOT_KEY)!,
      seasonId: seasonId,
      userId,
      parentId: null,
      name: "Overall",
      depth: 0,
    },
    ...nodes.map((n, i) => ({
      id: ids.get(n.key)!,
      seasonId: seasonId,
      userId,
      parentId: ids.get(n.parentKey ?? DRAFT_ROOT_KEY)!,
      name: n.name,
      description: n.description,
      depth: depths.get(n.key)!,
      weight: n.weight,
      sortOrder: i,
      templateKey: n.templateKey,
    })),
  ].sort((a, b) => a.depth - b.depth);

  await db.transaction(async (tx) => {
    await nodeRepo.deleteBySeason(tx, seasonId);
    await nodeRepo.insertMany(tx, rows);
    await onboardingRepo.update(tx, sessionId, sessionChanges);
  });
}

export async function suggestAttributes(
  llm: LlmClient,
  userId: string,
  input: { name: string; description: string; existing: string[] },
): Promise<AttributeSuggestionDto[]> {
  const output = await llm.generateStructured({
    purpose: "onboarding.suggestAttributes",
    userId,
    schema: attributeSuggestionOutputSchema,
    system: suggestAttributesPrompt.system,
    prompt: suggestAttributesPrompt.user(input),
    promptVersion: suggestAttributesPrompt.version,
  });
  const existing = new Set(input.existing.map((n) => n.toLowerCase()));
  return output.attributes
    .map((a) => ({
      name: a.name.trim().slice(0, MAX_NODE_NAME_LENGTH),
      description: a.description.trim(),
    }))
    .filter((a) => a.name && !existing.has(a.name.toLowerCase()))
    .slice(0, 5);
}

export async function suggestWeights(
  db: Database,
  llm: LlmClient,
  userId: string,
  priorities: string,
): Promise<WeightSuggestionDto> {
  const { season, session } = await loadSession(db, userId);
  if (!isStructureEditable(session)) throw conflict("Weights are locked for this season");
  const nodes = (await nodeRepo.findActiveBySeason(db, season.id)).filter((n) => n.parentId);
  if (!nodes.length) throw badRequest("Save a rating tree first");

  const { refById, idByRef } = refsFor(nodes);
  const player = await playerContext(db, userId);
  const output = await llm.generateStructured({
    purpose: "onboarding.weights",
    userId,
    schema: weightSuggestionOutputSchema,
    system: suggestWeightsPrompt.system,
    prompt: suggestWeightsPrompt.user({
      priorities,
      player,
      goals: renderLifeGoals(goalsOf(session)),
      nodes: toPromptNodes(nodes, refById),
    }),
    promptVersion: suggestWeightsPrompt.version,
  });

  const proposed = new Map<string, number>();
  for (const w of output.weights) {
    const id = idByRef.get(w.ref.trim());
    if (!id || !Number.isFinite(w.importance)) continue;
    proposed.set(id, Math.min(IMPORTANCE_MAX, Math.max(IMPORTANCE_MIN, Math.round(w.importance))));
  }
  const rationale = output.rationale.trim();
  await onboardingRepo.update(db, session.id, {
    priorities: priorities || null,
    weightRationale: rationale,
  });
  return {
    weights: nodes.map((n) => ({ nodeId: n.id, weight: proposed.get(n.id) ?? DEFAULT_IMPORTANCE })),
    rationale,
  };
}

export async function saveWeights(
  db: Database,
  userId: string,
  weights: { nodeId: string; weight: number }[],
): Promise<OnboardingStateDto> {
  const { season, session } = await loadSession(db, userId);
  if (!isStructureEditable(session)) throw conflict("Weights are locked for this season");

  await db.transaction(async (tx) => {
    for (const { nodeId, weight } of weights) {
      const updated = await nodeRepo.updateWeight(tx, season.id, nodeId, weight);
      if (!updated) throw badRequest(`Unknown node ${nodeId}`);
    }
    await onboardingRepo.update(tx, session.id, { stage: "questionnaire" });
  });
  return getState(db, userId);
}

/**
 * Writes the questionnaire, which locks the tree and weights. The scout (Premium) has the model
 * write questions for this tree; the Combine uses the standard bank (DESIGN.md §5.1). Free
 * accounts default to the Combine.
 */
export async function generateQuestionnaire(
  db: Database,
  llm: LlmClient,
  userId: string,
  requested?: OnboardingMethod,
): Promise<OnboardingStateDto> {
  const { season, session, premium } = await loadSession(db, userId);
  if (session.questionnaire !== null) return getState(db, userId); // idempotent
  if (session.stage !== "questionnaire") throw conflict("Set your weights first");
  const method = requested ?? (premium ? "scout" : "combine");
  if (method === "scout" && !premium) {
    throw new PremiumRequiredError("The AI scout is a Premium feature. Try the Combine.");
  }

  const nodes = await nodeRepo.findActiveBySeason(db, season.id);
  const leaves = leafIds(nodes);
  if (method === "combine") {
    const byId = new Map(nodes.map((n) => [n.id, n]));
    const questions = buildCombineQuestionnaire(leaves.map((id) => byId.get(id)!));
    await onboardingRepo.setQuestionnaireIfAbsent(db, session.id, questions, "combine");
    return getState(db, userId);
  }

  const { refById, idByRef } = refsFor(nodes);
  const output = await llm.generateStructured({
    purpose: "onboarding.questionnaire",
    userId,
    schema: questionnaireSchemaFor(leaves.map((id) => refById.get(id)!)),
    system: questionnairePrompt.system,
    prompt: questionnairePrompt.user({
      player: await playerContext(db, userId),
      goals: renderLifeGoals(goalsOf(session)),
      priorities: session.priorities,
      nodes: toPromptNodes(nodes, refById),
      targetCount: targetQuestionCount(leaves.length),
    }),
    promptVersion: questionnairePrompt.version,
    maxOutputTokens: 16_000,
  });

  const questions = normalizeQuestions(output.questions, idByRef, new Set(leaves));
  // If a concurrent request already stored one, theirs wins and this result is discarded.
  await onboardingRepo.setQuestionnaireIfAbsent(db, session.id, questions);
  return getState(db, userId);
}

export async function saveAnswers(
  db: Database,
  userId: string,
  changes: Record<string, string | string[] | number | null>,
): Promise<OnboardingStateDto> {
  const { session } = await loadSession(db, userId);
  const questions = questionsOf(session);
  if (session.stage !== "questionnaire" || !questions) {
    throw conflict("The questionnaire is not open");
  }
  const byId = new Map(questions.map((q) => [q.id, q]));
  const answers = { ...answersOf(session) };
  for (const [questionId, value] of Object.entries(changes)) {
    const question = byId.get(questionId);
    if (!question) throw badRequest(`Unknown question ${questionId}`);
    if (value === null) {
      delete answers[questionId];
      continue;
    }
    const problem = validateAnswer(question, value);
    if (problem) throw badRequest(`${questionId}: ${problem}`);
    answers[questionId] = typeof value === "string" ? value.trim() : value;
  }
  await onboardingRepo.update(db, session.id, { answers });
  return getState(db, userId);
}

export async function submitQuestionnaire(
  db: Database,
  userId: string,
): Promise<OnboardingStateDto> {
  const { session } = await loadSession(db, userId);
  const questions = questionsOf(session);
  if (session.stage !== "questionnaire" || !questions) {
    throw conflict("The questionnaire is not open");
  }
  const missing = unansweredRequired(questions, answersOf(session));
  if (missing.length) throw badRequest(`${missing.length} question(s) still need an answer`);
  // The Combine has no follow-up chat: its answers score directly.
  await onboardingRepo.update(
    db,
    session.id,
    session.method === "combine" ? { stage: "rating" } : { stage: "followup", chat: [] },
  );
  return getState(db, userId);
}

/**
 * Advances the follow-up chat. With an empty chat this opens the conversation (no message);
 * afterwards each call carries the user's reply. Nothing is saved if the LLM call fails.
 */
export async function continueFollowup(
  db: Database,
  llm: LlmClient,
  userId: string,
  message: string | undefined,
): Promise<OnboardingStateDto> {
  const { season, session } = await loadSession(db, userId);
  if (session.stage !== "followup") throw conflict("The follow-up chat is not open");
  const chat = chatOf(session);
  if (chat.length === 0 && message) throw badRequest("The conversation has not started yet");
  if (chat.length > 0 && !message) throw badRequest("A message is required");

  const nodes = await nodeRepo.findActiveBySeason(db, season.id);
  const { refById } = refsFor(nodes);
  const context = scoutingContext(session, nodes, refById, await playerContext(db, userId));

  const updated: ChatMessageDto[] = message ? [...chat, { role: "user", content: message }] : chat;
  const messages: ModelMessage[] = [
    { role: "user", content: context },
    ...updated.map((m): ModelMessage => ({ role: m.role, content: m.content })),
  ];
  const output = await llm.generateStructured({
    purpose: "onboarding.followup",
    userId,
    schema: followupOutputSchema,
    system: followupPrompt.system,
    prompt: messages,
    promptVersion: followupPrompt.version,
  });

  const final = [...updated, { role: "assistant" as const, content: output.reply.trim() }];
  const assistantTurns = final.filter((m) => m.role === "assistant").length;
  const done = output.done || assistantTurns >= MAX_FOLLOWUP_TURNS;
  await onboardingRepo.update(db, session.id, {
    chat: final,
    ...(done ? { stage: "rating" as const } : {}),
  });
  return getState(db, userId);
}

/** Everything the scout knows: the player, their goals and priorities, the tree, and the questionnaire answers. */
function scoutingContext(
  session: OnboardingSessionRow,
  nodes: RatingNodeDto[],
  refById: Map<string, string>,
  player: string,
): string {
  return [
    player,
    renderLifeGoals(goalsOf(session)),
    `What matters to the user: ${session.priorities || "(not stated)"}`,
    "Rating tree (Overall is the implicit root):",
    renderTree(toPromptNodes(nodes, refById), true),
    "Questionnaire answers:",
    renderAnswers(questionsOf(session) ?? [], answersOf(session), refById),
  ].join("\n\n");
}

export async function finishFollowup(db: Database, userId: string): Promise<OnboardingStateDto> {
  const { session } = await loadSession(db, userId);
  if (session.stage !== "followup") throw conflict("The follow-up chat is not open");
  await onboardingRepo.update(db, session.id, { stage: "rating" });
  return getState(db, userId);
}

export interface OnboardingResult {
  summary: string;
  archetypeDescription: string;
}

/**
 * Sets starting ratings from the scouting report: one onboarding event per rated attribute
 * (the ledger starts at the rated value), LLM-authored decay rules, and the archetype.
 * Completing onboarding activates the season.
 */
export async function rateInitial(
  db: Database,
  llm: LlmClient,
  userId: string,
): Promise<OnboardingStateDto> {
  const { season, session } = await loadSession(db, userId);
  if (session.stage === "complete") return getState(db, userId);
  if (session.stage !== "rating") throw conflict("Finish scouting first");
  if (session.method === "combine") return rateFromCombine(db, userId, season, session);

  const nodes = await nodeRepo.findActiveBySeason(db, season.id);
  const leaves = leafIds(nodes);
  const { refById, idByRef } = refsFor(nodes);
  const transcript = chatOf(session)
    .map((m) => `${m.role === "user" ? "User" : "Scout"}: ${m.content}`)
    .join("\n");
  const output = await llm.generateStructured({
    purpose: "onboarding.initialRatings",
    userId,
    schema: initialRatingsSchemaFor(leaves.map((id) => refById.get(id)!)),
    system: initialRatingsPrompt.system,
    prompt: [
      scoutingContext(session, nodes, refById, await playerContext(db, userId)),
      `Follow-up conversation:\n${transcript || "(skipped)"}`,
    ].join("\n\n"),
    promptVersion: initialRatingsPrompt.version,
    maxOutputTokens: 16_000,
  });

  const ratings = normalizeInitialRatings(output, idByRef, new Set(leaves));
  const result: OnboardingResult = {
    summary: output.summary.trim(),
    archetypeDescription: output.archetype.description.trim(),
  };
  await db.transaction(async (tx) => {
    const won = await onboardingRepo.transitionStage(tx, session.id, "rating", "complete", {
      result,
    });
    if (!won) return; // A concurrent request already rated this season.
    await eventRepo.insertMany(
      tx,
      ratings.map((r) => ({
        nodeId: r.nodeId,
        seasonId: season.id,
        delta: r.value,
        source: "onboarding" as const,
        reason: r.rationale,
        evidence: { confidence: r.confidence },
      })),
    );
    await decayRuleRepo.insertMany(
      tx,
      ratings.map((r) => ({ nodeId: r.nodeId, ...r.decay, authoredBy: "llm" as const })),
    );
    await reportPriorities(tx, userId, season.id, goalsOf(session));
    await seasonRepo.update(tx, season.id, {
      status: "active",
      preseason: season.preseason,
      archetype: output.archetype.name.trim(),
      archetypeDescription: output.archetype.description.trim(),
    });
  });
  // Badges the starting ratings already qualify for belong to onboarding, not the first recap.
  await awardBadges(db, userId);
  return getState(db, userId);
}

/**
 * Starting ratings from the Combine (DESIGN.md §5.1), without the model: each leaf scores its
 * answers, decay comes from its category's defaults and the archetype from the category ratings.
 */
async function rateFromCombine(
  db: Database,
  userId: string,
  season: SeasonDto,
  session: OnboardingSessionRow,
): Promise<OnboardingStateDto> {
  const nodes = await nodeRepo.findActiveBySeason(db, season.id);
  const byId = new Map(nodes.map((n) => [n.id, n]));
  const leaves = leafIds(nodes).map((id) => byId.get(id)!);
  const ratings = scoreCombine(leaves, questionsOf(session) ?? [], answersOf(session));
  const values = computeNodeValues(nodes, new Map(ratings.map((r) => [r.nodeId, r.value])));
  const archetype = combineArchetype(
    nodes
      .filter((n) => n.depth === 1)
      .map((n) => ({
        name: n.name,
        templateKey: n.templateKey,
        value: values.get(n.id) ?? RATING_TYPICAL,
      })),
  );
  const result: OnboardingResult = {
    summary: "Rated by the Combine: standard questions with fixed scores.",
    archetypeDescription: archetype.description,
  };
  await db.transaction(async (tx) => {
    const won = await onboardingRepo.transitionStage(tx, session.id, "rating", "complete", {
      result,
    });
    if (!won) return; // A concurrent request already rated this season.
    await eventRepo.insertMany(
      tx,
      ratings.map((r) => ({
        nodeId: r.nodeId,
        seasonId: season.id,
        delta: r.value,
        source: "onboarding" as const,
        reason: r.rationale,
        evidence: { confidence: r.confidence, method: "combine" },
      })),
    );
    // Machine defaults, so weekly reviews may revise them like the scout's.
    await decayRuleRepo.insertMany(
      tx,
      ratings.map((r) => ({
        nodeId: r.nodeId,
        ...combineDecay(byId.get(r.nodeId)!.templateKey, r.value),
        notes: "Combine default for this category",
        authoredBy: "llm" as const,
      })),
    );
    await reportPriorities(tx, userId, season.id, goalsOf(session));
    await seasonRepo.update(tx, season.id, {
      status: "active",
      preseason: season.preseason,
      archetype: archetype.name,
      archetypeDescription: archetype.description,
    });
  });
  await awardBadges(db, userId);
  return getState(db, userId);
}

/**
 * Step 2: the goals conversation. With no messages yet this opens it (no message needed);
 * afterwards each call carries the user's reply and saves the areas and goals heard so far, which
 * the player can correct in the form. Nothing is saved if the model call fails.
 */
export async function continueDiscovery(
  db: Database,
  llm: LlmClient,
  userId: string,
  message: string | undefined,
): Promise<OnboardingStateDto> {
  const { session } = await loadSession(db, userId);
  if (session.stage !== "goals" && session.stage !== "discovery") {
    throw conflict("The goals conversation is over");
  }
  const { messages } = discoveryOf(session);
  const before = goalsOf(session);
  if (messages.length === 0 && message) throw badRequest("The conversation has not started yet");
  if (messages.length > 0 && !message) throw badRequest("A message is required");

  const updated: ChatMessageDto[] = message
    ? [...messages, { role: "user", content: message }]
    : messages;
  const output = await llm.generateStructured({
    purpose: "onboarding.discovery",
    userId,
    schema: discoveryOutputSchema,
    system: discoveryPrompt.system,
    prompt: [
      {
        role: "user",
        content: [
          await playerContext(db, userId),
          `Their list as it stands, before their latest message:\n${renderLifeGoals(before)}`,
          `Starter areas: ${CATEGORY_TEMPLATES.map((t) => t.name).join(", ")}`,
          discoveryPrompt.opener,
        ].join("\n\n"),
      },
      ...updated.map((m): ModelMessage => ({ role: m.role, content: m.content })),
    ],
    promptVersion: discoveryPrompt.version,
  });
  const final = [...updated, { role: "assistant" as const, content: output.reply.trim() }];
  const done =
    output.done || final.filter((m) => m.role === "assistant").length >= MAX_DISCOVERY_TURNS;
  // The opening question comes before they've said anything, so it can't change their goals.
  const goals = message ? heardToGoals(output) : before;
  if (goals && goals !== before) await reportGoals(db, userId, before, goals);
  await onboardingRepo.update(db, session.id, {
    stage: "discovery",
    goals,
    discovery: { messages: final, done },
  });
  return getState(db, userId);
}

/** Leave the chat and build the tree by hand, from the picked areas' starter templates. */
export async function skipDiscovery(db: Database, userId: string): Promise<OnboardingStateDto> {
  const { season, session } = await loadSession(db, userId);
  if (session.stage !== "discovery" && session.stage !== "goals") {
    throw conflict("The goals conversation is over");
  }
  await startTree(db, userId, season.id, session.id, goalsOf(session));
  return getState(db, userId);
}

/** The goals as the conversation left them; ones worded the same keep their area. */
function refineGoals(
  before: LifeGoals | null,
  output: Pick<z.infer<typeof templateSchema>, "longTermGoals" | "shortTermGoals">,
): LifeGoals {
  const areaOf = new Map(before?.goals.map((g) => [g.text, g.area]));
  const read = (texts: string[], horizon: GoalHorizon): LifeGoal[] => {
    const clean = [...new Set(texts.map((t) => t.trim().slice(0, MAX_REPORT_LINE)))]
      .filter(Boolean)
      .slice(0, MAX_GOALS_PER_HORIZON)
      .map((text) => ({ text, horizon, area: areaOf.get(text) ?? null }));
    return clean.length ? clean : (before?.goals.filter((g) => g.horizon === horizon) ?? []);
  };
  return {
    areas: before?.areas ?? [],
    goals: [...read(output.longTermGoals, "long"), ...read(output.shortTermGoals, "short")],
  };
}

/**
 * Drafts the rating tree (with weights) from the discovery conversation. The user edits it on
 * the build step; the summary of their priorities feeds every later onboarding prompt.
 */
export async function draftTemplate(
  db: Database,
  llm: LlmClient,
  userId: string,
): Promise<OnboardingStateDto> {
  const { season, session } = await loadSession(db, userId);
  if (session.stage !== "goals" && session.stage !== "discovery") {
    throw conflict("The template has already been drafted");
  }
  const { messages } = discoveryOf(session);
  const answers = messages.filter((m) => m.role === "user").length;
  if (answers < MIN_DISCOVERY_ANSWERS) {
    throw badRequest(`Answer at least ${MIN_DISCOVERY_ANSWERS} questions first`);
  }

  const output = await llm.generateStructured({
    purpose: "onboarding.template",
    userId,
    schema: templateSchema,
    system: templatePrompt.system,
    prompt: [
      await playerContext(db, userId),
      renderLifeGoals(goalsOf(session)),
      "Starter categories (key: name — attributes):",
      CATEGORY_TEMPLATES.map(
        (t) => `- ${t.key}: ${t.name} — ${t.attributes.map((a) => a.name).join(", ")}`,
      ).join("\n"),
      "Discovery conversation:",
      messages.map((m) => `${m.role === "user" ? "User" : "Scout"}: ${m.content}`).join("\n"),
    ].join("\n\n"),
    promptVersion: templatePrompt.version,
    maxOutputTokens: 8_000,
  });
  // The last answers may have changed the goals; without any, the ones on the list stand.
  const before = goalsOf(session);
  const goals = refineGoals(before, output);
  await reportGoals(db, userId, before, goals);
  await writeTree(db, userId, season.id, session.id, templateToDraft(output), {
    stage: "tree",
    goals,
    priorities: output.priorities.trim() || null,
    templateRationale: output.rationale.trim() || null,
    weightRationale: null,
  });
  return getState(db, userId);
}
