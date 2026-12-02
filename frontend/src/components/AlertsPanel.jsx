import { useId, useState } from "react";
import axios from "axios";
import { API } from "../api";

// Mirrors the server's checks so the panel shows the right controls; the API enforces them.
// Admins alert any address; the demo guest records simulated alerts to a fixed demo inbox.
function alertAccess(user) {
  if (user?.role === "admin") return "full";
  if (user?.role === "guest") return "sample";
  return "none";
}

const DEMO_INBOX = "oncall@example.com";

export default function AlertsPanel({ jobName, user, onSent }) {
  const [email, setEmail]     = useState("");
  const [status, setStatus]   = useState(null);
  const [message, setMessage] = useState("");
  const emailId = useId();

  const access = alertAccess(user);
  const canSend = access !== "none" && jobName && status !== "sending" && (access === "sample" || email);

  const triggerAlert = async (e) => {
    e.preventDefault();
    if (!canSend) return;
    setStatus("sending");
    setMessage("");
    try {
      const res = await axios.post(`${API}/api/v1/alerts/trigger`, {
        job_name:        jobName,
        recipient_email: access === "sample" ? DEMO_INBOX : email,
      });
      if (res.data.sent) {
        const count = `${res.data.anomaly_count} anomal${res.data.anomaly_count !== 1 ? "ies" : "y"}`;
        setStatus("sent");
        onSent?.();
        setMessage(res.data.simulated
          ? `Alert sent to ${res.data.recipient}: ${count}. Simulated on sample data, so no email left the server. It now shows in the event history.`
          : `Alert sent to ${res.data.recipient}: ${count} reported.`);
      } else {
        setStatus("no_anomalies");
        setMessage(res.data.reason);
      }
    } catch (err) {
      setStatus("error");
      setMessage(err.response?.status === 429
        ? "Too many alerts from this network. Try again in a minute."
        : err.response?.data?.detail ?? "The alert could not be sent. Try again.");
    }
  };

  return (
    <div className="panel">
      <div className="panel-header">
        <h3 className="panel-title">Send an alert</h3>
      </div>

      <form className="alert-form" onSubmit={triggerAlert}>
        <p className="alert-help">
          Scans <strong>{jobName}</strong> for anomalies and, if it finds any, alerts the on-call engineer.
        </p>

        {access === "full" && (
          <div className="alert-field">
            <label htmlFor={emailId}>Recipient email</label>
            <input
              id={emailId}
              type="email"
              value={email}
              onChange={e => setEmail(e.target.value)}
              placeholder="oncall@yourcompany.com"
              autoComplete="email"
              required
            />
          </div>
        )}
        {access === "sample" && (
          <p className="alert-help">Demo alerts go to <code>{DEMO_INBOX}</code> and are simulated: nothing is emailed.</p>
        )}

        {access === "none" ? (
          <p className="alert-help">Your role can view alerts but not send them. Ask an admin to send one.</p>
        ) : (
          <div className="alert-actions">
            <button type="submit" className="btn btn-primary" disabled={!canSend}>
              {status === "sending" ? "Scanning…" : "Scan and send alert"}
            </button>
            <p className={`alert-result alert-${status ?? "idle"}`} role="status">{message}</p>
          </div>
        )}
      </form>
    </div>
  );
}
