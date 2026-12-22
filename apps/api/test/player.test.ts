import {
  localDateIn,
  type FriendsDto,
  type LeaderboardDto,
  type MeDto,
  type OnboardingStateDto,
  type PlayerProfileDto,
  type ScoutingReportDto,
} from "@rlo/shared";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { playerCards, users } from "../src/db/schema";
import { createRatedApp, json } from "./flows";
import { createTestApp, jsonResult } from "./helpers";

const body = async <T>(res: Response) => (await res.json()) as T;
/** Born on January 1st, so exactly this old all year. */
const aged = (years: number) => `${Number(localDateIn("UTC").slice(0, 4)) - years}-01-01`;
const patch = (value: unknown) => ({ method: "PATCH", ...json(value) });
const put = (value: unknown) => ({ method: "PUT", ...json(value) });

type App = Awaited<ReturnType<typeof createTestApp>>;
const setUser = (t: App, values: Partial<typeof users.$inferInsert>, username = "tester") =>
  t.db.update(users).set(values).where(eq(users.username, username));

describe("player profile", () => {
  it("saves the fields given and keeps the rest", async () => {
    const t = await createTestApp();
    await t.request("/me/profile", patch({ occupation: " Nurse ", country: "US" }));
    const saved = await body<PlayerProfileDto>(
      await t.request("/me/profile", patch({ workStatus: "employed", region: "Ohio" })),
    );
    expect(saved).toEqual({
      birthDate: "1995-01-01",
      workStatus: "employed",
      occupation: "Nurse",
      education: null,
      country: "US",
      region: "Ohio",
    });
    const cleared = await t.request("/me/profile", patch({ country: null, occupation: "" }));
    expect(await body<PlayerProfileDto>(cleared)).toMatchObject({
      country: null,
      occupation: null,
    });
    expect((await t.request("/me/profile", patch({ country: "ZZ" }))).status).toBe(400);
  });

  it("keeps the birth date out of the account and refuses under-13s", async () => {
    const t = await createTestApp();
    const me = await body<MeDto>(await t.request("/me"));
    expect(me.ageStatus).toBe("adult");
    expect(JSON.stringify(me)).not.toContain("1995");

    await setUser(t, { birthDate: null });
    const young = await t.request("/me/profile", patch({ birthDate: aged(12) }));
    expect(young.status).toBe(400);
    expect((await body<PlayerProfileDto>(await t.request("/me/profile"))).birthDate).toBeNull();
  });
});

describe("sharing by age", () => {
  it("waits for a birth date, then honors the stored choice", async () => {
    const t = await createRatedApp();
    await t.request("/me", patch({ profileVisibility: "public", leaderboardOptIn: true }));
    await t.request("/ratings"); // writes the card
    await t.db.update(playerCards).set({ recappedDays: 10 });
    await t.request("/me", { user: "sam" });
    const visible = async () => (await t.request("/profiles/tester", { user: "sam" })).status;
    const onBoard = async () =>
      (
        await body<LeaderboardDto>(await t.request("/leaderboards?scope=global", { user: "sam" }))
      ).entries.some((e) => e.username === "tester");
    expect([await visible(), await onBoard()]).toEqual([200, true]);

    await setUser(t, { birthDate: null });
    expect([await visible(), await onBoard()]).toEqual([404, false]);
    expect((await t.request("/me", patch({ profileVisibility: "friends" }))).status).toBe(403);
    expect((await t.request("/friends/sam", { method: "POST" })).status).toBe(403);

    await t.request("/me/profile", patch({ birthDate: aged(30) }));
    expect([await visible(), await onBoard()]).toEqual([200, true]);
  });

  it("keeps minors private, unfriended and unable to undo it", async () => {
    const t = await createRatedApp();
    await t.request("/me", patch({ profileVisibility: "public", leaderboardOptIn: true }));
    await t.request("/me", { user: "sam" });
    await t.request("/friends/tester", { user: "sam", method: "POST" });
    await t.request("/friends/sam", { method: "POST" });

    expect((await t.request("/me/profile", patch({ birthDate: aged(15) }))).status).toBe(200);
    const me = await body<MeDto>(await t.request("/me"));
    expect(me).toMatchObject({
      ageStatus: "minor",
      profileVisibility: "private",
      leaderboardOptIn: false,
      locked: { friends: "age", leaderboards: "age" },
    });
    const sam = await body<FriendsDto>(await t.request("/friends", { user: "sam" }));
    expect(sam.friends).toEqual([]);
    expect((await t.request("/profiles/tester", { user: "sam" })).status).toBe(404);
    expect((await t.request("/leaderboards")).status).toBe(403);
    const again = await t.request("/friends/tester", { user: "sam", method: "POST" });
    expect(again.status).toBe(404); // not findable
    expect((await t.request("/friends/sam", { method: "POST" })).status).toBe(403);
    expect((await t.request("/me", patch({ leaderboardOptIn: true }))).status).toBe(403);
    expect((await t.request("/me/profile", patch({ birthDate: aged(25) }))).status).toBe(403);
    // Everything else stays editable.
    const student = await t.request("/me/profile", patch({ workStatus: "student" }));
    expect(student.status).toBe(200);
  });
});

const goals = {
  areas: ["fitness", "career"],
  goals: [
    { text: "Run a marathon", horizon: "long", area: "fitness" },
    { text: "Finish a 10k by spring", horizon: "short", area: "fitness" },
  ],
};

/** A chat turn that keeps the goals above. */
const scoutSays = (reply: string, done = false) =>
  jsonResult({
    reply,
    done,
    areas: ["Fitness", "Career"],
    longTermGoals: [{ text: "Run a marathon", area: "Fitness" }],
    shortTermGoals: [{ text: "Finish a 10k by spring", area: "Fitness" }],
  });

describe("onboarding with a profile and goals", () => {
  it("asks for a birth date first", async () => {
    const t = await createTestApp();
    await t.request("/me");
    await setUser(t, { birthDate: null });
    const start = await body<OnboardingStateDto>(await t.request("/onboarding"));
    expect(start.stage).toBe("profile");
    // The profile step can't be skipped.
    expect((await t.request("/onboarding/discovery/skip", { method: "POST" })).status).toBe(409);
    expect((await t.request("/onboarding/goals", put(goals))).status).toBe(409);
    const tree = { nodes: [{ key: "a", parentKey: null, name: "Fitness" }] };
    expect((await t.request("/onboarding/tree", put(tree))).status).toBe(409);
    expect((await t.request("/onboarding/profile", put({ country: "US" }))).status).toBe(400);

    const next = await body<OnboardingStateDto>(
      await t.request("/onboarding/profile", put({ birthDate: aged(30), country: "US" })),
    );
    expect(next.stage).toBe("goals");
    expect(next.profile.country).toBe("US");
  });

  it("builds a starter tree from the form, with no model calls", async () => {
    const t = await createTestApp();
    await t.request("/me");
    const state = await body<OnboardingStateDto>(
      await t.request("/onboarding/goals", put({ ...goals, build: true })),
    );
    expect(state.stage).toBe("tree");
    const top = state.nodes.filter((n) => n.depth === 1).map((n) => [n.name, n.weight]);
    expect(top).toEqual([
      ["Fitness", 8],
      ["Career", 5],
    ]);
    expect(t.model.doGenerateCalls).toHaveLength(0);
    const report = await body<ScoutingReportDto>(await t.request("/scouting-report"));
    expect(report).toMatchObject({
      aspirations: ["Run a marathon"],
      focuses: ["Finish a 10k by spring"],
    });
  });

  it("gives the scout the goals, age band and background, never the birth date", async () => {
    const t = await createTestApp({
      doGenerate: [
        scoutSays("Why a marathon?"),
        scoutSays("And work?"),
        scoutSays("Thanks.", true),
        jsonResult({
          categories: [
            {
              name: "Fitness",
              description: "d",
              weight: 9,
              templateKey: "fitness",
              attributes: [],
            },
          ],
          longTermGoals: ["Run a marathon", "Lead a team"],
          shortTermGoals: [],
          rationale: "r",
          priorities: "p",
        }),
      ],
    });
    await t.request("/me/profile", patch({ occupation: "Nurse", region: "Ohio", country: "US" }));
    const saved = await body<OnboardingStateDto>(await t.request("/onboarding/goals", put(goals)));
    expect(saved.stage).toBe("discovery");
    await t.request("/onboarding/discovery", { method: "POST" });
    const prompt = JSON.stringify(t.model.doGenerateCalls[0]!.prompt);
    expect(prompt).toContain("- Run a marathon (Fitness)");
    expect(prompt).toContain("- Finish a 10k by spring (Fitness)");
    expect(prompt).toContain("Lives in: Ohio, United States");
    expect(prompt).toMatch(/The user's age: \d\d-\d\d/);
    expect(prompt).not.toContain("1995");

    for (const message of ["For my health", "I want to lead"]) {
      await t.request("/onboarding/discovery", { method: "POST", ...json({ message }) });
    }
    const drafted = await body<OnboardingStateDto>(
      await t.request("/onboarding/template", { method: "POST" }),
    );
    // The chat added a goal; the six-month one it didn't mention stays.
    expect(drafted.goals!.goals).toEqual([
      goals.goals[0],
      { text: "Lead a team", horizon: "long", area: null },
      goals.goals[1],
    ]);
    const report = await body<ScoutingReportDto>(await t.request("/scouting-report"));
    expect(report.aspirations).toEqual(["Run a marathon", "Lead a team"]);
    expect(report.focuses).toEqual(["Finish a 10k by spring"]);
  });
});
