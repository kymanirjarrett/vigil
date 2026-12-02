import { describe, it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axios from "axios";
import AlertsPanel from "./AlertsPanel";

const JOB = "customer-data-pipeline";

describe("AlertsPanel", () => {
  it("lets the demo guest send a simulated alert to the demo inbox in one click", async () => {
    axios.post.mockResolvedValue({
      data: { sent: true, simulated: true, anomaly_count: 1, recipient: "oncall@example.com" },
    });
    const onSent = vi.fn();
    render(<AlertsPanel jobName={JOB} user={{ role: "guest" }} onSent={onSent} />);

    expect(screen.queryByLabelText("Recipient email")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "Scan and send alert" }));

    expect(axios.post).toHaveBeenCalledWith(expect.stringMatching(/\/api\/v1\/alerts\/trigger$/), {
      job_name: JOB, recipient_email: "oncall@example.com",
    });
    expect(screen.getByRole("status")).toHaveTextContent(/Simulated on sample data/);
    expect(onSent).toHaveBeenCalled(); // the dashboard refreshes "Last alert sent"
  });

  it("asks admins for a recipient, with a labelled field", async () => {
    render(<AlertsPanel jobName={JOB} user={{ role: "admin" }} />);
    const field = screen.getByLabelText("Recipient email");
    expect(screen.getByRole("button", { name: "Scan and send alert" })).toBeDisabled();
    await userEvent.type(field, "ops@example.com");
    expect(screen.getByRole("button", { name: "Scan and send alert" })).toBeEnabled();
  });

  it("explains read-only access to analysts", () => {
    render(<AlertsPanel jobName={JOB} user={{ role: "analyst" }} />);
    expect(screen.queryByRole("button", { name: "Scan and send alert" })).toBeNull();
    expect(screen.getByText(/can view alerts but not send them/)).toBeInTheDocument();
  });
});
