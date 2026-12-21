import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach, vi } from "vitest";

// Testing Library only auto-cleans when test globals are enabled; we keep them off.
afterEach(cleanup);

// The real client's session store cleans up on a timer a second after its last use, which can be
// after the test file's window is gone and fail the run. Tests get a signed-out session instead.
vi.mock("better-auth/react", () => ({
  createAuthClient: () => ({ useSession: () => ({ data: null, isPending: false }) }),
}));

// jsdom has <dialog> but not its modal methods.
if (typeof HTMLDialogElement !== "undefined" && !HTMLDialogElement.prototype.showModal) {
  HTMLDialogElement.prototype.showModal = function (this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close = function (this: HTMLDialogElement) {
    this.open = false;
    this.dispatchEvent(new Event("close"));
  };
}
