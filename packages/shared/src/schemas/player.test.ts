import { describe, expect, it } from "vitest";
import { countryName } from "../countries";
import { goalTexts, lifeGoalsBodySchema, starterTree } from "./life-goals";
import { ageBand, ageOn, ageStatus, birthDateProblem, parseBackground } from "./player";

describe("age", () => {
  it("counts whole years, turning on the birthday", () => {
    expect(ageOn("2008-06-15", "2026-06-14")).toBe(17);
    expect(ageOn("2008-06-15", "2026-06-15")).toBe(18);
    expect(ageOn("2008-02-29", "2026-02-28")).toBe(17);
    expect(ageOn("2008-02-29", "2026-03-01")).toBe(18);
  });

  it("sets the status and band", () => {
    expect(ageStatus(null, "2026-06-15")).toBe("unknown");
    expect(ageStatus("2008-06-16", "2026-06-15")).toBe("minor");
    expect(ageStatus("2008-06-15", "2026-06-15")).toBe("adult");
    expect([13, 17, 18, 24, 25, 64, 65].map(ageBand)).toEqual([
      "13-17",
      "13-17",
      "18-24",
      "18-24",
      "25-34",
      "55-64",
      "65+",
    ]);
  });

  it("refuses under-13s and impossible dates", () => {
    expect(birthDateProblem("2013-06-16", "2026-06-15")).toMatch(/at least 13/);
    expect(birthDateProblem("2013-06-15", "2026-06-15")).toBeNull();
    for (const bad of ["2026-06-16", "1890-01-01", "2000-02-30", "nope"]) {
      expect(birthDateProblem(bad, "2026-06-15")).toBe("Enter a real date");
    }
  });
});

describe("background", () => {
  it("drops anything malformed when read back", () => {
    expect(parseBackground({ workStatus: "wizard", occupation: "Nurse", country: "US" })).toEqual({
      workStatus: null,
      occupation: "Nurse",
      education: null,
      country: "US",
      region: null,
    });
    expect(parseBackground(null).country).toBeNull();
    expect(countryName("US")).toBe("United States");
  });
});

describe("life goals", () => {
  const goal = (text: string, horizon: "long" | "short", area: string | null = null) => ({
    text,
    horizon,
    area,
  });

  it("caps each kind, dedupes areas and drops areas that weren't picked", () => {
    const four = ["a", "b", "c", "d"].map((t) => goal(t, "short"));
    expect(lifeGoalsBodySchema.safeParse({ areas: [], goals: four }).success).toBe(false);
    const parsed = lifeGoalsBodySchema.parse({
      areas: ["fitness", "Fitness", "Faith"],
      goals: [goal("Marathon", "long", "fitness"), goal("Save", "short", "finance")],
    });
    expect(parsed.areas).toEqual(["fitness", "Faith"]);
    expect(parsed.goals.map((g) => g.area)).toEqual(["fitness", null]);
    expect(goalTexts(parsed, "long")).toEqual(["Marathon"]);
  });

  it("starts a tree from the areas, heavier where there are goals", () => {
    const tree = starterTree({
      areas: ["fitness", "mind", "Faith"],
      goals: [goal("Marathon", "long", "fitness"), goal("10k", "short", "fitness")],
    });
    const top = tree.filter((n) => n.parentKey === null);
    expect(top.map((n) => [n.name, n.weight, n.templateKey])).toEqual([
      ["Fitness", 8, "fitness"],
      ["Mind", 5, "mind"],
      ["Faith", 5, null],
    ]);
    expect(tree.filter((n) => n.parentKey === "fitness").length).toBeGreaterThan(2);
  });
});
