import { useEffect, useState } from "react";
import axios from "axios";
import { API } from "../api";
import Tooltip from "./Tooltip";
import Icon from "./Icon";
import { TableSkeleton } from "./Skeleton";

const TABS = { ANOMALIES: "anomalies", ALERTS: "alerts" };

const SEVERITY_STYLE = {
  critical: { background: "rgba(var(--danger-rgb), 0.15)", color: "var(--danger)" },
  warning: { background: "rgba(var(--warn-rgb), 0.15)", color: "var(--warn)" },
};

function deliveryStyle(alert) {
  if (alert.simulated) return { background: "rgba(var(--slate-rgb), 0.12)", color: "var(--muted)" };
  if (alert.sendgrid_status === 202) return { background: "rgba(var(--accent-rgb), 0.1)", color: "var(--accent)" };
  return { background: "rgba(var(--danger-rgb), 0.12)", color: "var(--danger)" };
}

export default function HistoryPanel() {
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState(TABS.ANOMALIES);
  const [anomalies, setAnomalies] = useState([]);
  const [alerts, setAlerts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const fetchHistory = async (activeTab) => {
    try {
      if (activeTab === TABS.ANOMALIES) {
        const res = await axios.get(`${API}/api/v1/history/anomalies`);
        return { anomalies: res.data.anomalies };
      } else {
        const res = await axios.get(`${API}/api/v1/history/alerts`);
        return { alerts: res.data.alerts };
      }
    } catch {
      throw new Error("Failed to load history.");
    }
  };

  useEffect(() => {
    let cancelled = false;

    const load = async () => {
      try {
        const data = await fetchHistory(tab);
        if (cancelled) return;

        if (data.anomalies) {
          setAnomalies(data.anomalies);
        }

        if (data.alerts) {
          setAlerts(data.alerts);
        }
      } catch {
        if (!cancelled) {
          setError("Failed to load history.");
        }
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    load();

    return () => {
      cancelled = true;
    };
  }, [tab]);

  const handleTabChange = (nextTab) => {
    setError(null);
    setLoading(true);
    setTab(nextTab);
  };

  const handleRefresh = () => {
    setError(null);
    setLoading(true);
    void (async () => {
      try {
        const data = await fetchHistory(tab);

        if (data.anomalies) {
          setAnomalies(data.anomalies);
        }

        if (data.alerts) {
          setAlerts(data.alerts);
        }
      } catch {
        setError("Failed to load history.");
      } finally {
        setLoading(false);
      }
    })();
  };

  return (
    <section className="panel" aria-labelledby="history-title">
      <div className="panel-header">
        {/* History is reference material, so it starts folded; the toggle is the heading. */}
        <h2 className="panel-title" id="history-title">
          <button
            type="button"
            className="disclosure"
            aria-expanded={open}
            aria-controls="history-body"
            onClick={() => setOpen(o => !o)}
          >
            <Icon name="chevronRight" size={16} className="disclosure-icon" />
            Event history
          </button>
        </h2>
        {open && (
          <div style={{ display: "flex", gap: "var(--space-2)", alignItems: "center" }}>
            <button className="btn" aria-pressed={tab === TABS.ANOMALIES} onClick={() => handleTabChange(TABS.ANOMALIES)}>
              Anomalies
            </button>
            <button className="btn" aria-pressed={tab === TABS.ALERTS} onClick={() => handleTabChange(TABS.ALERTS)}>
              Alerts sent
            </button>
            <Tooltip label="Refresh history" placement="bottom">
              <button className="btn btn-icon" onClick={handleRefresh} aria-label="Refresh history">
                <Icon name="refresh" size={16} />
              </button>
            </Tooltip>
          </div>
        )}
      </div>

      <div className="table-wrap" id="history-body" hidden={!open}>
        {loading && <TableSkeleton label="Loading history" rows={5} cols={5} />}
        {error && (
          <div className="state-msg" style={{ color: "var(--danger)" }}>
            {error}
          </div>
        )}

        {!loading &&
          !error &&
          tab === TABS.ANOMALIES &&
          (anomalies.length === 0 ? (
            <div className="state-msg">No anomaly events recorded yet.</div>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Detected At</th>
                  <th>Job</th>
                  <th>Run ID</th>
                  <th>Type</th>
                  <th>Severity</th>
                  <th>Message</th>
                </tr>
              </thead>
              <tbody>
                {anomalies.map((a) => {
                  const sev =
                    SEVERITY_STYLE[a.severity] ?? SEVERITY_STYLE.warning;
                  return (
                    <tr key={a.id} style={{ cursor: "default" }}>
                      <td
                        style={{ color: "var(--muted)", fontSize: "var(--fs-sm)" }}
                      >
                        {a.detected_at
                          ? new Date(a.detected_at).toLocaleString()
                          : "—"}
                      </td>
                      <td style={{ color: "var(--accent)" }}>{a.job_name}</td>
                      <td
                        style={{
                          color: "var(--muted)",
                          fontSize: "var(--fs-sm)",
                          fontFamily: "var(--font-mono)",
                        }}
                      >
                        {a.run_id?.slice(0, 18)}…
                      </td>
                      <td>
                        <span
                          style={{
                            fontSize: "var(--fs-2xs)",
                            padding: "2px 7px",
                            borderRadius: "3px",
                            fontWeight: 500,
                            ...sev,
                          }}
                        >
                          {a.type.replace("_", " ")}
                        </span>
                      </td>
                      <td>
                        <span
                          style={{
                            fontSize: "var(--fs-sm)",
                            fontWeight: 600,
                            ...sev,
                          }}
                        >
                          {a.severity?.toUpperCase()}
                        </span>
                      </td>
                      <td
                        style={{
                          fontSize: "0.75rem",
                          maxWidth: 260,
                          overflow: "hidden",
                          textOverflow: "ellipsis",
                          whiteSpace: "nowrap",
                        }}
                      >
                        {a.message}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ))}

        {!loading &&
          !error &&
          tab === TABS.ALERTS &&
          (alerts.length === 0 ? (
            <div className="state-msg">No alert sends recorded yet.</div>
          ) : (
            <table>
              <thead>
                <tr>
                  <th>Sent At</th>
                  <th>Recipient</th>
                  <th>Job</th>
                  <th>Anomalies</th>
                  <th>Delivery</th>
                </tr>
              </thead>
              <tbody>
                {alerts.map((a) => (
                  <tr key={a.id} style={{ cursor: "default" }}>
                    <td style={{ color: "var(--muted)", fontSize: "var(--fs-sm)" }}>
                      {a.sent_at ? new Date(a.sent_at).toLocaleString() : "—"}
                    </td>
                    <td style={{ fontSize: "0.75rem" }}>{a.recipient}</td>
                    <td style={{ color: "var(--accent)" }}>{a.job_name}</td>
                    <td style={{ color: "var(--warn)" }}>{a.anomaly_count}</td>
                    <td>
                      <span
                        style={{
                          fontSize: "var(--fs-xs)",
                          padding: "2px 8px",
                          borderRadius: "3px",
                          ...deliveryStyle(a),
                        }}
                      >
                        {a.simulated ? "simulated" : (a.sendgrid_status ?? "—")}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          ))}
      </div>
    </section>
  );
}
