import { MAX_DISCOVERY_TURNS, type OnboardingStateDto, type ScoutingReportDto } from "@rlo/shared";
import { describe, expect, it } from "vitest";
import { users } from "../src/db/schema";
import { templateToDraft } from "../src/services/template";
import { json } from "./flows";
import { createTestApp, jsonResult } from "./helpers";

const state = async (res: Response) => (await res.json()) as OnboardingStateDto;
const heard = (text: string, area: string | null = null) => ({ text, area });
const ask = (reply: string, done = false, list = {}) =>
  jsonResult({ reply, done, areas: [], longTermGoals: [], shortTermGoals: [], ...list });
const leaf = (name: string, weight = 5) => ({
  name,
  description: `${name}.`,
  weight,
  subAttributes: [],
});

const template = jsonResult({
  categories: [
    {
      name: "Fitness",
      description: "Training for a half marathon.",
      weight: 8,
      templateKey: "fitness",
      attributes: [
        leaf("Endurance", 9),
        { ...leaf("Strength", 4), subAttributes: [leaf("Upper Body"), leaf("Lower Body")] },
      ],
    },
    {
      name: "Craft",
      description: "Getting better at software engineering.",
      weight: 9,
      templateKey: "not-a-template",
      attributes: [leaf("Skills", 7), leaf("Shipping", 6)],
    },
  ],
  rationale: "Fitness and craft came up most, so they lead.",
  longTermGoals: ["Become a principal engineer"],
  shortTermGoals: ["Half marathon in spring"],
  priorities: "Half marathon in spring; promotion to senior engineer.",
});

describe("templateToDraft", () => {
  it("nests, clamps weights, dedupes and drops unknown template keys", () => {
    const draft = templateToDraft({
      categories: [
        {
          name: "  Fitness ",
          description: "d",
          weight: 42,
          templateKey: "fitness",
          attributes: [
            leaf("Cardio", 0),
            leaf("cardio"),
            { ...leaf("Strength"), subAttributes: [leaf("Legs")] },
          ],
        },
        {
          name: "Mind",
          description: "d",
          weight: 5,
          templateKey: "bogus",
          attributes: [leaf("Focus")],
        },
        { name: "fitness", description: "dup", weight: 5, templateKey: null, attributes: [] },
      ],
      longTermGoals: [],
      shortTermGoals: [],
      rationale: "r",
      priorities: "p",
    });
    expect(draft.map((n) => [n.name, n.parentKey === null, n.weight, n.templateKey])).toEqual([
      ["Fitness", true, 10, "fitness"],
      ["Cardio", false, 1, null],
      ["Strength", false, 5, null],
      ["Legs", false, 5, null],
      ["Mind", true, 5, null],
      ["Focus", false, 5, null],
    ]);
  });
});

const noGoals = { method: "PUT", ...json({ areas: [], goals: [] }) };

describe("discovery onboarding", () => {
  it("chats, then drafts an editable tree with weights from the conversation", async () => {
    const { request, model } = await createTestApp({
      doGenerate: [
        ask("Hi! What do you want the next few months to look like?"),
        ask("What does a good week look like for your training?"),
        ask("Thanks, I'll draft your rating tree.", true),
        template,
      ],
    });
    await request("/onboarding/goals", noGoals);
    const opened = await state(await request("/onboarding/discovery", { method: "POST" }));
    expect(opened.discovery.messages).toEqual([
      { role: "assistant", content: "Hi! What do you want the next few months to look like?" },
    ]);
    expect((await request("/onboarding/template", { method: "POST" })).status).toBe(400); // too early

    await request("/onboarding/discovery", {
      method: "POST",
      ...json({ message: "Run a half marathon and get promoted." }),
    });
    const done = await state(
      await request("/onboarding/discovery", {
        method: "POST",
        ...json({ message: "Three runs and two lifts." }),
      }),
    );
    expect(done.discovery.done).toBe(true);
    expect(done.stage).toBe("discovery");

    const drafted = await state(await request("/onboarding/template", { method: "POST" }));
    expect(drafted.stage).toBe("tree");
    expect(drafted.priorities).toBe("Half marathon in spring; promotion to senior engineer.");
    expect(drafted.templateRationale).toBe("Fitness and craft came up most, so they lead.");
    const byName = new Map(drafted.nodes.map((n) => [n.name, n]));
    expect(byName.get("Craft")).toMatchObject({ depth: 1, weight: 9, templateKey: null });
    expect(byName.get("Endurance")).toMatchObject({ depth: 2, weight: 9 });
    expect(byName.get("Upper Body")).toMatchObject({
      depth: 3,
      parentId: byName.get("Strength")!.id,
    });

    const prompt = JSON.stringify(model.doGenerateCalls.at(-1)!.prompt);
    expect(prompt).toContain("User: Run a half marathon and get promoted.");
    expect(prompt).toContain("- fitness: Fitness — Cardio, Strength, Mobility, Athleticism");

    // Drafting is one-shot; the user edits the tree from here.
    expect((await request("/onboarding/template", { method: "POST" })).status).toBe(409);
    const edited = await request("/onboarding/tree", {
      method: "PUT",
      ...json({ nodes: [{ key: "a", parentKey: null, name: "Fitness" }] }),
    });
    expect((await state(edited)).stage).toBe("weights");
  });

  it("enforces turn order and wraps up at the turn limit", async () => {
    const asks = Array.from({ length: MAX_DISCOVERY_TURNS }, (_, i) => ask(`Q${i}?`));
    const { request } = await createTestApp({ doGenerate: asks });
    await request("/onboarding/goals", noGoals);
    expect(
      (await request("/onboarding/discovery", { method: "POST", ...json({ message: "hi" }) }))
        .status,
    ).toBe(400);
    let s = await state(await request("/onboarding/discovery", { method: "POST" }));
    expect((await request("/onboarding/discovery", { method: "POST" })).status).toBe(400);
    while (!s.discovery.done) {
      s = await state(
        await request("/onboarding/discovery", { method: "POST", ...json({ message: "ok" }) }),
      );
    }
    expect(s.discovery.messages.filter((m) => m.role === "assistant")).toHaveLength(
      MAX_DISCOVERY_TURNS,
    );
  });

  it("keeps a list of goals as they talk, which the player can correct", async () => {
    const { request, model } = await createTestApp({
      doGenerate: [
        // Nothing they haven't said yet counts.
        ask("What do you want long term?", false, { longTermGoals: [heard("Get rich")] }),
        ask("Why a marathon?", false, {
          areas: ["Fitness", "faith", "Faith"],
          longTermGoals: [heard(" Run a marathon ", "fitness"), heard("run a marathon")],
          shortTermGoals: [heard("Save $3,000", "Finance")],
        }),
        ask("Got it.", true, { areas: ["Fitness"], longTermGoals: [heard("Run a marathon")] }),
      ],
    });
    const talk = async (message?: string) =>
      state(
        await request("/onboarding/discovery", {
          method: "POST",
          ...(message ? json({ message }) : {}),
        }),
      );
    // The chat is the goals step: no form first.
    expect((await request("/onboarding/template", { method: "POST" })).status).toBe(400);
    const opened = await talk();
    expect(opened.stage).toBe("discovery");
    expect(opened.goals).toBeNull();

    const list = (await talk("A marathon, my faith, and some savings.")).goals!;
    expect(list).toEqual({
      areas: ["fitness", "faith", "finance"],
      goals: [
        { text: "Run a marathon", horizon: "long", area: "fitness" },
        { text: "Save $3,000", horizon: "short", area: "finance" },
      ],
    });
    const report = async () =>
      (await (await request("/scouting-report")).json()) as ScoutingReportDto;
    expect(await report()).toMatchObject({
      aspirations: ["Run a marathon"],
      focuses: ["Save $3,000"],
    });

    // They drop the savings goal in the form; the chat carries on from the corrected list.
    const fixed = await state(
      await request("/onboarding/goals", {
        method: "PUT",
        ...json({ areas: ["fitness"], goals: [list.goals[0]] }),
      }),
    );
    expect(fixed.stage).toBe("discovery");
    expect(fixed.discovery.messages).toHaveLength(3);
    expect((await report()).focuses).toEqual([]);
    expect((await talk("For my health.")).goals!.areas).toEqual(["fitness"]);
    const [first] = model.doGenerateCalls.at(-1)!.prompt.filter((m) => m.role === "user");
    expect(JSON.stringify(first)).toContain("- Run a marathon (Fitness)");
    expect(JSON.stringify(first)).not.toContain("Save $3,000");
  });

  it("is open to free accounts, up to their daily AI limit", async () => {
    const t = await createTestApp({
      doGenerate: [ask("Hi! What do you want?"), ask("Why?"), ask("Thanks.", true), template],
    });
    await t.request("/me");
    await t.db.update(users).set({ role: "user" });
    await t.request("/onboarding/discovery", { method: "POST" });
    for (const message of ["A half marathon", "For my health"]) {
      await t.request("/onboarding/discovery", { method: "POST", ...json({ message }) });
    }
    const drafted = await state(await t.request("/onboarding/template", { method: "POST" }));
    expect(drafted.stage).toBe("tree");
    expect(drafted.nodes.map((n) => n.name)).toContain("Craft");
    // The scout's later steps are still Premium.
    const suggest = await t.request("/onboarding/weights/suggest", {
      method: "POST",
      ...json({ priorities: "" }),
    });
    expect(suggest.status).toBe(403);
  });

  it("can be skipped to build the tree by hand", async () => {
    const { request } = await createTestApp();
    const skipped = await state(await request("/onboarding/discovery/skip", { method: "POST" }));
    expect(skipped.stage).toBe("tree");
    expect((await request("/onboarding/discovery", { method: "POST" })).status).toBe(409);
  });
});
