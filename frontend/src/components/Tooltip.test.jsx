import { describe, it, expect, vi, afterEach } from "vitest";
import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter } from "react-router-dom";
import axios from "axios";
import Tooltip from "./Tooltip";
import AppShell from "./AppShell";

const tooltip = () => screen.queryByRole("tooltip", { hidden: true });

const renderButton = (props = {}) => render(
  <Tooltip label="Collapse sidebar" {...props}>
    <button aria-label="Collapse sidebar">‹</button>
  </Tooltip>,
);

describe("Tooltip", () => {
  afterEach(() => vi.useRealTimers());

  it("shows on hover and is hidden from screen readers", async () => {
    renderButton();
    await userEvent.hover(screen.getByRole("button", { name: "Collapse sidebar" }));
    expect(tooltip()).toHaveTextContent("Collapse sidebar");
    expect(tooltip()).toHaveAttribute("aria-hidden", "true");
    expect(screen.queryByRole("tooltip")).toBeNull();
  });

  it("shows on keyboard focus and hides on blur", async () => {
    renderButton();
    await userEvent.tab();
    expect(tooltip()).toBeInTheDocument();
    await userEvent.tab();
    expect(tooltip()).toBeNull();
  });

  it("closes with Escape and keeps focus on the control", async () => {
    renderButton();
    await userEvent.tab();
    await userEvent.keyboard("{Escape}");
    expect(tooltip()).toBeNull();
    expect(screen.getByRole("button")).toHaveFocus();
  });

  it("stays open while the pointer moves onto it", () => {
    vi.useFakeTimers();
    renderButton();
    const button = screen.getByRole("button");
    fireEvent.mouseEnter(button);
    fireEvent.mouseLeave(button);
    fireEvent.mouseEnter(tooltip());
    act(() => vi.advanceTimersByTime(500));
    expect(tooltip()).toBeInTheDocument();

    fireEvent.mouseLeave(tooltip());
    act(() => vi.advanceTimersByTime(500));
    expect(tooltip()).toBeNull();
  });

  it("hides when the control is clicked", async () => {
    renderButton();
    await userEvent.click(screen.getByRole("button"));
    expect(tooltip()).toBeNull();
  });

  it("renders nothing extra when disabled", async () => {
    renderButton({ disabled: true });
    await userEvent.hover(screen.getByRole("button"));
    expect(tooltip()).toBeNull();
  });
});

describe("AppShell icon-only controls", () => {
  const renderShell = () => {
    axios.get.mockResolvedValue({ data: { data_source: "seed" } });
    render(
      <MemoryRouter>
        <AppShell user={{ email: "a@example.com", role: "admin" }} onLogout={vi.fn()} />
      </MemoryRouter>,
    );
  };

  it("keeps accessible names and shows tooltips once the sidebar is collapsed", async () => {
    renderShell();
    const dashboard = screen.getByRole("link", { name: "Dashboard" });
    await userEvent.hover(dashboard);
    expect(tooltip()).toBeNull(); // label is visible, so no tooltip

    await userEvent.click(screen.getByRole("button", { name: "Collapse sidebar" }));
    expect(screen.getByRole("button", { name: "Expand sidebar" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Dashboard" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sign out" })).toBeInTheDocument();

    await userEvent.hover(screen.getByRole("link", { name: "Dashboard" }));
    // The collapse button's tooltip may still be fading out, so look for ours by text.
    const tips = screen.getAllByRole("tooltip", { hidden: true }).map(t => t.textContent);
    expect(tips).toContain("Dashboard");
  });
});
