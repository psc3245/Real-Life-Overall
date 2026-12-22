import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, expect, it, vi } from "vitest";
import { ConfirmedPage } from "./ConfirmedPage";

const show = (device: string, query = "") => {
  vi.spyOn(navigator, "userAgent", "get").mockReturnValue(device);
  render(
    <MemoryRouter initialEntries={[`/confirmed${query}`]}>
      <ConfirmedPage />
    </MemoryRouter>,
  );
};
const openLink = () => screen.queryByRole("link", { name: "Open the app" })?.getAttribute("href");

afterEach(() => vi.restoreAllMocks());

it("offers the app on an iPhone", () => {
  vi.spyOn(console, "error").mockImplementation(() => {}); // jsdom can't open other apps
  show("iPhone");
  expect(screen.getByRole("heading", { name: "Email confirmed" })).toBeInTheDocument();
  expect(openLink()).toMatch(/^rlo:\/\/sign-in\?confirmed=\d+$/);
});

it("points to the phone from a computer", () => {
  show("Macintosh");
  expect(openLink()).toBeUndefined();
  expect(screen.getByText(/Open the app on your phone/)).toBeInTheDocument();
});

it("says when the link has expired", () => {
  show("iPhone", "?error=TOKEN_EXPIRED");
  expect(screen.getByText(/link expired/)).toBeInTheDocument();
  expect(openLink()).toBe("rlo://sign-in");
});
