import type { OnboardingStateDto } from "@rlo/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { api } from "../../api/client";
import { GoalsStep } from "./GoalsStep";

vi.mock("../../api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../api/client")>()),
  api: vi.fn(),
}));
const mockedApi = vi.mocked(api);
const sent = () => {
  const call = mockedApi.mock.calls.find(([path]) => path === "/onboarding/goals");
  return call && JSON.parse(call[1]!.body as string);
};

beforeEach(() => {
  mockedApi.mockReset();
  mockedApi.mockReturnValue(new Promise(() => {}));
  const client = new QueryClient();
  client.setQueryData(["me"], { role: "user", locked: {} });
  render(
    <QueryClientProvider client={client}>
      <GoalsStep state={{ goals: null } as OnboardingStateDto} onSaved={() => {}} />
    </QueryClientProvider>,
  );
});

it("sends the areas and written goals, long and short term", async () => {
  expect(screen.getByRole("button", { name: "Next: build your tree" })).toBeDisabled();
  fireEvent.click(screen.getByRole("button", { name: "Fitness" }));
  fireEvent.change(screen.getByLabelText("Another area"), { target: { value: "Faith" } });
  fireEvent.click(screen.getByRole("button", { name: "Add" }));
  fireEvent.change(screen.getByLabelText("Long-term goal 1"), { target: { value: "Marathon" } });
  fireEvent.change(screen.getByLabelText("Long-term goal 1: area"), {
    target: { value: "fitness" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Next: build your tree" }));
  await waitFor(() =>
    expect(sent()).toEqual({
      areas: ["fitness", "Faith"],
      goals: [{ text: "Marathon", horizon: "long", area: "fitness" }],
    }),
  );
});

it("can be skipped", async () => {
  fireEvent.click(screen.getByRole("button", { name: "Skip for now" }));
  await waitFor(() => expect(sent()).toEqual({ areas: [], goals: [] }));
});
