import type { OnboardingStateDto } from "@rlo/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { api } from "../../api/client";
import { GoalsForm, type GoalsFormMode } from "./GoalsForm";

vi.mock("../../api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../api/client")>()),
  api: vi.fn(),
}));
const mockedApi = vi.mocked(api);
const sent = () => {
  const call = mockedApi.mock.calls.find(([path]) => path === "/onboarding/goals");
  return call && JSON.parse(call[1]!.body as string);
};

const goals = {
  areas: ["fitness"],
  goals: [{ text: "Marathon", horizon: "long" as const, area: "fitness" }],
};
const onBack = vi.fn();

function renderForm(mode: GoalsFormMode, saved: OnboardingStateDto["goals"] = null) {
  mockedApi.mockReset();
  mockedApi.mockReturnValue(new Promise(() => {}));
  render(
    <QueryClientProvider client={new QueryClient()}>
      <GoalsForm
        state={{ goals: saved } as OnboardingStateDto}
        mode={mode}
        onBack={onBack}
        onSaved={() => {}}
      />
    </QueryClientProvider>,
  );
}

it("builds a tree from the areas and written goals", async () => {
  renderForm("build");
  fireEvent.click(screen.getByRole("button", { name: "Fitness" }));
  fireEvent.change(screen.getByLabelText("Another area"), { target: { value: "Faith" } });
  fireEvent.click(screen.getByRole("button", { name: "Add" }));
  fireEvent.change(screen.getByLabelText("Long-term goal 1"), { target: { value: "Marathon" } });
  fireEvent.change(screen.getByLabelText("Long-term goal 1: area"), {
    target: { value: "fitness" },
  });
  fireEvent.click(screen.getByRole("button", { name: "Next: build your tree" }));
  await waitFor(() =>
    expect(sent()).toEqual({ ...goals, areas: ["fitness", "Faith"], build: true }),
  );
});

it("corrects the scout's list without leaving the chat", async () => {
  renderForm("edit", goals);
  fireEvent.click(screen.getByRole("button", { name: "Back to the chat" }));
  expect(onBack).toHaveBeenCalled();
  fireEvent.change(screen.getByLabelText("Long-term goal 1"), { target: { value: "" } });
  fireEvent.click(screen.getByRole("button", { name: "Save goals" }));
  await waitFor(() => expect(sent()).toEqual({ areas: ["fitness"], goals: [], build: false }));
});
