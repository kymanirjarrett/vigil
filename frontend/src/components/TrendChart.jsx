import { useEffect, useState } from "react";
import axios from "axios";
import { API } from "../api";
import { ChartSkeleton } from "./Skeleton";
import {
  ComposedChart, Line, Bar,
  XAxis, YAxis, CartesianGrid, Tooltip, Legend,
  ResponsiveContainer,
} from "recharts";

const WINDOWS = [7, 30];
const JOB_COLORS = ["var(--accent)", "var(--info)", "var(--warn)", "var(--text)"];
const CHART_STYLE = { background: "transparent", fontSize: "var(--fs-2xs)", fontFamily: "var(--font-mono)" };
const TOOLTIP_STYLE = {
  backgroundColor: "var(--surface)",
  border: "1px solid var(--border2)",
  borderRadius: 4,
  fontSize: "var(--fs-xs)",
  fontFamily: "var(--font-mono)",
};
const TICK = { fill: "var(--muted)", fontSize: 12 };
const activeStyle = { borderColor: "var(--accent)", color: "var(--accent)" };

/** Daily average run duration per job, with anomaly and alert counts, from GET /api/v1/glue/trends. */
export default function TrendChart() {
  const [days, setDays] = useState(7);
  const [result, setResult] = useState(null); // { days, data } or { days, error }

  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    let cancelled = false;
    axios.get(`${API}/api/v1/glue/trends`, { params: { days } })
      .then(res => { if (!cancelled) setResult({ days, data: res.data }); })
      .catch(() => { if (!cancelled) setResult({ days, error: true }); });
    return () => { cancelled = true; };
  }, [days, attempt]);

  const current = result?.days === days ? result : null; // null while loading or retrying
  const trends = current?.data;

  // One huge spike flattens every other line, so cap the axis near the 90th
  // percentile when the peak is far above it; the spike runs off the top.
  const values = (trends?.series ?? []).flatMap(d => Object.values(d.durations)).sort((a, b) => a - b);
  const p90 = values[Math.floor(0.9 * (values.length - 1))] ?? 0;
  const peak = values.at(-1) ?? 0;
  const cap = peak > p90 * 2 ? Math.ceil((p90 * 1.6) / 100) * 100 : null;
  const peakDay = trends?.series.find(d => Object.values(d.durations).includes(peak));

  return (
    <div className="panel">
      <div className="panel-header">
        <h2 className="panel-title">Trends, last {days} days</h2>
        <div style={{ display: "flex", gap: "var(--space-2)" }}>
          {WINDOWS.map(n => (
            <button
              key={n}
              className="btn"
              style={days === n ? activeStyle : {}}
              aria-pressed={days === n}
              onClick={() => setDays(n)}
            >
              {n}d
            </button>
          ))}
        </div>
      </div>
      <div style={{ padding: "var(--space-4) var(--space-2) var(--space-2)" }}>
        {current?.error && (
          <div className="state-msg state-error">
            Couldn't load trends. The server may be waking up.
            <button className="btn" onClick={() => { setResult(null); setAttempt(a => a + 1); }}>Try again</button>
          </div>
        )}
        {!current && <ChartSkeleton label="Loading trends" height={240} />}
        {trends && (
          <div role="img" aria-label={`Daily average run duration per job, last ${days} days${peakDay ? `; highest ${peak} seconds on ${peakDay.date}` : ""}`}>
          <ResponsiveContainer width="100%" height={240}>
            <ComposedChart data={trends.series} style={CHART_STYLE} accessibilityLayer={false}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
              <XAxis dataKey="date" tick={TICK} tickLine={false} tickFormatter={d => d.slice(5)} />
              <YAxis yAxisId="seconds" tick={TICK} tickLine={false} axisLine={false} unit="s"
                domain={cap ? [0, cap] : [0, "auto"]} allowDataOverflow={Boolean(cap)} />
              <YAxis yAxisId="count" orientation="right" tick={TICK} tickLine={false} axisLine={false}
                allowDecimals={false} />
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              <Legend wrapperStyle={{ fontSize: "var(--fs-sm)", paddingTop: "var(--space-2)" }} />
              <Bar yAxisId="count" dataKey="anomalies" name="Anomalies" fill="var(--danger)" barSize={6} />
              <Bar yAxisId="count" dataKey="alerts" name="Alerts sent" fill="var(--muted)" barSize={6} />
              {trends.jobs.map((job, i) => (
                <Line
                  key={job}
                  yAxisId="seconds"
                  type="monotone"
                  dataKey={d => d.durations[job]}
                  name={job}
                  stroke={JOB_COLORS[i % JOB_COLORS.length]}
                  strokeWidth={2}
                  dot={false}
                  unit="s"
                />
              ))}
            </ComposedChart>
          </ResponsiveContainer>
          </div>
        )}
        {trends && peakDay && (
          <p className="chart-note">
            Highest daily average: {peak}s on {peakDay.date}
            {cap && `. The axis stops at ${cap}s so the other days stay readable; hover a day for exact values.`}
          </p>
        )}
      </div>
    </div>
  );
}
