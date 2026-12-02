import { CardsSkeleton } from "./Skeleton";

const RELATIVE = new Intl.RelativeTimeFormat("en", { numeric: "auto" });
const STEPS = [["day", 86400], ["hour", 3600], ["minute", 60]];

// "8 minutes ago" fits a card at any width; the exact time goes in the detail line.
function timeAgo(iso, now = Date.now()) {
  const seconds = Math.round((new Date(iso).getTime() - now) / 1000);
  for (const [unit, size] of STEPS) {
    if (Math.abs(seconds) >= size) return RELATIVE.format(Math.round(seconds / size), unit);
  }
  return "just now";
}

function lastAlertText(alert) {
  if (!alert) return { value: "None yet", detail: "No alerts sent" };
  if (!alert.sent_at) return { value: "Unknown time", detail: alert.job_name };
  return {
    value: timeAgo(alert.sent_at),
    detail: `${alert.job_name} · ${new Date(alert.sent_at).toLocaleString()}`,
  };
}

/** The four dashboard cards, from GET /api/v1/glue/summary (fetched by DashboardView). */
export default function SummaryCards({ summary, error, onRetry }) {
  if (error) {
    return (
      <div className="panel state-msg state-error">
        Couldn't load the summary. The server may be waking up.
        {onRetry && <button className="btn" onClick={onRetry}>Try again</button>}
      </div>
    );
  }
  if (!summary) return <CardsSkeleton label="Loading summary" />;

  const { totals } = summary;
  const alert = lastAlertText(totals.last_alert);
  const cards = [
    { label: "Jobs", value: totals.jobs },
    { label: "Runs in the last 24h", value: totals.runs_last_24h },
    {
      label: "Active anomalies",
      value: totals.active_anomalies,
      tone: totals.active_anomalies > 0 ? "red" : "green",
    },
    { label: "Last alert sent", value: alert.value, detail: alert.detail },
  ];

  return (
    <section className="summary-cards" aria-label="Summary">
      {cards.map(card => (
        <div className="summary-card" key={card.label}>
          <p className="summary-card-label">{card.label}</p>
          <p className={`summary-card-value ${card.tone ? `health-${card.tone}` : ""}`}>{card.value}</p>
          {card.detail && <p className="summary-card-detail">{card.detail}</p>}
        </div>
      ))}
    </section>
  );
}
