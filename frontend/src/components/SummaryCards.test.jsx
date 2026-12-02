import { describe, it, expect, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import { MemoryRouter, Routes, Route } from "react-router-dom";
import axios from "axios";
import AppShell from "./AppShell";
import DashboardView from "./DashboardView";
import SummaryCards from "./SummaryCards";
import { serveSeed, seedResponses, GUEST_LOGIN } from "../test/mockAxios";

const summary = seedResponses["/api/v1/glue/summary"];

const card = (label) => screen.getByText(label, { selector: ".summary-card-label" }).closest(".summary-card");

describe("SummaryCards", () => {
  it("shows the totals, with runs over the last 24 hours", () => {
    render(<SummaryCards summary={summary} />);
    expect(within(card("Jobs")).getByText(String(summary.totals.jobs))).toBeInTheDocument();
    expect(within(card("Runs in the last 24h")).getByText(String(summary.totals.runs_last_24h))).toBeInTheDocument();
    expect(within(card("Active anomalies")).getByText(String(summary.totals.active_anomalies)))
      .toHaveClass("health-red");
    expect(within(card("Last alert sent")).getByText("None yet")).toBeInTheDocument();
    expect(screen.queryByText(/today/i)).toBeNull();
  });

  it("shows the last alert as a relative time, with the job and exact time below", () => {
    const sentAt = new Date(Date.now() - 8 * 60 * 1000).toISOString();
    const withAlert = {
      ...summary,
      totals: { ...summary.totals, last_alert: { job_name: "customer-data-pipeline", sent_at: sentAt } },
    };
    render(<SummaryCards summary={withAlert} />);
    const lastAlert = within(card("Last alert sent"));
    expect(lastAlert.getByText("8 minutes ago")).toBeInTheDocument();
    expect(lastAlert.getByText(/^customer-data-pipeline · /)).toBeInTheDocument();
  });

  it("shows a skeleton of the cards while loading, announced to screen readers", () => {
    render(<SummaryCards summary={null} />);
    expect(screen.getByRole("status")).toHaveTextContent("Loading summary");
    expect(document.querySelectorAll(".summary-card .skeleton").length).toBe(8);
  });

  it("shows a skeleton of the cards while loading, announced to screen readers", () => {
    render(<SummaryCards summary={null} />);
    expect(screen.getByRole("status")).toHaveTextContent("Loading summary");
    expect(document.querySelectorAll(".summary-card .skeleton").length).toBe(8);
  });

  it("reports a failed load", () => {
    const onRetry = vi.fn();
    render(<SummaryCards error onRetry={onRetry} />);
    expect(screen.getByText(/Couldn't load the summary/)).toBeInTheDocument();
    screen.getByRole("button", { name: "Try again" }).click();
    expect(onRetry).toHaveBeenCalled();
  });
});

describe("Dashboard health column", () => {
  it("colors each job by health band and draws its sparkline", async () => {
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

    const table = await screen.findByRole("region", { name: /^Jobs/ });
    await within(table).findByRole("button", { name: summary.jobs[0].name });
    for (const job of summary.jobs) {
      const row = within(table).getByRole("button", { name: job.name }).closest("tr");
      expect(await within(row).findByText(String(job.health_score))).toHaveClass(`health-${job.health_band}`);
      expect(within(row).getByRole("img", { name: /^Last 7 run durations/ })).toBeInTheDocument();
    }
  });
});
