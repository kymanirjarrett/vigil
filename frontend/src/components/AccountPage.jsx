import { useEffect, useState } from "react";
import QRCode from "qrcode";
import axios from "axios";
import { API } from "../api";

function BackupCodeGrid({ codes }) {
  return (
    <div style={{ marginTop: "var(--space-4)" }}>
      <p style={{ fontSize: "var(--fs-sm)", color: "var(--warn)", marginBottom: "0.6rem", fontWeight: 600 }}>
        Save these backup codes now — they will not be shown again.
      </p>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "0.4rem" }}>
        {codes.map((c, i) => (
          <code key={i} style={{
            fontFamily:  "var(--font-mono)",
            fontSize:    "0.85rem",
            padding:     "0.35rem 0.6rem",
            background:  "rgba(var(--accent-rgb), 0.06)",
            border:      "1px solid rgba(var(--accent-rgb), 0.2)",
            borderRadius: "3px",
            letterSpacing: "0.08em",
            color: "var(--accent)",
          }}>{c}</code>
        ))}
      </div>
    </div>
  );
}

function EnrollFlow({ onDone }) {
  const [step, setStep]         = useState("qr");   // qr | confirm | done
  const [secret, setSecret]     = useState(null);
  const [qrUrl, setQrUrl]       = useState(null);
  const [code, setCode]         = useState("");
  const [error, setError]       = useState(null);
  const [loading, setLoading]   = useState(false);
  const [backupCodes, setBackupCodes] = useState([]);

  useEffect(() => {
    // Ignore a superseded call (StrictMode runs effects twice in development):
    // each enroll replaces the server's pending secret, so show only the latest.
    let cancelled = false;
    axios.post(`${API}/api/v1/auth/totp/enroll`)
      .then(res => {
        if (cancelled) return;
        setSecret(res.data.secret);
        QRCode.toDataURL(res.data.uri, { width: 200, margin: 2 }).then(url => { if (!cancelled) setQrUrl(url); });
      })
      .catch(() => { if (!cancelled) setError("Failed to start enrollment."); });
    return () => { cancelled = true; };
  }, []);

  const handleConfirm = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await axios.post(`${API}/api/v1/auth/totp/confirm`, { code });
      setBackupCodes(res.data.backup_codes);
      setStep("done");
    } catch (err) {
      setError(err.response?.data?.detail ?? "Invalid code.");
    } finally {
      setLoading(false);
    }
  };

  if (step === "done") {
    return (
      <div>
        <p style={{ color: "var(--accent)", fontWeight: 600, marginBottom: "var(--space-2)" }}>
          ✓ Two-factor authentication is now active.
        </p>
        <BackupCodeGrid codes={backupCodes} />
        <button className="btn" style={{ marginTop: "var(--space-5)" }} onClick={onDone}>
          Done
        </button>
      </div>
    );
  }

  return (
    <div>
      {error && <div style={{ color: "var(--danger)", fontSize: "0.75rem", marginBottom: "var(--space-3)" }}>{error}</div>}

      {step === "qr" && (
        <div>
          <p style={{ fontSize: "0.75rem", color: "var(--text)", marginBottom: "var(--space-3)" }}>
            Scan with Google Authenticator, Authy, or any TOTP app.
          </p>
          {qrUrl
            ? <img src={qrUrl} alt="TOTP QR code" style={{ display: "block", width: 180, height: 180, margin: "0 auto var(--space-4)", borderRadius: "4px", background: "#fff", padding: "6px" }} />
            : <div style={{ width: 180, height: 180, margin: "0 auto var(--space-4)", background: "rgba(var(--slate-rgb), 0.15)", borderRadius: "4px", display: "flex", alignItems: "center", justifyContent: "center", fontSize: "0.7rem", color: "var(--muted)" }}>Loading QR…</div>
          }
          {secret && (
            <div style={{ textAlign: "center", marginBottom: "var(--space-4)" }}>
              <p style={{ fontSize: "var(--fs-2xs)", color: "var(--muted)", marginBottom: "0.3rem" }}>Manual entry key:</p>
              <code style={{ fontFamily: "var(--font-mono)", fontSize: "var(--fs-md)", letterSpacing: "0.1em", color: "var(--text)", background: "rgba(var(--slate-rgb), 0.12)", padding: "4px 8px", borderRadius: "3px" }}>
                {secret.match(/.{1,4}/g)?.join(" ")}
              </code>
            </div>
          )}
          <button className="btn" onClick={() => setStep("confirm")} disabled={!qrUrl} style={{ width: "100%" }}>
            I've scanned it →
          </button>
        </div>
      )}

      {step === "confirm" && (
        <form onSubmit={handleConfirm}>
          <p style={{ fontSize: "0.75rem", color: "var(--text)", marginBottom: "var(--space-3)" }}>
            Enter the 6-digit code from your app to confirm enrollment.
          </p>
          <input
            type="text"
            inputMode="numeric"
            autoComplete="one-time-code"
            placeholder="000000"
            maxLength={6}
            value={code}
            onChange={e => setCode(e.target.value)}
            autoFocus
            style={{
              width: "100%", boxSizing: "border-box",
              background: "rgba(var(--slate-rgb), 0.1)", border: "1px solid rgba(var(--slate-rgb), 0.3)",
              borderRadius: "4px", color: "var(--text)", padding: "0.6rem var(--space-3)",
              fontFamily: "var(--font-mono)", fontSize: "var(--fs-2xl)", letterSpacing: "0.25em", textAlign: "center",
              marginBottom: "var(--space-3)",
            }}
          />
          <div style={{ display: "flex", gap: "var(--space-2)" }}>
            <button type="button" className="btn" onClick={() => setStep("qr")} style={{ flex: 1 }}>← Back</button>
            <button type="submit" className="btn" disabled={loading || code.length < 6} style={{ flex: 2 }}>
              {loading ? "Verifying…" : "Confirm"}
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

function DisableFlow({ onDone }) {
  const [code, setCode]       = useState("");
  const [error, setError]     = useState(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      await axios.post(`${API}/api/v1/auth/totp/disable`, { code });
      onDone();
    } catch (err) {
      setError(err.response?.data?.detail ?? "Invalid code.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <form onSubmit={handleSubmit}>
      <p style={{ fontSize: "0.75rem", color: "var(--text)", marginBottom: "var(--space-3)" }}>
        Enter your authenticator code or a backup code to confirm.
      </p>
      <input
        type="text"
        inputMode="numeric"
        autoComplete="one-time-code"
        placeholder="000000 or XXXX-XXXX"
        value={code}
        onChange={e => setCode(e.target.value)}
        autoFocus
        style={{
          width: "100%", boxSizing: "border-box",
          background: "rgba(var(--slate-rgb), 0.1)", border: "1px solid rgba(var(--slate-rgb), 0.3)",
          borderRadius: "4px", color: "var(--text)", padding: "0.6rem var(--space-3)",
          fontFamily: "var(--font-mono)", fontSize: "0.95rem", letterSpacing: "0.1em", textAlign: "center",
          marginBottom: "var(--space-3)",
        }}
      />
      {error && <div style={{ color: "var(--danger)", fontSize: "0.75rem", marginBottom: "0.6rem" }}>{error}</div>}
      <div style={{ display: "flex", gap: "var(--space-2)" }}>
        <button type="button" className="btn" onClick={onDone} style={{ flex: 1 }}>Cancel</button>
        <button type="submit" className="btn" disabled={loading || !code} style={{ flex: 2, color: "var(--danger)", borderColor: "var(--danger)" }}>
          {loading ? "Disabling…" : "Disable 2FA"}
        </button>
      </div>
    </form>
  );
}

function RegenerateFlow({ onDone }) {
  const [code, setCode]             = useState("");
  const [error, setError]           = useState(null);
  const [loading, setLoading]       = useState(false);
  const [backupCodes, setBackupCodes] = useState(null);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await axios.post(`${API}/api/v1/auth/totp/backup-codes`, { code });
      setBackupCodes(res.data.backup_codes);
    } catch (err) {
      setError(err.response?.data?.detail ?? "Invalid code.");
    } finally {
      setLoading(false);
    }
  };

  if (backupCodes) {
    return (
      <div>
        <BackupCodeGrid codes={backupCodes} />
        <button className="btn" style={{ marginTop: "var(--space-4)" }} onClick={onDone}>Done</button>
      </div>
    );
  }

  return (
    <form onSubmit={handleSubmit}>
      <p style={{ fontSize: "0.75rem", color: "var(--text)", marginBottom: "var(--space-3)" }}>
        Enter your authenticator code to regenerate all backup codes. Existing codes will be invalidated.
      </p>
      <input
        type="text"
        inputMode="numeric"
        autoComplete="one-time-code"
        placeholder="000000"
        value={code}
        onChange={e => setCode(e.target.value)}
        autoFocus
        style={{
          width: "100%", boxSizing: "border-box",
          background: "rgba(var(--slate-rgb), 0.1)", border: "1px solid rgba(var(--slate-rgb), 0.3)",
          borderRadius: "4px", color: "var(--text)", padding: "0.6rem var(--space-3)",
          fontFamily: "var(--font-mono)", fontSize: "var(--fs-2xl)", letterSpacing: "0.25em", textAlign: "center",
          marginBottom: "var(--space-3)",
        }}
      />
      {error && <div style={{ color: "var(--danger)", fontSize: "0.75rem", marginBottom: "0.6rem" }}>{error}</div>}
      <div style={{ display: "flex", gap: "var(--space-2)" }}>
        <button type="button" className="btn" onClick={onDone} style={{ flex: 1 }}>Cancel</button>
        <button type="submit" className="btn" disabled={loading || code.length < 6} style={{ flex: 2 }}>
          {loading ? "Regenerating…" : "Regenerate"}
        </button>
      </div>
    </form>
  );
}

export default function AccountPage({ user }) {
  const [totpEnabled, setTotpEnabled] = useState(user?.totp_enabled ?? false);
  const [panel, setPanel]             = useState(null); // null | "enroll" | "disable" | "regen"
  const isGuest = user?.role === "guest";
  const [loading, setLoading]         = useState(!isGuest);

  useEffect(() => {
    if (isGuest) return; // the shared demo account has no 2FA settings
    axios.get(`${API}/api/v1/auth/totp/status`)
      .then(res => setTotpEnabled(res.data.enabled))
      .catch(() => {}) // keep the last known state; the page still renders
      .finally(() => setLoading(false));
  }, [isGuest]);

  return (
    <div style={{ maxWidth: 520 }}>
      <div className="panel" style={{ marginBottom: "var(--space-6)" }}>
        <div className="panel-header">
          <span className="panel-title">Account</span>
        </div>
        <div style={{ padding: "var(--space-4) var(--space-5)", fontSize: "0.8rem" }}>
          <div style={{ display: "flex", gap: "var(--space-6)", flexWrap: "wrap" }}>
            <div>
              <div style={{ fontSize: "var(--fs-xs)", color: "var(--muted)", letterSpacing: "0.08em", textTransform: "uppercase", marginBottom: "0.3rem" }}>Email</div>
              <div style={{ fontFamily: "var(--font-mono)", color: "var(--text)" }}>{user?.email}</div>
            </div>
            <div>
              <div style={{ fontSize: "var(--fs-xs)", color: "var(--muted)", letterSpacing: "0.08em", textTransform: "uppercase", marginBottom: "0.3rem" }}>Role</div>
              <span style={{
                fontSize: "var(--fs-xs)", padding: "2px 8px", borderRadius: "3px", fontWeight: 700,
                background: user?.role === "admin" ? "rgba(var(--info-rgb), 0.12)" : "rgba(var(--slate-rgb), 0.15)",
                color: user?.role === "admin" ? "var(--info)" : "var(--muted)",
              }}>{user?.role}</span>
            </div>
          </div>
        </div>
      </div>

      {isGuest ? (
        <div className="panel">
          <div style={{ padding: "var(--space-4) var(--space-5)", fontSize: "var(--fs-md)", color: "var(--muted)", lineHeight: 1.6 }}>
            This is a shared, read-only demo account, so password, 2FA, and session
            settings are turned off. Create an account to try them.
          </div>
        </div>
      ) : (
      <div className="panel">
        <div className="panel-header">
          <span className="panel-title">Two-Factor Authentication</span>
          {!loading && (
            <span style={{
              fontSize: "var(--fs-xs)", padding: "2px 8px", borderRadius: "3px", fontWeight: 700,
              background: totpEnabled ? "rgba(var(--accent-rgb), 0.1)" : "rgba(var(--slate-rgb), 0.15)",
              color: totpEnabled ? "var(--accent)" : "var(--muted)",
            }}>
              {totpEnabled ? "ENABLED" : "DISABLED"}
            </span>
          )}
        </div>

        <div style={{ padding: "var(--space-4) var(--space-5)" }}>
          {loading && <div style={{ fontSize: "0.75rem", color: "var(--muted)" }}>Loading…</div>}

          {!loading && !panel && (
            <div>
              <p style={{ fontSize: "0.75rem", color: "var(--muted)", marginBottom: "var(--space-4)", lineHeight: 1.6 }}>
                {totpEnabled
                  ? "Your account is protected with TOTP two-factor authentication."
                  : "Add an extra layer of security with a TOTP app like Google Authenticator or Authy."}
              </p>
              <div style={{ display: "flex", gap: "var(--space-2)", flexWrap: "wrap" }}>
                {!totpEnabled && (
                  <button className="btn" onClick={() => setPanel("enroll")}>Enable 2FA</button>
                )}
                {totpEnabled && (
                  <>
                    <button className="btn" onClick={() => setPanel("regen")}>Regenerate backup codes</button>
                    <button
                      className="btn"
                      onClick={() => setPanel("disable")}
                      style={{ color: "var(--danger)", borderColor: "var(--danger)" }}
                    >
                      Disable 2FA
                    </button>
                  </>
                )}
              </div>
            </div>
          )}

          {!loading && panel === "enroll" && (
            <EnrollFlow onDone={() => { setTotpEnabled(true); setPanel(null); }} />
          )}

          {!loading && panel === "disable" && (
            <DisableFlow onDone={() => { setTotpEnabled(false); setPanel(null); }} />
          )}

          {!loading && panel === "regen" && (
            <RegenerateFlow onDone={() => setPanel(null)} />
          )}
        </div>
      </div>
      )}
    </div>
  );
}
