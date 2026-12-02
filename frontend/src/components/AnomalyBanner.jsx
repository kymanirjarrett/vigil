import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import axios from "axios";
import { API } from "../api";
import Icon from "./Icon";
import Tooltip from "./Tooltip";
import { Skeleton } from "./Skeleton";

const TYPE_LABEL = {
  DURATION_SPIKE: "Duration spike",
  CONSECUTIVE_FAILURES: "Consecutive failures",
};

export default function AnomalyBanner() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [dismissed, setDismissed] = useState([]);
  const [error, setError] = useState(false);

  // Loading only reads; Re-scan also records what it finds in the history.
  const loadAnomalies = async (record = false) => {
    try {
      const res = record
        ? await axios.post(`${API}/api/v1/anomalies/scan`)
        : await axios.get(`${API}/api/v1/anomalies/summary`);
      return res.data;
    } catch (e) {
      console.error("Anomaly fetch failed", e);
      throw e;
    }
  };

  const fetchAnomalies = async () => {
    setLoading(true);
    setError(false);
    try {
      setData(await loadAnomalies(true));
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let cancelled = false;

    const run = async () => {
      try {
        const summary = await loadAnomalies();
        if (!cancelled) {
          setData(summary);
        }
      } catch {
        if (!cancelled) setError(true);
      } finally {
        if (!cancelled) {
          setLoading(false);
        }
      }
    };

    run();

    return () => {
      cancelled = true;
    };
  }, []);

  if (error) {
    return (
      <p className="anomaly-error" role="status">
        Could not check for anomalies.{" "}
        <button className="btn" onClick={fetchAnomalies}>Try again</button>
      </p>
    );
  }
  // Reserve the banner's space while checking, so the page doesn't jump when it appears.
  if (loading || !data) {
    return (
      <div className="anomalies" role="status">
        <span className="visually-hidden">Checking for anomalies</span>
        <Skeleton width="40%" height={24} />
        <Skeleton height={64} className="skeleton-gap" />
      </div>
    );
  }

  const visible = data.anomalies.filter((a) => !dismissed.includes(a.run_id));
  if (visible.length === 0) return null;

  return (
    <section className="anomalies" aria-labelledby="anomalies-title">
      <div className="anomalies-header">
        <h2 id="anomalies-title" className="anomalies-title">
          {visible.length} {visible.length === 1 ? "anomaly needs" : "anomalies need"} attention
        </h2>
        <button className="btn" onClick={fetchAnomalies}>
          <Icon name="refresh" size={14} /> Re-scan
        </button>
      </div>

      <ul className="anomalies-list">
        {visible.map((a) => (
          <li key={a.run_id} className={`anomaly anomaly-${a.severity === "critical" ? "critical" : "warning"}`}>
            <div className="anomaly-body">
              <p className="anomaly-meta">
                <span className="anomaly-tag">{TYPE_LABEL[a.type] ?? a.type}</span>
                {a.job_name && (
                  <Link className="anomaly-job" to={`?job=${encodeURIComponent(a.job_name)}`}>{a.job_name}</Link>
                )}
              </p>
              <p className="anomaly-message">{a.message}</p>
              {a.started_on && (
                <p className="anomaly-time">{new Date(a.started_on).toLocaleString()}</p>
              )}
            </div>
            <Tooltip label="Dismiss until the next scan" placement="bottom">
              <button
                className="btn btn-icon btn-quiet"
                onClick={() => setDismissed((d) => [...d, a.run_id])}
                aria-label={`Dismiss ${TYPE_LABEL[a.type] ?? a.type} on ${a.job_name}`}
              >
                <Icon name="close" size={16} />
              </button>
            </Tooltip>
          </li>
        ))}
      </ul>
    </section>
  );
}
