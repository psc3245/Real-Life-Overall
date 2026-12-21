import { describe, expect, it } from "vitest";
import {
  limitForWeek,
  limitProblem,
  limitText,
  phaseUse,
  setCapLimitBodySchema,
  weeklyAmount,
  type CapLimitRow,
} from "./taper";

const row = (over: Partial<CapLimitRow> = {}): CapLimitRow => ({
  // A Wednesday.
  fromDate: "2026-12-09",
  weekly: 6,
  step: 2,
  everyWeeks: 1,
  ...over,
});

describe("limitForWeek", () => {
  const weekly = (rows: CapLimitRow[], start: string) => limitForWeek(rows, start)?.weekly;

  it("steps down each week after the one it was set in, and stops at zero", () => {
    const rows = [row()];
    expect(limitForWeek(rows, "2026-11-30")).toBeNull();
    expect(limitForWeek(rows, "2026-12-07")).toMatchObject({
      weekly: 6,
      next: { weekly: 4, start: "2026-12-14" },
    });
    expect(weekly(rows, "2026-12-14")).toBe(4);
    expect(weekly(rows, "2026-12-21")).toBe(2);
    expect(limitForWeek(rows, "2026-12-28")).toMatchObject({ weekly: 0, next: null });
    expect(weekly(rows, "2027-03-01")).toBe(0);
  });

  it("works the same for weeks starting on Sunday or on the day it was set", () => {
    expect(weekly([row()], "2026-12-06")).toBe(6);
    expect(weekly([row()], "2026-12-13")).toBe(4);
    expect(weekly([row()], "2026-12-09")).toBe(6);
    expect(weekly([row()], "2026-12-16")).toBe(4);
  });

  it("waits out longer intervals and never steps below zero", () => {
    const rows = [row({ weekly: 5, step: 3, everyWeeks: 2 })];
    expect(limitForWeek(rows, "2026-12-14")).toMatchObject({
      weekly: 5,
      next: { weekly: 2, start: "2026-12-21" },
    });
    expect(limitForWeek(rows, "2026-12-21")).toMatchObject({
      weekly: 2,
      next: { weekly: 0, start: "2027-01-04" },
    });
  });

  it("uses the latest change, and keeps past weeks as they were", () => {
    const rows = [row({ fromDate: "2026-12-16", weekly: 4, step: null, everyWeeks: null }), row()];
    expect(weekly(rows, "2026-12-07")).toBe(6);
    expect(limitForWeek(rows, "2026-12-28")).toMatchObject({ weekly: 4, next: null });
    const removed = [...rows, row({ fromDate: "2026-12-22", weekly: null })];
    expect(limitForWeek(removed, "2026-12-21")).toBeNull();
    expect(weekly(removed, "2026-12-14")).toBe(4);
  });
});

describe("words", () => {
  const limit = (weekly: number, used: number) => ({
    weekly,
    used,
    step: null,
    everyWeeks: null,
    next: null,
  });
  it("says where the week stands", () => {
    const drinks = { kind: "count" as const, unit: "drinks" };
    expect(limitText({ ...drinks, limit: limit(6, 4) })).toBe("4 of 6 drinks this week");
    expect(limitText({ ...drinks, limit: limit(6, 8) })).toBe(
      "2 over this week's limit of 6 drinks",
    );
    expect(limitText({ ...drinks, limit: limit(0, 0) })).toBe("Limit is none this week");
    expect(limitText({ kind: "time", unit: null, limit: limit(300, 90) })).toBe(
      "1h 30m of 5h this week",
    );
    expect(limitText({ kind: "check", unit: null, limit: limit(1, 0) })).toBe(
      "0 of 1 day this week",
    );
    expect(weeklyAmount("time", null, 45)).toBe("45m");
  });
  it("averages past use", () => {
    expect(phaseUse("count", "drinks", 12, 14)).toBe("About 6 drinks a week");
    expect(phaseUse("count", "drinks", 2, 3)).toBe("About 2 drinks a week");
    expect(phaseUse("count", "drinks", 1, 70)).toBe("1 drinks in all");
    expect(phaseUse("time", null, 0, 70)).toBe("Nothing logged");
  });
});

describe("limits that don't fit", () => {
  it("rejects them", () => {
    expect(limitProblem("check", { weekly: 8, step: null })).toMatch(/7 days/);
    expect(limitProblem("count", { weekly: 2, step: 3 })).toMatch(/less than/);
    expect(limitProblem("count", { weekly: 0, step: null })).toBeNull();
    expect(setCapLimitBodySchema.safeParse({ weekly: 5, step: 1 }).success).toBe(false);
    expect(setCapLimitBodySchema.safeParse({ weekly: null }).success).toBe(true);
  });
});
