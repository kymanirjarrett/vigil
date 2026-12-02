import { describe, it, expect } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import axios from "axios";
import TrendChart from "./TrendChart";
import { serveSeed } from "../test/mockAxios";

const trendCalls = () => axios.get.mock.calls.filter(([url]) => url.endsWith("/api/v1/glue/trends"));

describe("TrendChart", () => {
  it("loads 7 days by default and switches to 30", async () => {
    serveSeed(axios);
    render(<TrendChart />);

    expect(await screen.findByRole("heading", { name: "Trends, last 7 days" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "7d" })).toHaveAttribute("aria-pressed", "true");
    expect(trendCalls().at(-1)[1]).toEqual({ params: { days: 7 } });

    await userEvent.click(screen.getByRole("button", { name: "30d" }));
    expect(screen.getByRole("heading", { name: "Trends, last 30 days" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "30d" })).toHaveAttribute("aria-pressed", "true");
    expect(trendCalls().at(-1)[1]).toEqual({ params: { days: 30 } });
  });

  it("reports a failed load", async () => {
    axios.get.mockRejectedValue(new Error("down"));
    render(<TrendChart />);
    expect(await screen.findByText(/Couldn't load trends/)).toBeInTheDocument();
    const calls = trendCalls().length;
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(trendCalls().length).toBe(calls + 1);
  });
});
