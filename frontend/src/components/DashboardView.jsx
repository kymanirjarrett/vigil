import { useEffect, useEffectEvent, useRef, useState } from "react";
import { useOutletContext, useSearchParams } from "react-router-dom";
import axios from "axios";
import { API } from "../api";
import usePageTitle from "../usePageTitle";
import SummaryCards from "./SummaryCards";
import TrendChart from "./TrendChart";
import JobsTable from "./JobsTable";
import JobRunsPanel from "./JobRunsPanel";
import AnomalyBanner from "./AnomalyBanner";
import AlertsPanel from "./AlertsPanel";
import HistoryPanel from "./HistoryPanel";

// Page order follows the job: what is wrong now (anomalies, totals), which job
// (the table and its details), how it has been trending, then the history.
export default function DashboardView() {
  const { user } = useOutletContext();
  const [params, setParams] = useSearchParams();
  const selectedJob = params.get("job");
  const [jobs, setJobs] = useState([]);
  const [summary, setSummary] = useState(null);
  const [summaryError, setSummaryError] = useState(false);
  const detailHeading = useRef(null);
  usePageTitle(selectedJob ? `${selectedJob} · Pipeline health` : "Pipeline health");

  // One request feeds the cards and every row's sparkline (no request per job).
  // Re-run after an alert is sent, so "Last alert sent" is never stale.
  const [summaryVersion, setSummaryVersion] = useState(0);
  const refreshSummary = () => { setSummaryError(false); setSummaryVersion(v => v + 1); };
  useEffect(() => {
    let cancelled = false;
    axios.get(`${API}/api/v1/glue/summary`)
      .then(res => { if (!cancelled) setSummary(res.data); })
      .catch(() => { if (!cancelled) setSummaryError(true); });
    return () => { cancelled = true; };
  }, [summaryVersion]);

  // Selection lives in the URL (?job=), so it can be linked, bookmarked and opened from Cmd K.
  const selectJob = (name) => {
    setParams(name && name !== selectedJob ? { job: name } : {});
  };

  const closeJob = () => {
    const name = selectedJob;
    setParams({});
    // Return focus to the row the user came from.
    requestAnimationFrame(() =>
      [...document.querySelectorAll(".row-select")].find(b => b.dataset.job === name)?.focus());
  };

  // When a job is chosen (row, anomaly link, Cmd K or a shared URL), scroll its
  // details into view and move focus there so keyboard users land on them.
  useEffect(() => {
    if (!selectedJob) return;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    detailHeading.current?.scrollIntoView?.({ behavior: reduce ? "auto" : "smooth", block: "start" });
    detailHeading.current?.focus({ preventScroll: true });
  }, [selectedJob]);

  // Escape closes the job details, unless a dialog (Cmd K) is open and handles it.
  // useEffectEvent reads the latest closeJob without re-subscribing every render.
  const onEscape = useEffectEvent((e) => {
    if (e.key === "Escape" && !document.querySelector("dialog[open]")) closeJob();
  });
  useEffect(() => {
    if (!selectedJob) return;
    document.addEventListener("keydown", onEscape);
    return () => document.removeEventListener("keydown", onEscape);
  }, [selectedJob]);

  const healthByJob = Object.fromEntries((summary?.jobs ?? []).map(j => [j.name, j]));
  const job = jobs.find(j => j.name === selectedJob);

  return (
    <>
      <div className="page-title">
        <h1>Pipeline health</h1>
        <p>Choose a job to see its runs and send an alert.</p>
      </div>

      <AnomalyBanner />
      <SummaryCards summary={summary} error={summaryError} onRetry={refreshSummary} />
      <JobsTable
        onSelectJob={selectJob}
        selectedJob={selectedJob}
        health={healthByJob}
        onLoaded={setJobs}
      />

      {selectedJob && (
        <section className="job-detail" aria-labelledby="job-detail-title">
          <div className="job-detail-header">
            <h2 id="job-detail-title" ref={detailHeading} tabIndex={-1}>{selectedJob}</h2>
            {job && (
              <p className="job-detail-meta">
                Glue {job.glue_version} · {job.worker_type} · modified {new Date(job.last_modified).toLocaleDateString()}
              </p>
            )}
          </div>
          {/* The action comes before the evidence, so it's on screen when the job opens. */}
          <AlertsPanel jobName={selectedJob} user={user} onSent={refreshSummary} />
          <JobRunsPanel jobName={selectedJob} onClose={closeJob} />
        </section>
      )}

      <TrendChart />
      <HistoryPanel />
    </>
  );
}
