import { useEffect, useState } from "react";
import axios from "axios";
import { API } from "../api";
import Sparkline from "./Sparkline";
import Icon from "./Icon";
import Tooltip from "./Tooltip";
import { TableSkeleton } from "./Skeleton";

export default function JobsTable({ onSelectJob, selectedJob, health = {}, onLoaded }) {
  const [jobs, setJobs]         = useState([]);
  const [loading, setLoading]   = useState(true);
  const [error, setError]       = useState(null);
  const [slowStart, setSlowStart] = useState(false);

  const loadJobs = async () => {
    try {
      const res = await axios.get(`${API}/api/v1/glue/jobs`);
      return res.data.jobs;
    } catch {
      throw new Error("Couldn't load jobs.");
    }
  };

  const fetchJobs = async () => {
    setLoading(true);
    setError(null);

    try {
      const jobsData = await loadJobs();
      setJobs(jobsData);
      onLoaded?.(jobsData);
    } catch {
      setError("Couldn't load jobs. The server may be waking up.");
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
        if (!cancelled) { setJobs(jobsData); onLoaded?.(jobsData); }
      } catch {
        if (!cancelled) setError("Couldn't load jobs. The server may be waking up.");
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
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <section className="panel" aria-labelledby="jobs-title">
      <div className="panel-header">
        <h2 className="panel-title" id="jobs-title">
          Jobs <span className="panel-count">{jobs.length}</span>
        </h2>
        <Tooltip label="Refresh jobs" placement="bottom">
          <button className="btn btn-icon" onClick={fetchJobs} aria-label="Refresh jobs">
            <Icon name="refresh" size={16} />
          </button>
        </Tooltip>
      </div>

      <div className="table-wrap">
        {loading && (
          <>
            <TableSkeleton label="Loading jobs" rows={4} cols={4} />
            {slowStart && (
              <p className="state-msg">Waking up the server. The first load can take up to 30 seconds.</p>
            )}
          </>
        )}
        {error && (
          <div className="state-msg state-error">
            {error}
            <button className="btn" onClick={fetchJobs}>Try again</button>
          </div>
        )}
        {!loading && !error && jobs.length === 0 && (
          <div className="state-msg">No Glue jobs found.</div>
        )}
        {!loading && !error && jobs.length > 0 && (
          <table>
            <thead>
              <tr>
                <th scope="col">Job</th>
                <th scope="col">Last run</th>
                <th scope="col">Health</th>
                <th scope="col">Last 7 runs</th>
              </tr>
            </thead>
            <tbody>
              {jobs.map((job) => {
                const h = health[job.name];
                const selected = selectedJob === job.name;
                return (
                  <tr
                    key={job.name}
                    className={selected ? "selected" : ""}
                    onClick={() => onSelectJob(job.name)}
                  >
                    <td>
                      {/* The button is the keyboard and screen-reader way in; the row click is a mouse shortcut. */}
                      <button
                        type="button"
                        className="row-select"
                        data-job={job.name}
                        aria-pressed={selected}
                        onClick={(e) => { e.stopPropagation(); onSelectJob(job.name); }}
                      >
                        {job.name}
                      </button>
                    </td>
                    <td>
                      {h?.last_status
                        ? <span className={`badge ${h.last_status.toLowerCase()}`}><span className="badge-dot" />{h.last_status}</span>
                        : "—"}
                    </td>
                    <td>
                      {h ? (
                        <span className={`health-score health-${h.health_band}`}>{h.health_score}</span>
                      ) : "—"}
                    </td>
                    <td>
                      <Sparkline values={h?.sparkline} band={h?.health_band} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </section>
  );
}
