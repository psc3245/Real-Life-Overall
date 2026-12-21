import type { CutDetailDto, CutsDto } from "@rlo/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { MemoryRouter, Route, Routes } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../../api/client";
import { CutCard } from "./CutCard";
import { CutPage } from "./CutPage";
import { CutSetup } from "./CutSetup";

vi.mock("../../api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../api/client")>()),
  api: vi.fn(),
}));
const mockedApi = vi.mocked(api);

const cut: CutDetailDto = {
  id: "c",
  name: "Smoking",
  reason: "My kids",
  replacement: { id: "r", name: "Run" },
  startsOn: "2026-10-19",
  note: null,
  streaks: { current: 12, best: 40, clean: 61, total: 63, slips: 2 },
  blocks: 5,
  day: { started: true, slipped: false, events: [] },
  today: "2026-12-21",
  events: [
    {
      id: "e1",
      kind: "slip",
      date: "2026-12-20",
      minutes: 1300,
      trigger: "Stress",
      note: null,
    },
    { id: "e0", kind: "slip", date: "2026-11-01", minutes: null, trigger: null, note: "Party" },
  ],
  otherSlips: ["2026-11-20"],
  triggers: [{ trigger: "Stress", blocks: 3, slips: 1 }],
  pattern: "2 of 3 slips were after 9 PM",
  before: [
    { id: "p", kind: "cap", from: "2026-09-01", to: "2026-10-19", detail: "About 9 smokes a week" },
  ],
};
const list = (cuts: CutsDto["cuts"]): CutsDto => ({
  today: "2026-12-21",
  date: "2026-12-21",
  editable: true,
  cuts,
});

function show(ui: ReactNode, cuts: CutsDto["cuts"] = [cut]) {
  mockedApi.mockImplementation(async (path, init) => {
    if (init?.method === "POST" && path.endsWith("/events")) return { cut, eventId: "new" };
    if (path === "/salary-cap") return { cap: null, habits: [] };
    if (path === "/cuts") return init ? cut : list(cuts);
    if (path.startsWith("/cuts/")) return cut;
    return path === "/habits" ? [] : null;
  });
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={["/habits/cuts/c"]}>{ui}</MemoryRouter>
    </QueryClientProvider>,
  );
}
const sent = (method: string) =>
  mockedApi.mock.calls
    .filter(([, init]) => init?.method === method)
    .map(([path, init]) => [path, init!.body ? JSON.parse(init!.body as string) : null]);

describe("cut habits", () => {
  beforeEach(() => {
    mockedApi.mockReset();
  });

  it("logs an urge in one tap, then takes optional details or an undo", async () => {
    show(<CutCard />);
    expect(await screen.findByText("12 days clean")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Blocked an urge" }));
    expect(await screen.findByText("My kids")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Run/ })).toHaveAttribute("href", "/log#habits");
    expect(sent("POST")).toEqual([
      ["/cuts/c/events", { kind: "block", date: "2026-12-21", minutes: expect.any(Number) }],
    ]);

    fireEvent.click(screen.getByRole("button", { name: "Stress" }));
    await waitFor(() =>
      expect(sent("PATCH")).toEqual([["/cuts/events/new", { trigger: "Stress" }]]),
    );
    const other = screen.getByLabelText("Something else");
    fireEvent.change(other, { target: { value: "Payday" } });
    fireEvent.blur(other);
    await waitFor(() =>
      expect(sent("PATCH")[1]).toEqual(["/cuts/events/new", { trigger: "Payday" }]),
    );

    fireEvent.click(screen.getByRole("button", { name: "Undo" }));
    await waitFor(() => expect(sent("DELETE")).toEqual([["/cuts/events/new", null]]));
    expect(await screen.findByRole("button", { name: "Blocked an urge" })).toBeInTheDocument();
  });

  it("puts a slip next to the clean days", async () => {
    show(<CutCard />);
    fireEvent.click(await screen.findByRole("button", { name: "I slipped: Smoking" }));
    expect(await screen.findByText(/It's one day: 61 of 63 days clean in all/)).toBeInTheDocument();
  });

  it("stays hidden with nothing cut", async () => {
    const { container } = show(<CutCard />, []);
    await waitFor(() => expect(mockedApi).toHaveBeenCalled());
    expect(container).toBeEmptyDOMElement();
  });

  it("shows the whole story on its page", async () => {
    show(
      <Routes>
        <Route path="/habits/cuts/:id" element={<CutPage />} />
      </Routes>,
    );
    expect(await screen.findByText("61/63")).toBeInTheDocument();
    expect(screen.getByText("2 of 3 slips were after 9 PM.")).toBeInTheDocument();
    expect(screen.getByLabelText("Milestones")).toHaveTextContent("✓ 30 days reached90 days not");
    expect(screen.getByText("9:40 PM · Stress")).toBeInTheDocument();
    expect(screen.getByText("Party")).toBeInTheDocument();
    expect(screen.getByText("About 9 smokes a week")).toBeInTheDocument();
    // Only days still open for edits can change; the header has the other Edit.
    expect(screen.getAllByRole("button", { name: "Edit" })).toHaveLength(2);
  });

  it("moves back to the cap, asking for a weekly cap when there isn't one", async () => {
    show(
      <Routes>
        <Route path="/habits/cuts/:id" element={<CutPage />} />
        <Route path="/habits" element={<p>Habits page</p>} />
      </Routes>,
    );
    fireEvent.click(await screen.findByRole("button", { name: "Move to Salary Cap" }));
    fireEvent.change(screen.getByLabelText(/^Cap hit/), { target: { value: "1.5" } });
    fireEvent.click(screen.getByRole("button", { name: "Move it" }));
    expect(await screen.findByText("Habits page")).toBeInTheDocument();
    expect(sent("POST")).toEqual([
      ["/cuts/c/cap", { name: "Smoking", unit: null, hit: 1.5, kind: "count", cap: 20 }],
    ]);
    // It's archived now, so its page doesn't ask for it again.
    expect(mockedApi.mock.calls.filter(([path]) => path === "/cuts/c")).toHaveLength(1);
  });

  it("cuts a habit from onboarding, with safety advice and no food", async () => {
    show(<CutSetup />, []);
    fireEvent.click(await screen.findByRole("button", { name: "Cut a habit" }));
    const name = screen.getByLabelText("What are you quitting?");
    fireEvent.change(name, { target: { value: "Calories" } });
    expect(screen.getByRole("button", { name: "Cut it" })).toBeDisabled();
    fireEvent.click(screen.getByRole("button", { name: "Alcohol" }));
    expect(screen.getByText(/talk to a doctor/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/^Why/), { target: { value: "Sleep" } });
    fireEvent.click(screen.getByRole("button", { name: "Cut it" }));
    await waitFor(() =>
      expect(sent("POST")).toEqual([
        [
          "/cuts",
          { name: "Alcohol", reason: "Sleep", startsOn: "2026-12-21", replacementId: null },
        ],
      ]),
    );
  });
});
