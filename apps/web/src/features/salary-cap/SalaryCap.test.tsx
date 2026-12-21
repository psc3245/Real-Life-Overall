import type { SalaryCapDto } from "@rlo/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../../api/client";
import { CapCard } from "./CapCard";
import { CapSection } from "./CapSection";
import { CapSetup } from "./CapSetup";

vi.mock("../../api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../api/client")>()),
  api: vi.fn(),
}));
const mockedApi = vi.mocked(api);

const days = ["21", "22", "23", "24", "25", "26", "27"].map((d) => ({
  date: `2026-12-${d}`,
  points: d === "21" ? 4 : 0,
  reported: d === "21",
  paused: false,
  future: d > "23",
}));
const empty: SalaryCapDto = {
  today: "2026-12-23",
  cap: null,
  habits: [],
  day: { date: "2026-12-23", editable: true, clear: false, amounts: {} },
  week: {
    start: "2026-12-21",
    end: "2026-12-27",
    cap: null,
    total: 0,
    status: null,
    result: "open",
    items: [],
    days,
  },
  streak: { current: 0, best: 0 },
  history: [],
};
const usedCap: SalaryCapDto = {
  ...empty,
  cap: 10,
  habits: [
    {
      id: "d",
      name: "Drinks",
      kind: "count",
      unit: "drinks",
      hit: 2,
      note: null,
      limit: null,
      before: [],
    },
  ],
  week: { ...empty.week, cap: 10, total: 4, status: "under" },
};

function show(ui: ReactNode, dto: SalaryCapDto) {
  mockedApi.mockImplementation(async (path) => (path.startsWith("/salary-cap") ? dto : null));
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>{ui}</MemoryRouter>
    </QueryClientProvider>,
  );
}
const sent = (method: string) =>
  mockedApi.mock.calls
    .filter(([, init]) => init?.method === method)
    .map(([path, init]) => [path, JSON.parse(init!.body as string)]);

describe("CapCard", () => {
  beforeEach(() => {
    mockedApi.mockReset();
  });

  it("shows the room left and saves quick taps once", async () => {
    show(<CapCard />, usedCap);
    expect(await screen.findByText("6 left")).toBeInTheDocument();
    expect(screen.getByText("1 day this week not reported")).toBeInTheDocument();
    const more = screen.getByRole("button", { name: "More Drinks" });
    fireEvent.click(more);
    fireEvent.click(more);
    expect(screen.getByText("4 points")).toBeInTheDocument();
    await waitFor(() =>
      expect(sent("PUT")).toEqual([["/salary-cap/days/2026-12-23/habits/d", { amount: 2 }]]),
    );
  });

  it("saves a pending tap when it leaves the page", async () => {
    const { unmount } = show(<CapCard />, usedCap);
    fireEvent.click(await screen.findByRole("button", { name: "More Drinks" }));
    unmount();
    await waitFor(() => expect(sent("PUT")).toHaveLength(1));
  });

  it("reports a clear day, and stays hidden until the cap is in use", async () => {
    const { unmount } = show(<CapCard />, usedCap);
    fireEvent.click(await screen.findByRole("button", { name: "Nothing today" }));
    await waitFor(() =>
      expect(sent("PUT")).toEqual([["/salary-cap/days/2026-12-23/clear", { clear: true }]]),
    );
    unmount();
    const { container } = show(<CapCard />, empty);
    await waitFor(() => expect(mockedApi).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });
});

describe("weekly limits", () => {
  beforeEach(() => {
    mockedApi.mockReset();
  });
  const limited = (weekly: number, used = 3): SalaryCapDto => ({
    ...usedCap,
    habits: [
      {
        ...usedCap.habits[0]!,
        name: "Fast food",
        unit: "meals",
        limit: {
          weekly,
          used,
          step: 1,
          everyWeeks: 1,
          next: weekly ? { weekly: weekly - 1, start: "2026-12-28" } : null,
        },
      },
    ],
  });

  it("counts taps against the limit before they save", async () => {
    show(<CapCard />, limited(4));
    expect(await screen.findByText(/3 of 4 meals this week/)).toBeInTheDocument();
    const more = screen.getByRole("button", { name: "More Fast food" });
    fireEvent.click(more);
    fireEvent.click(more);
    expect(screen.getByText(/1 over this week's limit of 4 meals/)).toBeInTheDocument();
  });

  it("shows the next step down, and holds or changes it", async () => {
    show(<CapSection />, limited(4));
    expect(await screen.findByText("Goes down to 3 meals on Dec 28")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Hold Fast food here" }));
    await waitFor(() =>
      expect(sent("PUT")).toEqual([["/salary-cap/habits/d/limit", { weekly: 4 }]]),
    );
    fireEvent.click(screen.getByRole("button", { name: "Change the limit for Fast food" }));
    fireEvent.change(screen.getByLabelText("Lower it by"), { target: { value: "5" } });
    expect(screen.getByRole("button", { name: "Save limit" })).toBeDisabled();
    fireEvent.change(screen.getByLabelText("Lower it by"), { target: { value: "2" } });
    fireEvent.change(screen.getByLabelText("How often"), { target: { value: "2" } });
    expect(screen.getByText(/reaches none in 4 weeks/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Save limit" }));
    await waitFor(() =>
      expect(sent("PUT")[1]).toEqual([
        "/salary-cap/habits/d/limit",
        { weekly: 4, step: 2, everyWeeks: 2 },
      ]),
    );
  });

  it("offers to cut it once the limit is none", async () => {
    show(<CapSection />, limited(0, 0));
    fireEvent.click(await screen.findByRole("button", { name: "Cut it" }));
    fireEvent.change(screen.getByLabelText(/^Why/), { target: { value: "Energy" } });
    fireEvent.click(screen.getByRole("button", { name: "Cut it" }));
    await waitFor(() =>
      expect(sent("POST")).toEqual([
        ["/salary-cap/habits/d/cut", { reason: "Energy", replacementId: null }],
      ]),
    );
  });
});

describe("CapSetup", () => {
  beforeEach(() => {
    mockedApi.mockReset();
  });

  it("is optional, and the first habit sets the cap with it", async () => {
    show(<CapSetup />, empty);
    expect(await screen.findByText("Optional")).toBeInTheDocument();
    expect(screen.queryByLabelText("Bad habit")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Set it up" }));
    fireEvent.click(screen.getByRole("button", { name: "Fast food" }));
    fireEvent.click(screen.getByRole("button", { name: "Add" }));
    await waitFor(() => expect(sent("PUT")).toEqual([["/salary-cap", { cap: 20 }]]));
    expect(sent("POST")).toEqual([
      ["/salary-cap/habits", { name: "Fast food", unit: "meals", hit: 3, kind: "count" }],
    ]);
  });

  it("warns about sudden stops and refuses calories", async () => {
    show(<CapSetup />, empty);
    fireEvent.click(await screen.findByRole("button", { name: "Set it up" }));
    const name = screen.getByLabelText("Bad habit");
    fireEvent.change(name, { target: { value: "Beer" } });
    expect(screen.getByText(/talk to a doctor/)).toBeInTheDocument();
    fireEvent.change(name, { target: { value: "Calories" } });
    expect(screen.getByText(/can't go on the cap/)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Add" })).toBeDisabled();
  });
});
