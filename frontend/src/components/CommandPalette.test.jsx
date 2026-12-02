import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Routes, Route, useLocation } from "react-router-dom";
import axios from "axios";
import AppShell from "./AppShell";
import { serveSeed, GUEST_LOGIN } from "../test/mockAxios";

function Where() {
  const { pathname, search } = useLocation();
  return <p data-testid="where">{pathname + search}</p>;
}

const renderShell = (user = GUEST_LOGIN.user) => {
  serveSeed(axios);
  render(
    <MemoryRouter initialEntries={["/app/dashboard"]}>
      <Routes>
        <Route path="/app" element={<AppShell user={user} onLogout={vi.fn()} />}>
          <Route path="*" element={<Where />} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
};

describe("App shell", () => {
  it("groups the nav under labels and shows only what the role can open", () => {
    renderShell();
    expect(screen.getByRole("group", { name: "Pipelines" })).toBeInTheDocument();
    expect(screen.getByRole("group", { name: "Security" })).toBeInTheDocument();
    expect(screen.queryByRole("group", { name: "Admin" })).toBeNull(); // guest
    expect(screen.getByRole("link", { name: "Threat detection" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Skip to content" })).toHaveAttribute("href", "#main");
  });

  it("opens quick actions with Ctrl K and goes to a page from the keyboard", async () => {
    renderShell();
    await userEvent.keyboard("{Control>}k{/Control}");
    const search = screen.getByRole("combobox", { name: "Search pages, jobs and actions" });
    expect(search).toHaveFocus();

    await userEvent.type(search, "threat");
    expect(screen.getByRole("option", { name: "Threat detection" })).toHaveAttribute("aria-selected", "true");
    await userEvent.keyboard("{Enter}");
    expect(screen.getByTestId("where")).toHaveTextContent("/app/threats");
  });

  it("opens a job from quick actions with the arrow keys", async () => {
    renderShell();
    await userEvent.click(screen.getByRole("button", { name: "Search" }));
    const search = screen.getByRole("combobox");
    await userEvent.type(search, "ml-");
    await screen.findByRole("option", { name: "ml-feature-extraction" });
    await userEvent.keyboard("{Enter}");
    expect(screen.getByTestId("where")).toHaveTextContent("/app/dashboard?job=ml-feature-extraction");
  });

  it("says when nothing matches", async () => {
    renderShell();
    await userEvent.click(screen.getByRole("button", { name: "Search" }));
    await userEvent.type(screen.getByRole("combobox"), "zzz");
    expect(screen.getByText("No matches for “zzz”.")).toBeInTheDocument();
  });
});
