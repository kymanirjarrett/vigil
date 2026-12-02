import { describe, it, expect, vi } from "vitest";
import { act } from "@testing-library/react";
import { hydrateRoot } from "react-dom/client";
import { MemoryRouter } from "react-router-dom";
import { render as prerender } from "./entry-server";
import App from "./App.jsx";

describe("prerendered landing page", () => {
  it("hydrates with the real App without a mismatch", async () => {
    const container = document.createElement("div");
    container.innerHTML = prerender();
    document.body.appendChild(container);
    const onRecoverableError = vi.fn();

    await act(async () => {
      hydrateRoot(container, <MemoryRouter initialEntries={["/"]}><App /></MemoryRouter>, { onRecoverableError });
    });

    // A mismatch makes React throw the server HTML away and re-render it.
    expect(onRecoverableError).not.toHaveBeenCalled();
    container.remove();
  });
});
