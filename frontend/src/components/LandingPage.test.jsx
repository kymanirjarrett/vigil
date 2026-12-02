import { describe, it, expect, vi } from "vitest";
import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import axios from "axios";
import LandingPage from "./LandingPage";
import { render as prerender } from "../entry-server";
import { GUEST_LOGIN } from "../test/mockAxios";

describe("LandingPage", () => {

  it("renders the hero and demo calls to action", () => {
    render(<MemoryRouter><LandingPage onLogin={vi.fn()} /></MemoryRouter>);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(/catch pipeline problems/i);
    expect(screen.getAllByRole("button", { name: /try the demo/i }).length).toBeGreaterThan(0);
    for (const link of screen.getAllByRole("link", { name: /log in/i })) {
      expect(link).toHaveAttribute("href", "/login");
    }
  });

  it("starts a guest session from Try the demo", async () => {
    axios.post.mockResolvedValue({ data: GUEST_LOGIN });
    const onLogin = vi.fn();
    render(<MemoryRouter><LandingPage onLogin={onLogin} /></MemoryRouter>);

    await userEvent.click(screen.getAllByRole("button", { name: /try the demo/i })[0]);

    expect(axios.post).toHaveBeenCalledWith(expect.stringMatching(/\/api\/v1\/auth\/guest$/));
    expect(onLogin).toHaveBeenCalledWith("access-123", GUEST_LOGIN.user, "refresh-456");
  });

  it("shows what it catches instead of coming-soon cards", () => {
    render(<MemoryRouter><LandingPage onLogin={vi.fn()} /></MemoryRouter>);
    expect(screen.queryByText(/coming soon/i)).toBeNull();
    for (const job of ["customer-data-pipeline", "ml-feature-extraction", "legacy-etl-migration"]) {
      expect(screen.getByRole("heading", { level: 3, name: job })).toBeInTheDocument();
    }
  });

  it("switches preview tabs by click and arrow keys", async () => {
    render(<MemoryRouter><LandingPage onLogin={vi.fn()} /></MemoryRouter>);
    const tab = (name) => screen.getByRole("tab", { name });
    expect(tab("Dashboard")).toHaveAttribute("aria-selected", "true");

    await userEvent.click(tab("Alerts"));
    expect(tab("Alerts")).toHaveAttribute("aria-selected", "true");
    expect(screen.getByRole("tabpanel")).toHaveAccessibleName("Alerts");

    await userEvent.keyboard("{ArrowRight}");
    expect(tab("Security")).toHaveFocus();
    expect(tab("Security")).toHaveAttribute("aria-selected", "true");
    await userEvent.keyboard("{ArrowRight}");
    expect(tab("Dashboard")).toHaveAttribute("aria-selected", "true");
  });

  it("prerenders the landing page to HTML for crawlers", () => {
    const html = prerender();
    expect(html).toContain("Catch pipeline problems");
    expect(html).toContain("before your users do.");
    expect(html).toContain('role="tablist"');
  });

  it("reveals sections as they scroll into view, and hides nothing without the observer", () => {
    const { unmount } = render(<MemoryRouter><LandingPage onLogin={vi.fn()} /></MemoryRouter>);
    expect(document.documentElement.dataset.motion).toBeUndefined(); // jsdom has no IntersectionObserver
    unmount();

    let callback;
    const observed = [];
    window.IntersectionObserver = class {
      constructor(cb) { callback = cb; }
      observe(el) { observed.push(el); }
      unobserve() {}
      disconnect() {}
    };
    try {
      render(<MemoryRouter><LandingPage onLogin={vi.fn()} /></MemoryRouter>);
      expect(document.documentElement.dataset.motion).toBe("on");
      expect(observed.length).toBeGreaterThan(0);
      act(() => callback([{ isIntersecting: true, target: observed[0] }]));
      expect(observed[0]).toHaveAttribute("data-revealed");
      expect(observed[1]).not.toHaveAttribute("data-revealed");
    } finally {
      delete window.IntersectionObserver;
    }
  });
});
