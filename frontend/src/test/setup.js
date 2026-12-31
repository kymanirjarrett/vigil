import "@testing-library/jest-dom/vitest";
import { afterEach, vi } from "vitest";
import { cleanup, configure } from "@testing-library/react";

// Pages are lazy-loaded, so the first test in a file can wait on slow module
// loads when the machine is busy. The default is 1 second.
configure({ asyncUtilTimeout: 10_000 });

// No test talks to a real server: axios is a mock everywhere.
vi.mock("axios", async () => (await import("./mockAxios")).axiosMock());

afterEach(() => {
  cleanup();
  localStorage.clear();
  vi.clearAllMocks();
});

// jsdom has no <dialog> modal support yet; enough of it for the Cmd K palette.
if (typeof HTMLDialogElement !== "undefined" && !HTMLDialogElement.prototype.showModal) {
  HTMLDialogElement.prototype.showModal = function () { this.setAttribute("open", ""); };
  HTMLDialogElement.prototype.close = function () {
    this.removeAttribute("open");
    this.dispatchEvent(new Event("close"));
  };
}
