import type { SalaryCapDto } from "@rlo/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../../api/client";
import { CapCard } from "./CapCard";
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
const used: SalaryCapDto = {
  ...empty,
  cap: 10,
  habits: [{ id: "d", name: "Drinks", kind: "count", unit: "drinks", hit: 2, note: null }],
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
    show(<CapCard />, used);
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
    const { unmount } = show(<CapCard />, used);
    fireEvent.click(await screen.findByRole("button", { name: "More Drinks" }));
    unmount();
    await waitFor(() => expect(sent("PUT")).toHaveLength(1));
  });

  it("reports a clear day, and stays hidden until the cap is in use", async () => {
    const { unmount } = show(<CapCard />, used);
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
