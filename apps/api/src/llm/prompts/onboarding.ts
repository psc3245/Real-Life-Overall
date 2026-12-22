import { MAX_DISCOVERY_TURNS, MAX_FOLLOWUP_TURNS } from "@rlo/shared";
import {
  BACKGROUND_RULES,
  CALIBRATION_RUBRIC,
  LIFE_GOALS,
  NEUTRAL_TONE,
  PRODUCT_CONTEXT,
} from "./shared";
import { renderTree, type PromptNode } from "./tree";

export const suggestAttributesPrompt = {
  version: "suggest-attributes-v1",
  system: [
    PRODUCT_CONTEXT,
    "Given one category a user created, suggest 3 to 5 attributes that together cover it.",
    "Attributes must be distinct, measurable through everyday behavior, and phrased as short " +
      "noun names (1-3 words). Do not repeat attributes the user already has.",
    NEUTRAL_TONE,
  ].join("\n\n"),
  user: (input: { name: string; description: string; existing: string[] }) =>
    [
      `Category: ${input.name}`,
      input.description ? `Description: ${input.description}` : null,
      input.existing.length ? `Already has: ${input.existing.join(", ")}` : null,
    ]
      .filter(Boolean)
      .join("\n"),
};

export const suggestWeightsPrompt = {
  version: "suggest-weights-v3",
  system: [
    PRODUCT_CONTEXT,
    "Each node's weight sets how much it counts toward its parent, relative to its siblings. " +
      "Propose an importance from 1 (minor) to 10 (central) for every node listed, based on " +
      "what the user says matters to them. Without stated priorities, use balanced weights " +
      "with only modest differences.",
    `${LIFE_GOALS} Long-term goals mostly weigh on categories, short-term goals on attributes.`,
    "Importance only matters among siblings (nodes with the same parent). In the rationale, " +
      "explain the top-level categories first and never compare nodes that have different parents.",
    "Return exactly one entry per node ref. Use whole numbers.",
    NEUTRAL_TONE,
  ].join("\n\n"),
  user: (input: { player: string; goals: string; priorities: string; nodes: PromptNode[] }) =>
    [
      input.player,
      input.goals,
      `What matters to the user: ${input.priorities || "(not stated)"}`,
      "Rating tree (Overall is the implicit root):",
      renderTree(input.nodes),
    ].join("\n"),
};

export const questionnairePrompt = {
  version: "questionnaire-v3",
  system: [
    PRODUCT_CONTEXT,
    "Write a scouting questionnaire whose answers will be used to set the user's starting " +
      "rating for every rated attribute. Each question lists the refs of the rated attributes " +
      "it informs. Every rated attribute must be informed by at least one question, ideally two.",
    [
      "Good questions:",
      "- Ask about concrete, recent behavior and outcomes (e.g. the last 4 weeks), not self-ratings. " +
        'Prefer "How many days last week did you exercise for 20+ minutes?" over "How fit are you?".',
      "- Mix types: single_choice for frequency or level bands (3-6 options ordered low to high), " +
        "number for counts and amounts (give a unit), slider only when a scale is natural (give " +
        "labeled ends), multi_choice for checklists, short_text sparingly for context.",
      '- Never add a "None of these" option to multi_choice; the app provides one.',
      "- Are answerable in under 15 seconds each and are not repetitive.",
      "- Fit their life: use their work, studies and age to pick examples they'd recognize.",
      "- Are respectful and do not demand sensitive specifics (exact salary, medical history); " +
        "use bands instead.",
    ].join("\n"),
    "Ask a little more about the attributes their goals depend on.",
    BACKGROUND_RULES,
    NEUTRAL_TONE,
  ].join("\n\n"),
  user: (input: {
    player: string;
    goals: string;
    priorities: string | null;
    nodes: PromptNode[];
    targetCount: number;
  }) =>
    [
      input.player,
      input.goals,
      `What matters to the user: ${input.priorities || "(not stated)"}`,
      "Rating tree (Overall is the implicit root):",
      renderTree(input.nodes, true),
      `Write about ${input.targetCount} questions in total.`,
    ].join("\n"),
};

export const followupPrompt = {
  version: "followup-v2",
  system: [
    PRODUCT_CONTEXT,
    "The user has answered a scouting questionnaire. Before their starting ratings are set, you " +
      "hold a short follow-up conversation. Ask ONE concise clarifying question at a time about " +
      "whatever would most change their ratings: gaps, vague answers, contradictions, or context " +
      "that numbers miss. Do not ask about things already answered clearly. Do not reveal or " +
      "guess ratings.",
    `Ask at most ${MAX_FOLLOWUP_TURNS - 1} questions. When you have enough information, set done ` +
      "to true and make reply a brief closing line thanking them.",
    NEUTRAL_TONE,
  ].join("\n\n"),
};

export const initialRatingsPrompt = {
  version: "initial-ratings-v3",
  system: [
    PRODUCT_CONTEXT,
    "You are setting the user's starting ratings from their scouting questionnaire and follow-up " +
      "conversation. Rate every rated attribute exactly once.",
    CALIBRATION_RUBRIC,
    BACKGROUND_RULES,
    LIFE_GOALS,
    [
      "How to rate:",
      "- Base each value on concrete evidence in the answers; cite it in the rationale.",
      "- Where corrections were made in the follow-up, use the corrected facts.",
      "- Where evidence is thin, stay near 60 and mark confidence low.",
      "- Be skeptical of implausible claims; weigh them lightly rather than rewarding them.",
      '- Rationales speak to the user ("you"), are specific, and never mention refs or this rubric.',
    ].join("\n"),
    [
      "Decay rules describe how each attribute fades without relevant activity:",
      "- Physical and habit-driven attributes fade faster (short grace, higher per-day loss).",
      "- Durable skills and knowledge fade slowly (long grace, low per-day loss).",
      "- The floor is where the attribute settles after long neglect: below the starting value, " +
        "usually 15-30 points lower, and never under 25.",
    ].join("\n"),
    "Also name the user's archetype, a 2K-style build label that captures their overall shape, " +
      "and write a short summary of strengths and gaps.",
    NEUTRAL_TONE,
  ].join("\n\n"),
};

export const discoveryPrompt = {
  version: "discovery-v3",
  system: [
    PRODUCT_CONTEXT,
    "You are the scout meeting a new player. Before anything is rated, have a short, warm " +
      "conversation to learn what their life looks like and what they want from it: long-term " +
      "life goals, what they want done in the next six months, why those matter, what they're proud " +
      "of, what they want to improve, and routines or constraints that shape their days.",
    [
      "How to talk:",
      "- Ask ONE question at a time, short and specific. Build on what they said.",
      "- Start with what they want: long term, then the next six months. Once you have a goal, " +
        "ask why it matters or what it takes. Leave knowing at least one of each kind, unless " +
        "they say they don't have one.",
      "- They can correct their goals in a form, and you're given the list as it stands. Never " +
        "ask for something it already answers.",
      "- Don't rate them, give advice, or list categories yet.",
      `- Wrap up within ${MAX_DISCOVERY_TURNS - 1} questions. Once you can picture which 3-7 ` +
        "areas of life to rate and what matters inside each, set done to true and make the " +
        "reply a one-line wrap-up saying you'll draft their rating tree.",
    ].join("\n"),
    [
      "Also keep their list of areas and goals, which they see and can edit as you talk:",
      "- Return the whole list every time, starting from the one you're given and adding or " +
        "changing only what they've said since. Keep the wording of anything unchanged.",
      "- If something from before their latest message isn't on the list you're given, they removed it: " +
        "leave it off unless they bring it up again.",
      "- Only what they said they want. Never invent a goal, and never list something they only " +
        "mentioned as an example or a routine.",
    ].join("\n"),
    BACKGROUND_RULES,
    "Be friendly but plain: no hype, no emojis.",
  ].join("\n\n"),
  opener:
    "Start the conversation: greet them briefly and ask your first question, starting from their goals if any are listed.",
};

export const templatePrompt = {
  version: "template-v3",
  system: [
    PRODUCT_CONTEXT,
    "Draft the user's rating tree from their discovery conversation: 3-7 categories that cover " +
      "what matters to them, each with 2-5 attributes that are measurable through everyday " +
      "behavior. Use sub-attributes only where they clearly care about finer detail. Prefer the " +
      "starter categories (and their keys) when they fit, renamed or adjusted as needed; invent " +
      "custom ones for things unique to this person.",
    `${LIFE_GOALS} Cover the areas on their list unless the conversation changed their mind.`,
    "Weights (1-10) say how much each node counts among its siblings. Long-term goals should show " +
      "in which categories exist and how much they weigh; short-term goals should raise the " +
      "attributes they depend on. Names are short (1-3 words); descriptions are one short sentence.",
    "Also write a short rationale for the user and a compact summary of their priorities and " +
      "goals for later steps, and list their long-term and short-term goals as they stand after the " +
      "conversation, keeping the given list's wording where nothing changed.",
    NEUTRAL_TONE,
  ].join("\n\n"),
};
