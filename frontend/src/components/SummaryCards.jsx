import { CardsSkeleton } from "./Skeleton";

function lastAlertText(alert) {
  if (!alert) return { value: "None yet", detail: "No alerts sent" };
  return {
    value: alert.sent_at ? new Date(alert.sent_at).toLocaleString() : "Unknown time",
    detail: alert.job_name,
  };
}

/** The four dashboard cards, from GET /api/v1/glue/summary (fetched by DashboardView). */
export default function SummaryCards({ summary, error }) {
  if (error) {
    return <div className="panel state-msg" style={{ color: "var(--danger)" }}>Failed to load the summary.</div>;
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
