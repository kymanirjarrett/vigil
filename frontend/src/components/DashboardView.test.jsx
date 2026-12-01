import { describe, it, expect, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import axios from "axios";
import AppShell from "./AppShell";
import DashboardView from "./DashboardView";
import { serveSeed, seedResponses, GUEST_LOGIN } from "../test/mockAxios";

describe("Dashboard on seeded data", () => {
  it("lists every seed job and flags sample data", async () => {
    serveSeed(axios);
    render(
      <MemoryRouter initialEntries={["/app/dashboard"]}>
        <Routes>
          <Route path="/app" element={<AppShell user={GUEST_LOGIN.user} onLogout={vi.fn()} />}>
            <Route path="dashboard" element={<DashboardView />} />
          </Route>
        </Routes>
      </MemoryRouter>
    );

    const jobs = seedResponses["/api/v1/glue/jobs"].jobs;
    const table = await screen.findByRole("region", { name: `Jobs ${jobs.length}` });
    for (const job of jobs) {
      expect(await within(table).findByRole("button", { name: job.name })).toBeInTheDocument();
    }
    expect(await screen.findByText("Sample data")).toBeInTheDocument();
  });

  it("selects a job from the keyboard, shows its details, and Escape closes them", async () => {
    serveSeed(axios);
    render(
      <MemoryRouter initialEntries={["/app/dashboard"]}>
        <Routes>
          <Route path="/app" element={<AppShell user={GUEST_LOGIN.user} onLogout={vi.fn()} />}>
            <Route path="dashboard" element={<DashboardView />} />
          </Route>
        </Routes>
      </MemoryRouter>
    );
    const job = seedResponses["/api/v1/glue/jobs"].jobs[0].name;
    const row = await screen.findByRole("button", { name: job });
    row.focus();
    await userEvent.keyboard("{Enter}");

    const heading = await screen.findByRole("heading", { level: 2, name: job });
    expect(heading).toHaveFocus();
    expect(row).toHaveAttribute("aria-pressed", "true");

    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("heading", { level: 2, name: job })).toBeNull();
  });
});
