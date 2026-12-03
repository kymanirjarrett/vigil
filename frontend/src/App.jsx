import { lazy, Suspense, useState, useEffect } from "react";
import { Routes, Route, Navigate, useNavigate } from "react-router-dom";
import axios from "axios";
import { API } from "./api";
import usePageTitle from "./usePageTitle";
import LandingPage from "./components/LandingPage";
// The landing page ships in the main bundle (it is prerendered and hydrated).
// Everything behind sign-in loads on first visit, so recharts and qrcode stay
// out of the landing page's download.
const LoginPage           = lazy(() => import("./components/LoginPage"));
const SignupPage          = lazy(() => import("./components/SignupPage"));
const AppShell            = lazy(() => import("./components/AppShell"));
const DashboardView       = lazy(() => import("./components/DashboardView"));
const AuditLogPage        = lazy(() => import("./components/AuditLogPage"));
const SecurityEventsPage  = lazy(() => import("./components/SecurityEventsPage"));
const ThreatDetectionPage = lazy(() => import("./components/ThreatDetectionPage"));
const SecurityPosturePage = lazy(() => import("./components/SecurityPosturePage"));
const SessionsPage        = lazy(() => import("./components/SessionsPage"));
const AdminUsersPage      = lazy(() => import("./components/AdminUsersPage"));
const PermissionsPage     = lazy(() => import("./components/PermissionsPage"));
const AccountPage         = lazy(() => import("./components/AccountPage"));
import "./App.css";

const _stored     = localStorage.getItem("vigil_token");
const _storedUser = (() => {
  try { return JSON.parse(localStorage.getItem("vigil_user")); } catch { return null; }
})();

if (_stored) axios.defaults.headers.common["Authorization"] = `Bearer ${_stored}`;
// Long enough for a Render cold start (about a minute), short enough not to spin forever.
axios.defaults.timeout = 70000;

function Page({ title, subtitle, children }) {
  usePageTitle(title);
  return (
    <>
      <div className="page-title">
        <h1>{title}</h1>
        <p>{subtitle}</p>
      </div>
      {children}
    </>
  );
}

const PAGES = {
  sessions:    { title: "Sessions", subtitle: "Your active login sessions — revoke any device at any time" },
  adminUsers:  { title: "User Management", subtitle: "Manage roles, lockouts, and sessions for all accounts" },
  permissions: { title: "Permissions", subtitle: "Live role-permission matrix — toggle access rights without a code deploy" },
  posture:     { title: "Security Posture", subtitle: "Aggregated security metrics — login activity, anomalies, and recent events" },
  threats:     { title: "Threat Detection", subtitle: "Live scan for brute-force and credential-stuffing attacks in auth event history" },
  security:    { title: "Security Events", subtitle: "Authentication event stream — all login attempts, successes, and signups" },
  audit:       { title: "Audit Log", subtitle: "Immutable record of all user actions — append-only" },
};

// Guests see the security pages, which serve them sample data server-side.
const canViewSecurity = (user) => user?.role === "admin" || user?.role === "guest";

// The refresh interceptor is installed once, at import, so it already exists when
// child components fire their first requests (their effects run before App's).
// App fills in these handlers; they are read when a 401 arrives.
const auth = {
  onRefreshed: () => {},
  onLogout: () => window.location.assign("/login"),
};
const SIGN_IN_PATHS = ["/auth/refresh", "/auth/login", "/auth/signup", "/auth/guest", "/auth/totp/verify-login"];
let isRefreshing = false;

// Refresh tokens are single-use: if two tabs refresh with the same one, the server
// sees reuse and revokes the whole session family. A Web Lock lets one tab refresh
// at a time; a tab that waited finds the token already rotated and reuses it.
async function refreshAcrossTabs(storedRefresh) {
  const refresh = async () => {
    const current = localStorage.getItem("vigil_refresh_token");
    if (current && current !== storedRefresh) {
      return { access_token: localStorage.getItem("vigil_token"), refresh_token: current };
    }
    const res = await axios.post(`${API}/api/v1/auth/refresh`, { refresh_token: storedRefresh });
    return res.data;
  };
  return navigator.locks ? navigator.locks.request("vigil-refresh", refresh) : refresh();
}
let failedQueue  = [];

const processQueue = (err, newToken = null) => {
  failedQueue.forEach(({ resolve, reject }) => (err ? reject(err) : resolve(newToken)));
  failedQueue = [];
};

const clearSession = () => {
  delete axios.defaults.headers.common["Authorization"];
  localStorage.removeItem("vigil_token");
  localStorage.removeItem("vigil_refresh_token");
  localStorage.removeItem("vigil_user");
};

axios.interceptors.response.use(
  res => res,
  async err => {
    const original = err.config;

    // Only refresh on 401s that haven't been retried and aren't from the
    // refresh endpoint itself (avoids an infinite loop).
    // Sign-in endpoints answer 401 for a wrong password or code: that is a form
    // error, not an expired session, so those requests never trigger a refresh.
    if (err.response?.status !== 401 || !original || original._retry || SIGN_IN_PATHS.some(p => original.url?.includes(p))) {
      return Promise.reject(err);
    }

    const storedRefresh = localStorage.getItem("vigil_refresh_token");
    if (!storedRefresh) {
      auth.onLogout({ expired: true });
      return Promise.reject(err);
    }

    if (isRefreshing) {
      // Queue this request until the in-flight refresh resolves
      return new Promise((resolve, reject) => failedQueue.push({ resolve, reject }))
        .then(newToken => {
          original.headers["Authorization"] = `Bearer ${newToken}`;
          return axios(original);
        });
    }

    original._retry = true;
    isRefreshing    = true;
    try {
      const { access_token, refresh_token: newRefresh } = await refreshAcrossTabs(storedRefresh);
      localStorage.setItem("vigil_token", access_token);
      localStorage.setItem("vigil_refresh_token", newRefresh);
      axios.defaults.headers.common["Authorization"] = `Bearer ${access_token}`;
      auth.onRefreshed(access_token);
      processQueue(null, access_token);
      original.headers["Authorization"] = `Bearer ${access_token}`;
      return axios(original);
    } catch (refreshErr) {
      processQueue(refreshErr, null);
      auth.onLogout({ expired: true });
      return Promise.reject(refreshErr);
    } finally {
      isRefreshing = false;
    }
  },
);

function RouteLoading() {
  return <div className="route-loading" role="status"><span className="visually-hidden">Loading</span></div>;
}

export default function App() {
  const [token, setToken] = useState(_stored);
  const [user, setUser]   = useState(_storedUser);
  const navigate          = useNavigate();

  const doLogout = ({ expired = false } = {}) => {
    clearSession();
    setToken(null);
    setUser(null);
    navigate("/login", { state: expired ? { expired: true } : undefined });
  };

  // Point the module-level interceptor at this render's handlers. Runs after
  // every render on purpose, so the handlers never go stale; it only assigns.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => {
    auth.onRefreshed = setToken;
    auth.onLogout    = doLogout;
  });

  const handleLogin = (newToken, userData, refreshToken) => {
    axios.defaults.headers.common["Authorization"] = `Bearer ${newToken}`;
    localStorage.setItem("vigil_token", newToken);
    if (refreshToken) localStorage.setItem("vigil_refresh_token", refreshToken);
    if (userData)     localStorage.setItem("vigil_user", JSON.stringify(userData));
    setToken(newToken);
    setUser(userData);
    navigate("/app/dashboard");
  };

  const handleLogout = () => {
    // Best-effort server-side revocation; don't wait for it
    // Send this device's refresh token so only this session chain is revoked.
    const refreshToken = localStorage.getItem("vigil_refresh_token");
    axios.post(`${API}/api/v1/auth/logout`, { refresh_token: refreshToken }).catch(() => {});
    doLogout();
  };

  return (
    <Suspense fallback={<RouteLoading />}>
    <Routes>
      <Route
        path="/"
        element={token ? <Navigate to="/app/dashboard" replace /> : <LandingPage onLogin={handleLogin} />}
      />
      <Route
        path="/login"
        element={token ? <Navigate to="/app/dashboard" replace /> : <LoginPage onLogin={handleLogin} />}
      />
      <Route
        path="/signup"
        element={token ? <Navigate to="/app/dashboard" replace /> : <SignupPage onLogin={handleLogin} />}
      />

      <Route
        path="/app"
        element={
          token
            ? <AppShell user={user} onLogout={handleLogout} />
            : <Navigate to="/" replace />
        }
      >
        <Route index element={<Navigate to="dashboard" replace />} />
        <Route path="dashboard" element={<DashboardView />} />
        <Route
          path="sessions"
          element={user?.role === "guest" ? <Navigate to="/app/dashboard" replace /> : <Page {...PAGES.sessions}><SessionsPage /></Page>}
        />
        <Route
          path="admin/users"
          element={user?.role === "admin" ? <Page {...PAGES.adminUsers}><AdminUsersPage currentUserId={user?.id} /></Page> : <Navigate to="/app/dashboard" replace />}
        />
        <Route
          path="admin/permissions"
          element={user?.role === "admin" ? <Page {...PAGES.permissions}><PermissionsPage /></Page> : <Navigate to="/app/dashboard" replace />}
        />
        <Route
          path="posture"
          element={canViewSecurity(user) ? <Page {...PAGES.posture}><SecurityPosturePage /></Page> : <Navigate to="/app/dashboard" replace />}
        />
        <Route
          path="threats"
          element={canViewSecurity(user) ? <Page {...PAGES.threats}><ThreatDetectionPage /></Page> : <Navigate to="/app/dashboard" replace />}
        />
        <Route
          path="security"
          element={canViewSecurity(user) ? <Page {...PAGES.security}><SecurityEventsPage /></Page> : <Navigate to="/app/dashboard" replace />}
        />
        <Route
          path="audit"
          element={canViewSecurity(user) ? <Page {...PAGES.audit}><AuditLogPage /></Page> : <Navigate to="/app/dashboard" replace />}
        />
        <Route
          path="account"
          element={
            <Page
              title="Account"
              subtitle={user?.role === "guest" ? "Shared demo account" : "Manage your profile and two-factor authentication"}
            >
              <AccountPage user={user} />
            </Page>
          }
        />
      </Route>

      <Route
        path="*"
        element={<Navigate to={token ? "/app/dashboard" : "/"} replace />}
      />
    </Routes>
    </Suspense>
  );
}
