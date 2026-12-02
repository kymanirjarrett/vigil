import { describe, it, expect, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import axios from "axios";
import JobRunsPanel from "./JobRunsPanel";

const run = (id, status, seconds) => ({
  run_id: id, status, started_on: "2026-12-01T10:00:00+00:00", execution_time: seconds,
  dpu_seconds: seconds, error_message: null,
});

describe("JobRunsPanel", () => {
  it("marks the runs the anomaly rules flagged, and encodes the job name", async () => {
    axios.get.mockImplementation((url) => Promise.resolve({
      data: url.endsWith("/anomalies")
        ? { anomalies: [{ run_id: "jr_spike", type: "DURATION_SPIKE" }] }
        : { runs: [run("jr_new", "SUCCEEDED", 800), run("jr_spike", "SUCCEEDED", 5200), run("jr_old", "FAILED", 60)] },
    }));
    render(<JobRunsPanel jobName="nightly etl/v2" onClose={vi.fn()} />);

    const spikeRow = (await screen.findByText(/^jr_spike/)).closest("tr");
    expect(within(spikeRow).getByText("Flagged")).toBeInTheDocument();
    expect(screen.getAllByText("Flagged")).toHaveLength(1);
    expect(axios.get).toHaveBeenCalledWith(expect.stringContaining("/glue/jobs/nightly%20etl%2Fv2/runs"));
    expect(screen.getByText("800s", { selector: ".meta-value" })).toBeInTheDocument(); // median, not the spike-inflated mean
  });
});
