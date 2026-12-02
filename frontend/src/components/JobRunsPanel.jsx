import { useEffect, useState } from "react";
import axios from "axios";
import { API } from "../api";
import Icon from "./Icon";
import HintTooltip from "./Tooltip";
import { TableSkeleton } from "./Skeleton";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  Cell,
} from "recharts";

const STATUS_COLOR = {
  SUCCEEDED: "var(--accent)",
  RUNNING: "var(--info)",
  FAILED: "var(--danger)",
  STOPPED: "var(--muted)",
};

function StatusBadge({ status }) {
  const cls = status?.toLowerCase() ?? "stopped";
  return (
    <span className={`badge ${cls}`}>
      <span className="badge-dot" />
      {status ?? "UNKNOWN"}
    </span>
  );
}

const CustomTooltip = ({ active, payload }) => {
  if (!active || !payload?.length) return null;
  const d = payload[0].payload;
  return (
    <div
      style={{
        background: "var(--surface)",
        border: "1px solid var(--border2)",
        padding: "10px 14px",
        borderRadius: 4,
        fontSize: "0.75rem",
      }}
    >
      <div style={{ color: "var(--muted)", marginBottom: 4 }}>
        Run ID: {d.run_id?.slice(0, 16)}…
      </div>
      <div>
        Status:{" "}
        <span style={{ color: STATUS_COLOR[d.status] ?? "var(--muted)" }}>
          {d.status}
        </span>
      </div>
      <div>
        Duration:{" "}
        <span style={{ color: "var(--text)" }}>{d.execution_time}s</span>
      </div>
    </div>
  );
};

export default function JobRunsPanel({ jobName, onClose }) {
  // Results are keyed by job, so a fast job switch never shows the previous job's runs.
  const [result, setResult] = useState(null); // { job, runs, flagged } or { job, error }
  const [showAll, setShowAll] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const job = encodeURIComponent(jobName);
    Promise.all([
      axios.get(`${API}/api/v1/glue/jobs/${job}/runs`),
      axios.get(`${API}/api/v1/anomalies/jobs/${job}/anomalies`).catch(() => null),
    ])
      .then(([runsRes, anomaliesRes]) => {
        if (cancelled) return;
        setResult({
          job: jobName,
          runs: runsRes.data.runs,
          // run_ids the anomaly rules flagged
          flagged: new Set((anomaliesRes?.data.anomalies ?? []).map(a => a.run_id)),
        });
      })
      .catch(() => { if (!cancelled) setResult({ job: jobName, error: "Could not load run history." }); });
    return () => { cancelled = true; };
  }, [jobName]);

  const current = result?.job === jobName ? result : null;
  const loading = !current;
  const error = current?.error ?? null;
  const runs = current?.runs ?? [];
  const flagged = current?.flagged ?? new Set();

  const succeeded = runs.filter((r) => r.status === "SUCCEEDED").length;
  const failed = runs.filter((r) => r.status === "FAILED").length;
  // Median, so one spike doesn't drag the typical duration with it.
  const durations = runs.filter(r => r.execution_time).map(r => r.execution_time).sort((a, b) => a - b);
  const medianTime = durations.length ? durations[Math.floor(durations.length / 2)] : 0;
  const chartRuns = [...runs].reverse(); // oldest first, left to right
  const barColor = (r) => flagged.has(r.run_id) ? "var(--warn)" : STATUS_COLOR[r.status] ?? "var(--muted)";

  return (
    <div className="panel">
      <div className="panel-header">
        <h3 className="panel-title">Run history</h3>
        <HintTooltip label="Close job details (Esc)" placement="bottom">
          <button className="btn btn-icon" onClick={onClose} aria-label="Close job details">
            <Icon name="close" size={16} />
          </button>
        </HintTooltip>
      </div>

      {/* Stats row */}
      {!loading && !error && (
        <div className="runs-meta">
          <div className="meta-item">
            <span className="meta-label">Total Runs</span>
            <span className="meta-value">{runs.length}</span>
          </div>
          <div className="meta-item">
            <span className="meta-label">Succeeded</span>
            <span className="meta-value" style={{ color: "var(--accent)" }}>
              {succeeded}
            </span>
          </div>
          <div className="meta-item">
            <span className="meta-label">Failed</span>
            <span className="meta-value" style={{ color: "var(--danger)" }}>
              {failed}
            </span>
          </div>
          <div className="meta-item">
            <span className="meta-label">Median duration</span>
            <span className="meta-value">{medianTime}s</span>
          </div>
        </div>
      )}

      {/* Chart */}
      {!loading && !error && runs.length > 0 && (
        <div
          style={{
            padding: "var(--space-5)",
            borderBottom: "1px solid var(--border)",
          }}
        >
          <div
            style={{
              fontSize: "var(--fs-2xs)",
              color: "var(--muted)",
              marginBottom: "var(--space-3)",
              letterSpacing: "0.08em",
              textTransform: "uppercase",
            }}
          >
            Duration per run, in seconds
          </div>
          <div role="img" aria-label={`Duration per run, oldest to newest: ${runs.length} runs, median ${medianTime} seconds, ${flagged.size} flagged`}>
          <ResponsiveContainer width="100%" height={140}>
            <BarChart data={chartRuns} barSize={18} accessibilityLayer={false}>
              <XAxis dataKey="run_id" hide />
              <YAxis
                tick={{ fontSize: 12, fill: "var(--muted)" }}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip
                content={<CustomTooltip />}
                cursor={{ fill: "rgba(var(--white-rgb), 0.03)" }}
              />
              <Bar dataKey="execution_time" radius={[3, 3, 0, 0]}>
                {chartRuns.map((r) => (
                  <Cell key={r.run_id} fill={barColor(r)} />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
          </div>
        </div>
      )}

      {/* Runs table */}
      <div className="table-wrap">
        {loading && <TableSkeleton label="Loading runs" rows={6} cols={6} />}
        {error && (
          <div className="state-msg" style={{ color: "var(--danger)" }}>
            {error}
          </div>
        )}
        {!loading && !error && runs.length === 0 && (
          <div className="state-msg">No runs found for this job yet.</div>
        )}
        {!loading && !error && runs.length > 0 && (
          <table>
            <thead>
              <tr>
                <th>Run ID</th>
                <th>Status</th>
                <th>Started</th>
                <th>Duration</th>
                <th>DPU Seconds</th>
                <th>Error</th>
              </tr>
            </thead>
            <tbody>
              {(showAll ? runs : runs.slice(0, 5)).map((run) => (
                <tr key={run.run_id}>
                  <td
                    style={{
                      fontFamily: "var(--font-mono)",
                      fontSize: "var(--fs-sm)",
                      color: "var(--muted)",
                    }}
                  >
                    {run.run_id.slice(0, 20)}…
                  </td>
                  <td>
                    <StatusBadge status={run.status} />
                    {flagged.has(run.run_id) && <span className="badge-flag">Flagged</span>}
                  </td>
                  <td>
                    {run.started_on
                      ? new Date(run.started_on).toLocaleString()
                      : "—"}
                  </td>
                  <td>{run.execution_time ?? "—"}s</td>
                  <td>{run.dpu_seconds ?? "—"}</td>
                  <td
                    style={{
                      color: "var(--danger)",
                      fontSize: "var(--fs-sm)",
                      maxWidth: 200,
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    }}
                  >
                    {run.error_message ?? "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {!loading && !error && runs.length > 5 && (
          <div className="table-more">
            <button className="btn" onClick={() => setShowAll(v => !v)} aria-expanded={showAll}>
              {showAll ? "Show the latest 5" : `Show all ${runs.length} runs`}
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
