import { describe, expect, it } from "vitest";
import {
  canCut,
  cleanText,
  cleanTotalText,
  cutPattern,
  cutStreaks,
  cutTriggers,
  type CutEventKind,
} from "./cuts";
import { isSlip, normalizeHabitConfig } from "./habits";
import { capHabitProblem, cutHabitProblem } from "./salary-cap";

const event = (kind: CutEventKind, minutes: number | null, trigger: string | null = null) => ({
  kind,
  minutes,
  trigger,
});

describe("cutStreaks", () => {
  it("counts finished days, so the day of quitting is day one", () => {
    expect(cutStreaks("2026-12-21", "2026-12-21", [])).toEqual({
      current: 0,
      best: 0,
      clean: 0,
      total: 0,
      slips: 0,
    });
    expect(cutStreaks("2026-12-20", "2026-12-21", [])).toMatchObject({ current: 1, total: 1 });
  });

  it("keeps the longest streak and clean total through slips", () => {
    // Dec 1-9 clean (9), slip 10th, 11-14 clean (4), slip 15th, 16-20 clean (5).
    expect(cutStreaks("2026-12-01", "2026-12-21", ["2026-12-15", "2026-12-10"])).toEqual({
      current: 5,
      best: 9,
      clean: 18,
      total: 20,
      slips: 2,
    });
  });

  it("ends the streak on a slip today, and ignores slips before quitting", () => {
    expect(cutStreaks("2026-12-11", "2026-12-21", ["2026-12-21", "2026-12-05"])).toEqual({
      current: 0,
      best: 10,
      clean: 10,
      total: 11,
      slips: 1,
    });
  });

  it("reads in words", () => {
    expect(cleanText({ current: 0 })).toBe("Day one");
    expect(cleanText({ current: 1 })).toBe("1 day clean");
    expect(cleanTotalText({ clean: 61, total: 63 })).toBe("61 of 63 days clean");
    expect(cleanTotalText({ clean: 0, total: 0 })).toBeNull();
  });
});

describe("patterns", () => {
  it("needs three slips and a clear majority", () => {
    const late = [event("slip", 23 * 60), event("slip", 30)];
    expect(cutPattern(late)).toBeNull();
    expect(cutPattern([...late, event("slip", 9 * 60), event("block", 600)])).toBe(
      "2 of 3 slips were after 9 PM",
    );
    expect(cutPattern([...late, event("slip", 540), event("slip", 840)])).toBeNull();
  });

  it("counts tags whatever their case", () => {
    const events = [
      event("slip", null, "Stress"),
      event("slip", null, "stress"),
      event("slip", null, "Friends"),
      event("block", null, "Stress"),
    ];
    expect(cutTriggers(events)[0]).toEqual({ trigger: "Stress", blocks: 1, slips: 2 });
    expect(cutPattern(events)).toBe("2 of 3 slips were tagged stress");
  });
});

describe("cut habits", () => {
  const cut = { reason: "Kids", replacementId: null };

  it("stay avoid habits where any amount slips", () => {
    const config = normalizeHabitConfig("counter", { direction: "avoid", target: 3, cut });
    expect(config).toMatchObject({ target: 0, cut });
    expect(isSlip("counter", config, { num: 1, text: null })).toBe(true);
    expect(normalizeHabitConfig("checkbox", { direction: "build", cut }).cut).toBeUndefined();
  });

  it("can start from an avoid habit that allows none", () => {
    const habit = (type: "checkbox" | "counter", over = {}) => ({
      type,
      config: normalizeHabitConfig(type, { direction: "avoid", ...over }),
    });
    expect(canCut(habit("checkbox"))).toBe(true);
    expect(canCut(habit("counter"))).toBe(true);
    expect(canCut(habit("counter", { target: 2 }))).toBe(false);
    expect(canCut(habit("checkbox", { cut }))).toBe(false);
    expect(canCut({ ...habit("checkbox"), parentId: "g" })).toBe(false);
    expect(canCut(habit("checkbox", { direction: "build" }))).toBe(false);
  });

  it("can't be food or weight, but minors can cut what they can't cap", () => {
    for (const name of ["Calories", "Eating", "carbs"]) expect(cutHabitProblem(name)).toBeTruthy();
    for (const name of ["Fast food", "Vaping", "Late night eating"]) {
      expect(cutHabitProblem(name)).toBeNull();
    }
    expect(capHabitProblem({ name: "Vaping" }, true)).toContain("Cut it");
  });
});
