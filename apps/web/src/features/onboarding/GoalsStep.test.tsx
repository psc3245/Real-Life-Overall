import type { OnboardingStateDto } from "@rlo/shared";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../../api/client";
import { GoalsStep } from "./GoalsStep";

vi.mock("../../api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../../api/client")>()),
  api: vi.fn(),
}));
const mockedApi = vi.mocked(api);

const goals = {
  areas: ["fitness", "Faith"],
  goals: [{ text: "Run a marathon", horizon: "long", area: "fitness" }],
};

const withMessages = (answers: number, done = false) =>
  ({
    goals: answers ? goals : null,
    stage: "discovery",
    discovery: {
      done,
      messages: [
        { role: "assistant", content: "What matters most?" },
        ...Array.from({ length: answers }, (_, i) => [
          { role: "user" as const, content: `Answer ${i}` },
          { role: "assistant" as const, content: `Question ${i}?` },
        ]).flat(),
      ],
    },
  }) as unknown as OnboardingStateDto;

function renderChat(state: OnboardingStateDto, role = "user") {
  const client = new QueryClient({ defaultOptions: { mutations: { retry: false } } });
  client.setQueryData(["me"], { role, locked: {} });
  render(
    <QueryClientProvider client={client}>
      <GoalsStep state={state} onDone={() => {}} />
    </QueryClientProvider>,
  );
}

describe("GoalsStep", () => {
  beforeEach(() => {
    mockedApi.mockReset();
    mockedApi.mockReturnValue(new Promise(() => {}));
  });

  it("needs two answers before drafting a tree", () => {
    renderChat(withMessages(1));
    expect(screen.getByRole("button", { name: "Draft my tree" })).toBeDisabled();
    expect(screen.getByText("Answer 1 more to draft your tree.")).toBeInTheDocument();
  });

  it("sends replies, clearing the box", async () => {
    renderChat(withMessages(2));
    const input = screen.getByRole("textbox", { name: "Your reply" });
    fireEvent.change(input, { target: { value: "Running and my career" } });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    expect(input).toHaveValue("");
    await waitFor(() =>
      expect(mockedApi).toHaveBeenCalledWith("/onboarding/discovery", {
        method: "POST",
        body: JSON.stringify({ message: "Running and my career" }),
      }),
    );
  });

  it("hides the input once the scout is done and drafts on click", async () => {
    renderChat(withMessages(3, true));
    expect(screen.queryByRole("textbox", { name: "Your reply" })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Draft my tree" }));
    await waitFor(() =>
      expect(mockedApi).toHaveBeenCalledWith("/onboarding/template", { method: "POST" }),
    );
  });

  it("shows what the scout has heard and lets them fix it", () => {
    renderChat(withMessages(1));
    const list = screen.getByRole("region", { name: "Your goals so far" });
    expect(list).toHaveTextContent("Fitness");
    expect(list).toHaveTextContent("Run a marathon");
    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    expect(screen.getByLabelText("Long-term goal 1")).toHaveValue("Run a marathon");
    expect(screen.getByRole("button", { name: "Save goals" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Back to the chat" }));
    expect(screen.getByRole("textbox", { name: "Your reply" })).toBeInTheDocument();
  });

  it("falls back to the form when the scout can't answer", async () => {
    mockedApi.mockRejectedValue(new Error("Today's AI limit"));
    renderChat({
      ...withMessages(0),
      stage: "goals",
      discovery: { messages: [], done: false },
    });
    expect(await screen.findByRole("button", { name: "Try again" })).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "I'll do it myself" }));
    expect(screen.getByRole("button", { name: "Next: build your tree" })).toBeInTheDocument();
  });
});
