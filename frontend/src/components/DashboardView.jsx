import { useEffect, useState } from "react";
import { useOutletContext } from "react-router-dom";
import axios from "axios";
import { API } from "../api";
import SummaryCards from "./SummaryCards";
import TrendChart from "./TrendChart";
import JobsTable from "./JobsTable";
import JobRunsPanel from "./JobRunsPanel";
import AnomalyBanner from "./AnomalyBanner";
import AlertsPanel from "./AlertsPanel";
import HistoryPanel from "./HistoryPanel";

export default function DashboardView() {
  const { user } = useOutletContext();
  const [selectedJob, setSelectedJob] = useState(null);
  const [summary, setSummary] = useState(null);
  const [summaryError, setSummaryError] = useState(false);

  // One request feeds the cards and every row's sparkline (no request per job).
  useEffect(() => {
    let cancelled = false;
    axios.get(`${API}/api/v1/glue/summary`)
      .then(res => { if (!cancelled) setSummary(res.data); })
      .catch(() => { if (!cancelled) setSummaryError(true); });
    return () => { cancelled = true; };
  }, []);

  const healthByJob = Object.fromEntries((summary?.jobs ?? []).map(j => [j.name, j]));

  return (
    <>
      <div className="page-title">
        <h1>Glue Job Monitor</h1>
        <p>Select a job to inspect its run history</p>
      </div>

      <AnomalyBanner />
      <SummaryCards summary={summary} error={summaryError} />
      <TrendChart />
      <JobsTable
        onSelectJob={setSelectedJob}
        selectedJob={selectedJob}
        health={healthByJob}
      />

      {selectedJob && (
        <>
          <JobRunsPanel jobName={selectedJob} onClose={() => setSelectedJob(null)} />
          <AlertsPanel jobName={selectedJob} user={user} />
        </>
      )}

      <HistoryPanel />
    </>
  );
}
