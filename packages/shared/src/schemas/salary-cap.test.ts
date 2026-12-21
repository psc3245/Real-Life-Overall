import { describe, expect, it } from "vitest";
import {
  capHabitProblem,
  capPoints,
  capRoom,
  capSafetyNote,
  capStatus,
  capStreak,
  capWeek,
  formatCapAmount,
  valueForWeek,
  type CapFacts,
} from "./salary-cap";

const MON = "2026-12-07";
const day = (n: number) => `2026-12-${String(7 + n).padStart(2, "0")}`;

const facts = (over: Partial<CapFacts> = {}): CapFacts => ({
  today: "2026-12-21",
  caps: [{ fromDate: "2026-12-01", cap: 20 }],
  habits: [
    { id: "d", name: "Drink", kind: "count", unit: "drinks", hits: [{ fromDate: MON, hit: 2 }] },
    { id: "f", name: "Fast food", kind: "check", unit: null, hits: [{ fromDate: MON, hit: 3 }] },
    { id: "s", name: "Scrolling", kind: "time", unit: null, hits: [{ fromDate: MON, hit: 1 }] },
  ],
  entries: [
    { habitId: "d", date: day(5), amount: 4 },
    { habitId: "f", date: day(1), amount: 1 },
    { habitId: "f", date: day(3), amount: 1 },
    { habitId: "s", date: day(0), amount: 180 },
    { habitId: "s", date: day(2), amount: 120 },
  ],
  clearDays: new Set(),
  isPaused: () => false,
  ...over,
});

describe("capWeek", () => {
  it("adds everything up against one cap", () => {
    const week = capWeek(facts(), MON);
    expect(week).toMatchObject({ total: 19, cap: 20, status: "under", result: "under" });
    expect(week.items.map((i) => [i.name, i.amount, i.points])).toEqual([
      ["Drink", 4, 8],
      ["Fast food", 2, 6],
      ["Scrolling", 300, 5],
    ]);
    expect(week.days.map((d) => d.points)).toEqual([3, 3, 2, 3, 0, 8, 0]);
    expect(week.days.filter((d) => d.reported)).toHaveLength(5);
  });

  it("ignores other weeks: nothing rolls over", () => {
    const next = capWeek(facts(), day(7));
    expect(next).toMatchObject({ total: 0, cap: 20, status: "under" });
  });

  it("needs 5 reported days to count, and clear days are reports", () => {
    const entries = [{ habitId: "d", date: day(5), amount: 1 }];
    expect(capWeek(facts({ entries }), MON).result).toBe("neutral");
    const clearDays = new Set([day(0), day(1), day(2), day(3)]);
    expect(capWeek(facts({ entries, clearDays }), MON).result).toBe("under");
  });

  it("counts an over week even when few days were reported", () => {
    const entries = [{ habitId: "d", date: day(5), amount: 15 }];
    expect(capWeek(facts({ entries }), MON)).toMatchObject({ status: "tax", result: "over" });
  });

  it("is neutral with a paused day or a partial first week, and open until it's over", () => {
    expect(capWeek(facts({ isPaused: (d) => d === day(2) }), MON).result).toBe("neutral");
    const caps = [{ fromDate: day(1), cap: 20 }];
    expect(capWeek(facts({ caps }), MON).result).toBe("neutral");
    expect(capWeek(facts({ today: day(6) }), MON).result).toBe("open");
    expect(capWeek(facts({ today: day(7) }), MON).result).toBe("under");
  });

  it("has no cap before one was set", () => {
    const caps = [{ fromDate: "2026-12-20", cap: 5 }];
    expect(capWeek(facts({ caps }), MON)).toMatchObject({ cap: null, status: null });
  });

  it("keeps past weeks at the cap and hits they were played under", () => {
    const f = facts({
      caps: [
        { fromDate: "2026-12-01", cap: 20 },
        { fromDate: "2026-12-16", cap: 5 },
      ],
    });
    f.habits[0]!.hits.push({ fromDate: "2026-12-16", hit: 10 });
    expect(capWeek(f, MON)).toMatchObject({ cap: 20, total: 19 });
    expect(capWeek(f, day(7)).cap).toBe(5); // changed midweek: the whole week
  });
});

describe("cap helpers", () => {
  it("prorates time by the hour", () => {
    expect(capPoints("time", 1, 90)).toBe(1.5);
    expect(capPoints("time", 1, 20)).toBe(0.3);
    expect(capPoints("count", 2.5, 3)).toBe(7.5);
  });

  it("has degrees of over", () => {
    expect([20, 20.1, 25, 25.1].map((t) => capStatus(t, 20))).toEqual([
      "under",
      "over",
      "over",
      "tax",
    ]);
    expect(capRoom(16, 20)).toBe("4 left");
    expect(capRoom(22.5, 20)).toBe("2.5 over");
    expect(capRoom(20, 20)).toBe("right at the limit");
  });

  it("skips neutral weeks in the streak and breaks on an over week", () => {
    expect(capStreak(["under", "neutral", "under", "open"])).toEqual({ current: 2, best: 2 });
    expect(capStreak(["under", "under", "over", "under"])).toEqual({ current: 1, best: 2 });
    expect(capStreak([])).toEqual({ current: 0, best: 0 });
  });

  it("uses the latest value set by the week's end, or the first", () => {
    const rows = [
      { fromDate: "2026-12-10", v: 2 },
      { fromDate: "2026-12-01", v: 1 },
    ];
    expect(valueForWeek(rows, "2026-12-09")!.v).toBe(1);
    expect(valueForWeek(rows, "2026-12-10")!.v).toBe(2);
    expect(valueForWeek(rows, "2026-11-10")!.v).toBe(1);
    expect(valueForWeek([], "2026-11-10")).toBeNull();
  });

  it("formats amounts", () => {
    expect(formatCapAmount("time", null, 90)).toBe("1h 30m");
    expect(formatCapAmount("time", null, 60)).toBe("1h");
    expect(formatCapAmount("time", null, 20)).toBe("20m");
    expect(formatCapAmount("count", "drinks", 3)).toBe("3 drinks");
    expect(formatCapAmount("check", null, 1)).toBe("once");
  });
});

describe("cap safety", () => {
  it("notes what can be dangerous to stop suddenly", () => {
    for (const name of ["Drinking", "Beer", "alcohol", "Xanax"]) {
      expect(capSafetyNote(name), name).toContain("doctor");
    }
    expect(capSafetyNote("Weekends", "drinks")).toContain("doctor");
    for (const name of ["Energy drinks", "Root beer", "Fast food", "Scrolling", "Ginger ale"]) {
      expect(capSafetyNote(name), name).toBeNull();
    }
  });

  it("keeps calories and body weight off the cap", () => {
    expect(capHabitProblem({ name: "Snacks", unit: "calories" }, false)).toContain("Calories");
    expect(capHabitProblem({ name: "Body weight" }, false)).toContain("body weight");
    expect(capHabitProblem({ name: "Fast food" }, false)).toBeNull();
    expect(capHabitProblem({ name: "Skipping weights" }, false)).toBeNull();
  });

  it("keeps substances off the cap for minors only", () => {
    for (const name of ["Vaping", "Beer", "Weed", "Cigarettes"]) {
      expect(capHabitProblem({ name }, true), name).toContain("Under 18");
      expect(capHabitProblem({ name }, false), name).toBeNull();
    }
    expect(capHabitProblem({ name: "Energy drinks" }, true)).toBeNull();
  });
});
