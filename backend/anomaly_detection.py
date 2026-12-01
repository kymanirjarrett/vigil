"""Pipeline anomaly rules. Pure functions over run dicts, so they work the same
for every data source and are easy to unit test."""
import statistics

SPIKE_STDEVS     = 2  # flag runs this many standard deviations above the mean
MIN_RUNS         = 3  # need at least this many other completed runs for a baseline
FAILURE_STREAK   = 2  # this many FAILED runs in a row is an incident


def detect_anomalies(runs: list) -> list:
    """
    Analyze job runs (newest first, as AWS Glue returns them) and flag anomalies:
      1. DURATION_SPIKE: run time more than 2 standard deviations above the mean
         of the other completed runs
      2. CONSECUTIVE_FAILURES: 2 or more FAILED runs in a row
    """
    anomalies = []

    completed = [
        r for r in runs
        if r.get("execution_time") and r["status"] in ("SUCCEEDED", "FAILED")
    ]

    for i, run in enumerate(completed):
        # Leave-one-out: a run must not be part of its own baseline. Otherwise the
        # largest possible z-score in n runs is (n-1)/sqrt(n), so small jobs can
        # never be flagged however large the spike.
        baseline = [r["execution_time"] for j, r in enumerate(completed) if j != i]
        if len(baseline) < MIN_RUNS:
            break
        mean  = statistics.mean(baseline)
        stdev = statistics.stdev(baseline)
        if run["execution_time"] <= mean + SPIKE_STDEVS * stdev:
            continue
        above = (f"{round((run['execution_time'] - mean) / stdev, 1)}σ above"
                 if stdev else "above a constant")
        anomalies.append({
            "run_id":     run["run_id"],
            "type":       "DURATION_SPIKE",
            "severity":   "warning",
            "message":    (
                f"Run took {run['execution_time']}s, "
                f"{above} baseline average ({round(mean)}s)"
            ),
            "started_on": run["started_on"],
        })

    streak = 0
    for run in runs:
        if run["status"] == "FAILED":
            streak += 1
            if streak >= FAILURE_STREAK:
                anomalies.append({
                    "run_id":     run["run_id"],
                    "type":       "CONSECUTIVE_FAILURES",
                    "severity":   "critical",
                    "message":    f"{streak} consecutive failed runs detected.",
                    "started_on": run["started_on"],
                })
                break
        else:
            streak = 0

    return anomalies
