import { useEffect, useState } from "react";
import axios from "axios";
import { API } from "../api";
import Sparkline from "./Sparkline";

export default function JobsTable({ onSelectJob, selectedJob, health = {} }) {
  const [jobs, setJobs]         = useState([]);
  const [loading, setLoading]   = useState(true);
  const [error, setError]       = useState(null);
  const [slowStart, setSlowStart] = useState(false);

  const loadJobs = async () => {
    try {
      const res = await axios.get(`${API}/api/v1/glue/jobs`);
      return res.data.jobs;
    } catch {
      throw new Error("Failed to load jobs. Is the backend running?");
    }
  };

  const fetchJobs = async () => {
    setLoading(true);
    setError(null);

    try {
      const jobsData = await loadJobs();
      setJobs(jobsData);
    } catch {
      setError("Failed to load jobs. Is the backend running?");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    const slowTimer = setTimeout(() => {
      if (!cancelled) setSlowStart(true);
    }, 3000);

    const run = async () => {
      try {
        const jobsData = await loadJobs();
        if (!cancelled) setJobs(jobsData);
      } catch {
        if (!cancelled) setError("Failed to load jobs. Is the backend running?");
      } finally {
        clearTimeout(slowTimer);
        if (!cancelled) {
          setLoading(false);
          setSlowStart(false);
        }
      }
    };

    run();

    return () => {
      cancelled = true;
      clearTimeout(slowTimer);
    };
  }, []);

  return (
    <div className="panel">
      <div className="panel-header">
        <span className="panel-title">Glue Jobs — {jobs.length} found</span>
        <button className="btn" onClick={fetchJobs}>
          ↻ Refresh
        </button>
      </div>

      <div className="table-wrap">
        {loading && (
          <div className="state-msg">
            {slowStart
              ? "Waking up the server — this can take up to 30s on first load..."
              : "Loading jobs..."}
          </div>
        )}
        {error && (
          <div className="state-msg" style={{ color: "var(--danger)" }}>
            {error}
          </div>
        )}
        {!loading && !error && jobs.length === 0 && (
          <div className="state-msg">No Glue jobs found in us-east-2.</div>
        )}
        {!loading && !error && jobs.length > 0 && (
          <table>
            <thead>
              <tr>
                <th>Job Name</th>
                <th>Health</th>
                <th>Last 7 Runs</th>
                <th>Glue Version</th>
                <th>Worker Type</th>
                <th>Last Modified</th>
                <th>Action</th>
              </tr>
            </thead>
            <tbody>
              {jobs.map((job) => (
                <tr
                  key={job.name}
                  className={selectedJob === job.name ? "selected" : ""}
                  onClick={() => onSelectJob(job.name)}
                >
                  <td>{job.name}</td>
                  <td>
                    {health[job.name] ? (
                      <span className={`health-score health-${health[job.name].health_band}`}>
                        {health[job.name].health_score}
                      </span>
                    ) : "—"}
                  </td>
                  <td>
                    <Sparkline
                      values={health[job.name]?.sparkline}
                      band={health[job.name]?.health_band}
                    />
                  </td>
                  <td>{job.glue_version}</td>
                  <td>{job.worker_type}</td>
                  <td>
                    {job.last_modified
                      ? new Date(job.last_modified).toLocaleString()
                      : "—"}
                  </td>
                  <td>
                    <span
                      style={{ fontSize: "0.7rem", color: "var(--accent)" }}
                    >
                      View runs →
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
