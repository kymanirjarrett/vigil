import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import TryDemoButton from "./TryDemoButton";
import SummaryCards from "./SummaryCards";
import Sparkline from "./Sparkline";

const REPO = "https://github.com/kymanirjarrett/vigil";

// The sample data the demo runs on, so the previews match what visitors see after one click.
const PREVIEW_SUMMARY = {
  totals: {
    jobs: 4,
    runs_last_24h: 27,
    active_anomalies: 2,
    last_alert: null,
  },
};
const PREVIEW_JOBS = [
  { name: "customer-data-pipeline", score: 45,  band: "red",   status: "FAILED",    spark: [510, 518, 482, 490, 486, 70, 110] },
  { name: "revenue-aggregation",    score: 100, band: "green", status: "RUNNING",   spark: [635, 560, 648, 640, 615, 610, 644] },
  { name: "ml-feature-extraction",  score: 75,  band: "amber", status: "SUCCEEDED", spark: [828, 843, 777, 787, 833, 5200, 762] },
  { name: "legacy-etl-migration",   score: 90,  band: "green", status: "SUCCEEDED", spark: [869, 860, 874, 107, 912, 883, 855] },
];
const STATUS_CLASS = { SUCCEEDED: "ok", FAILED: "err", RUNNING: "run" };

const FEATURES = [
  { key: "Detect",   desc: "Flags runs more than two standard deviations slower than the job's own history, and repeated failures.", visual: "sigma" },
  { key: "Alert",    desc: "Email the on-call engineer the anomalies behind a job, with every send logged.", visual: "alert" },
  { key: "Secure",   desc: "A security posture page for logins, lockouts and attack patterns.", visual: "posture" },
  { key: "Audit",    desc: "An append-only audit log, enforced by the database, not just by the app.", visual: "audit" },
];

const STORIES = [
  {
    job: "customer-data-pipeline",
    verdict: "Flagged: consecutive failures",
    tone: "red",
    what: "The two newest runs failed with the same CRM timeout.",
    why: "Two failures in a row is an incident, not noise, so it raises a critical alert.",
  },
  {
    job: "ml-feature-extraction",
    verdict: "Flagged: duration spike",
    tone: "amber",
    what: "Yesterday's run took 5,200s against a baseline near 800s.",
    why: "Each run is scored against the job's other runs, so one slow run can't hide in its own average.",
  },
  {
    job: "legacy-etl-migration",
    verdict: "Not flagged, by design",
    tone: "green",
    what: "Two failures, weeks apart, with healthy runs between them.",
    why: "Isolated failures don't page anyone. Fewer false alarms means the real ones get read.",
  },
];

const SECURITY = [
  { name: "TOTP two-factor sign-in", desc: "Authenticator-app codes on top of passwords." },
  { name: "Refresh-token reuse detection", desc: "A replayed refresh token revokes every session in its family." },
  { name: "Brute-force and credential-stuffing detection", desc: "Repeated failures lock an account; many accounts tried from one IP are flagged." },
  { name: "Row-level security", desc: "RLS is enabled on every Postgres table, in the migration that creates it." },
];

const RULE = `for i, run in enumerate(completed):
    # Leave-one-out: a run must not be part of its own baseline.
    baseline = [r["execution_time"] for j, r in enumerate(completed) if j != i]
    if len(baseline) < MIN_RUNS:
        break
    mean  = statistics.mean(baseline)
    stdev = statistics.stdev(baseline)
    if run["execution_time"] <= mean + SPIKE_STDEVS * stdev:
        continue
    anomalies.append({"type": "DURATION_SPIKE", ...})`;

function JobRows({ jobs = PREVIEW_JOBS }) {
  return (
    <table className="preview-table">
      <thead>
        <tr><th>Job</th><th>Status</th><th>Health</th><th>Last 7 runs</th></tr>
      </thead>
      <tbody>
        {jobs.map(j => (
          <tr key={j.name}>
            <td>{j.name}</td>
            <td><span className={`landing-terminal-status ${STATUS_CLASS[j.status]}`}>{j.status}</span></td>
            <td><span className={`health-score health-${j.band}`}>{j.score}</span></td>
            <td><Sparkline values={j.spark} band={j.band} /></td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function TrendLine() {
  // Last 7 days, drawn at its real proportions: one job spikes yesterday, the other stays flat.
  const days = [0, 1, 2, 3, 4, 5, 6].map(i => 20 + i * 100);
  const spiky = [96, 94, 97, 95, 96, 22, 95];
  const steady = [70, 72, 69, 71, 70, 72, 70];
  const pts = (ys) => days.map((x, i) => `${x},${ys[i]}`).join(" ");
  return (
    <svg className="preview-trend" viewBox="0 0 640 120" role="img"
      aria-label="Seven-day duration trend: one job spikes yesterday, the other stays flat">
      <line x1="0" x2="640" y1="110" y2="110" stroke="var(--border2)" strokeWidth="1" />
      <polyline pathLength="1" points={pts(steady)} fill="none" stroke="var(--accent)" strokeWidth="2" strokeLinejoin="round" />
      <polyline pathLength="1" points={pts(spiky)} fill="none" stroke="var(--warn)" strokeWidth="2" strokeLinejoin="round" />
      <circle cx={days[5]} cy={spiky[5]} r="5" fill="var(--danger)" />
    </svg>
  );
}

function FeatureVisual({ kind }) {
  switch (kind) {
    case "sigma":
      return <p className="feature-visual-stat"><span className="health-amber">31.3σ</span> above baseline</p>;
    case "alert":
      return (
        <div className="feature-visual-alert">
          <span className="landing-terminal-status err">CRITICAL</span> 2 consecutive failed runs
        </div>
      );
    case "posture":
      return (
        <div className="feature-visual-bars" aria-hidden="true">
          {[40, 65, 30, 90, 55, 20].map((h, i) => <span key={i} style={{ height: `${h}%` }} />)}
        </div>
      );
    case "audit":
      return (
        <ul className="feature-visual-audit">
          <li>alert.triggered</li>
          <li>user.login</li>
          <li>UPDATE audit_log → rejected</li>
        </ul>
      );
    default:
      return null;
  }
}

const TABS = [
  {
    id: "dashboard",
    label: "Dashboard",
    body: (
      <>
        <SummaryCards summary={PREVIEW_SUMMARY} />
        <JobRows />
      </>
    ),
  },
  {
    id: "alerts",
    label: "Alerts",
    body: (
      <ul className="preview-alerts">
        <li className="preview-alert critical">
          <span className="landing-terminal-status err">CONSECUTIVE FAILURES</span>
          <strong>customer-data-pipeline</strong>
          <span>2 consecutive failed runs detected.</span>
        </li>
        <li className="preview-alert warning">
          <span className="landing-terminal-status warn">DURATION SPIKE</span>
          <strong>ml-feature-extraction</strong>
          <span>Run took 5200s, 31.3σ above baseline average (775s)</span>
        </li>
        <li className="preview-alert">
          <span className="landing-terminal-status ok">ALERT SENT</span>
          <strong>customer-data-pipeline</strong>
          <span>1 anomaly sent to o***@example.com (simulated on demo data)</span>
        </li>
      </ul>
    ),
  },
  {
    id: "security",
    label: "Security",
    body: (
      <ul className="preview-alerts">
        <li className="preview-alert critical">
          <span className="landing-terminal-status err">BRUTE FORCE</span>
          <strong>5 failed logins in 10 minutes</strong>
          <span>on one account locks it and records a security event.</span>
        </li>
        <li className="preview-alert critical">
          <span className="landing-terminal-status err">CREDENTIAL STUFFING</span>
          <strong>10 accounts from one IP in 5 minutes</strong>
          <span>is flagged on the threat detection page.</span>
        </li>
        <li className="preview-alert warning">
          <span className="landing-terminal-status warn">TOKEN REUSE</span>
          <strong>A refresh token used twice</strong>
          <span>revokes every session in its family.</span>
        </li>
      </ul>
    ),
  },
];

function PreviewTabs() {
  const [active, setActive] = useState(0);
  const tabRefs = useRef([]);

  // Arrow keys move between tabs, as the WAI-ARIA tabs pattern expects.
  const onKeyDown = (e) => {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
    if (!step) return;
    const next = (active + step + TABS.length) % TABS.length;
    setActive(next);
    tabRefs.current[next]?.focus();
  };

  return (
    <div className="preview-tabs">
      <div role="tablist" aria-label="Product preview" className="preview-tablist" onKeyDown={onKeyDown}>
        {TABS.map((t, i) => (
          <button
            key={t.id}
            ref={el => { tabRefs.current[i] = el; }}
            role="tab"
            id={`tab-${t.id}`}
            aria-selected={i === active}
            aria-controls={`panel-${t.id}`}
            tabIndex={i === active ? 0 : -1}
            className="preview-tab"
            onClick={() => setActive(i)}
          >
            {t.label}
          </button>
        ))}
      </div>
      {TABS.map((t, i) => (
        <div
          key={t.id}
          role="tabpanel"
          id={`panel-${t.id}`}
          aria-labelledby={`tab-${t.id}`}
          hidden={i !== active}
          className="preview-panel"
        >
          {t.body}
        </div>
      ))}
    </div>
  );
}

export function LogoMark() {
  return (
    <svg className="logo-mark" viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" focusable="false">
      <path d="M12 2 22 12 12 22 2 12Z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
      <path d="M12 8 16 12 12 16 8 12Z" fill="currentColor" />
    </svg>
  );
}

function ArrowIcon() {
  return (
    <svg className="cta-arrow" viewBox="0 0 16 16" width="16" height="16" aria-hidden="true" focusable="false">
      <path d="M3 8h9M8.5 4.5 12 8l-3.5 3.5" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

function Grain() {
  return (
    <svg className="landing-grain" aria-hidden="true" focusable="false">
      <defs>
        <filter id="tx-grain" x="0" y="0" width="100%" height="100%" colorInterpolationFilters="sRGB">
          <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="3" seed="7" stitchTiles="stitch" result="n" />
          <feColorMatrix in="n" type="matrix" values="0 0 0 0 0.85  0 0 0 0 0.9  0 0 0 0 0.88  0.9 0 0 0 -0.32" />
        </filter>
      </defs>
      <rect width="100%" height="100%" filter="url(#tx-grain)" />
    </svg>
  );
}

// Sections fade up once as they scroll into view. Content is visible by default:
// only once this runs (JS on, IntersectionObserver available) does CSS hide
// unrevealed blocks, so crawlers and no-JS visitors always see everything.
function useScrollReveal() {
  useEffect(() => {
    if (!("IntersectionObserver" in window)) return;
    const root = document.documentElement;
    root.dataset.motion = "on";
    const io = new IntersectionObserver((entries) => {
      for (const e of entries) {
        if (e.isIntersecting) {
          e.target.dataset.revealed = "";
          io.unobserve(e.target);
        }
      }
    }, { rootMargin: "0px 0px -10% 0px" });
    document.querySelectorAll(".landing [data-reveal]").forEach(el => io.observe(el));
    return () => { io.disconnect(); delete root.dataset.motion; };
  }, []);
}

export default function LandingPage({ onLogin }) {
  useScrollReveal();
  return (
    <div className="landing">
      <nav className="landing-nav" aria-label="Main">
        <div className="landing-logo">
          <LogoMark />
          <span className="logo-text">VIGIL</span>
        </div>
        <div className="landing-nav-actions">
          <a href={REPO} className="landing-nav-link">GitHub</a>
          <Link to="/login" className="landing-btn-ghost">Log in</Link>
        </div>
      </nav>

      <main>
        <section className="landing-hero">
          <Grain />
          <div className="landing-hero-inner">
            <h1 className="landing-headline">
              Catch pipeline problems<br />
              before your users do.
            </h1>
            <p className="landing-subhead">
              Vigil watches your AWS Glue jobs, flags runs that fail or slow down,
              and alerts the on-call engineer before stale data reaches anyone downstream.
            </p>
            <div className="landing-ctas">
              <TryDemoButton onLogin={onLogin} className="landing-btn-primary landing-btn-lg landing-cta-delight">
                <span className="cta-labels">
                  <span>Try the demo</span>
                  <span aria-hidden="true">Open the dashboard</span>
                </span>
                <ArrowIcon />
              </TryDemoButton>
              <Link to="/signup" className="landing-btn-ghost landing-btn-lg">Create an account</Link>
            </div>
          </div>

          <div className="landing-hero-preview" aria-label="Dashboard preview" role="img">
            <div className="preview-window" aria-hidden="true">
              <SummaryCards summary={PREVIEW_SUMMARY} />
              <div className="preview-panel-box">
                <p className="preview-caption">Trends, last 7 days</p>
                <TrendLine />
              </div>
              <div className="preview-panel-box">
                <JobRows />
              </div>
            </div>
          </div>
        </section>

        <section className="landing-section" id="features">
          <h2 className="landing-section-title">One place to see whether the pipeline is healthy</h2>
          <div className="landing-features-grid">
            {FEATURES.map((f, i) => (
              <article key={f.key} className="landing-feature-card" data-reveal style={{ "--i": i }}>
                <h3 className="landing-feature-title">{f.key}</h3>
                <p className="landing-feature-desc">{f.desc}</p>
                <div className="landing-feature-visual"><FeatureVisual kind={f.visual} /></div>
              </article>
            ))}
          </div>
        </section>

        <section className="landing-section" id="catches">
          <h2 className="landing-section-title">Three jobs from the demo data, and what Vigil does with each</h2>
          <div className="landing-stories">
            {STORIES.map((s, i) => (
              <article key={s.job} className="landing-story" data-reveal style={{ "--i": i }}>
                <p className={`landing-story-verdict health-${s.tone}`}>{s.verdict}</p>
                <h3 className="landing-story-job">{s.job}</h3>
                <p>{s.what}</p>
                <p className="landing-story-why">{s.why}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="landing-section" id="preview">
          <h2 className="landing-section-title">What you see after you sign in</h2>
          <div data-reveal><PreviewTabs /></div>
        </section>

        <section className="landing-section" id="security">
          <h2 className="landing-section-title">Built like the data matters</h2>
          <ul className="landing-security-list">
            {SECURITY.map((s, i) => (
              <li key={s.name} data-reveal style={{ "--i": i }}>
                <h3>{s.name}</h3>
                <p>{s.desc}</p>
              </li>
            ))}
          </ul>
        </section>

        <section className="landing-section landing-split">
          <div>
            <h2 className="landing-section-title">The spike check, in ten lines</h2>
            <p className="landing-section-body">
              A run is flagged when it takes more than two standard deviations longer than the
              job's other completed runs. Leaving the run out of its own baseline matters: otherwise
              a job with five runs could never be flagged, however slow the spike.
            </p>
          </div>
          <pre className="landing-code" data-reveal><code>{RULE}</code></pre>
        </section>

        <section className="landing-section" id="source">
          <h2 className="landing-section-title">Open source, tested on every push</h2>
          <p className="landing-section-body">
            FastAPI and Postgres on the backend, React on the frontend. Backend and frontend
            tests, lint and a dependency audit run in CI on every pull request.
          </p>
          <div className="landing-badges">
            <a href={`${REPO}/actions/workflows/ci.yml`}>
              <img src={`${REPO}/actions/workflows/ci.yml/badge.svg`} alt="CI status, including backend and frontend tests" height="20" />
            </a>
            <a href={`${REPO}/blob/main/LICENSE`}>
              <img src="https://img.shields.io/badge/License-MIT-green.svg" alt="MIT license" height="20" />
            </a>
          </div>
          <a className="landing-btn-ghost landing-btn-lg" href={REPO}>View on GitHub</a>
        </section>

        <section className="landing-cta-band">
          <h2 className="landing-cta-band-title">Open the demo. No signup, no AWS account.</h2>
          <p className="landing-section-body">Four sample jobs, two real anomalies and one failure Vigil chooses to ignore.</p>
          <TryDemoButton onLogin={onLogin} className="landing-btn-primary landing-btn-lg">
            Try the demo
          </TryDemoButton>
        </section>
      </main>

      <footer className="landing-footer">
        <div className="landing-footer-logo">
          <LogoMark />
          <span className="logo-text">VIGIL</span>
          <span className="landing-footer-tagline">ETL Observability Platform</span>
        </div>
        <div className="landing-footer-links">
          <a href={REPO}>GitHub</a>
          <Link to="/login">Log in</Link>
          <Link to="/signup">Sign up</Link>
        </div>
      </footer>
    </div>
  );
}
