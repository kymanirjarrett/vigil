import { useEffect, useState } from "react";
import axios from "axios";
import { API } from "../api";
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
const TICK = { fill: "var(--muted)", fontSize: 10 };
const activeStyle = { borderColor: "var(--accent)", color: "var(--accent)" };

/** Daily average run duration per job, with anomaly and alert counts, from GET /api/v1/glue/trends. */
export default function TrendChart() {
  const [days, setDays] = useState(7);
  const [result, setResult] = useState(null); // { days, data } or { days, error }

  useEffect(() => {
    let cancelled = false;
    axios.get(`${API}/api/v1/glue/trends`, { params: { days } })
      .then(res => { if (!cancelled) setResult({ days, data: res.data }); })
      .catch(() => { if (!cancelled) setResult({ days, error: true }); });
    return () => { cancelled = true; };
  }, [days]);

  const current = result?.days === days ? result : null;
  const trends = current?.data;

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
          <div className="state-msg" style={{ color: "var(--danger)" }}>Failed to load trends.</div>
        )}
        {!current && <div className="state-msg">Loading trends...</div>}
        {trends && (
          <ResponsiveContainer width="100%" height={240}>
            <ComposedChart data={trends.series} style={CHART_STYLE}>
              <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
              <XAxis dataKey="date" tick={TICK} tickLine={false} tickFormatter={d => d.slice(5)} />
              <YAxis yAxisId="seconds" tick={TICK} tickLine={false} axisLine={false} unit="s" />
              <YAxis yAxisId="count" orientation="right" tick={TICK} tickLine={false} axisLine={false}
                allowDecimals={false} />
              <Tooltip contentStyle={TOOLTIP_STYLE} />
              <Legend wrapperStyle={{ fontSize: "var(--fs-sm)", paddingTop: "var(--space-2)" }} />
              <Bar yAxisId="count" dataKey="anomalies" name="Anomalies" fill="var(--danger)" barSize={6} />
              <Bar yAxisId="count" dataKey="alerts" name="Alerts sent" fill="rgba(var(--slate-rgb), 0.8)" barSize={6} />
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
        )}
      </div>
    </div>
  );
}
