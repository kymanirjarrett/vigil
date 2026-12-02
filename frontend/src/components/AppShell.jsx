import { Suspense, useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { NavLink, Outlet, Link } from "react-router-dom";
import axios from "axios";
import { API } from "../api";
import Tooltip from "./Tooltip";
import Icon from "./Icon";
import CommandPalette from "./CommandPalette";
import { SHORTCUT_LABEL } from "../shortcuts";
import { LogoMark } from "./LandingPage";

// Grouped by what the user is doing. Roles mirror the route guards in App.jsx.
const NAV_GROUPS = [
  { label: "Pipelines", items: [
    { to: "/app/dashboard", label: "Dashboard", icon: "dashboard", roles: ["admin", "analyst", "guest"] },
  ] },
  { label: "Security", items: [
    { to: "/app/posture",  label: "Security posture", icon: "shield",   roles: ["admin", "guest"] },
    { to: "/app/threats",  label: "Threat detection", icon: "alert",    roles: ["admin", "guest"] },
    { to: "/app/security", label: "Security events",  icon: "activity", roles: ["admin", "guest"] },
    { to: "/app/audit",    label: "Audit log",        icon: "list",     roles: ["admin", "guest"] },
  ] },
  { label: "Admin", items: [
    { to: "/app/admin/users",       label: "Users",       icon: "users", roles: ["admin"] },
    { to: "/app/admin/permissions", label: "Permissions", icon: "key",   roles: ["admin"] },
  ] },
  { label: "Account", items: [
    { to: "/app/sessions", label: "Sessions", icon: "devices", roles: ["admin", "analyst"] },
  ] },
];

// Matches the CSS breakpoint where the sidebar narrows to an icon strip.
const NARROW = "(max-width: 768px)";
const subscribeNarrow = (cb) => {
  const mq = window.matchMedia?.(NARROW);
  mq?.addEventListener("change", cb);
  return () => mq?.removeEventListener("change", cb);
};
const isNarrow = () => window.matchMedia?.(NARROW).matches ?? false;

export default function AppShell({ user, onLogout }) {
  const [collapsed, setCollapsed]   = useState(false);
  const [dataSource, setDataSource] = useState(null);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const closePalette = useCallback(() => setPaletteOpen(false), []);

  // Cmd/Ctrl K opens quick actions from anywhere in the app.
  useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setPaletteOpen(true);
      }
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, []);

  useEffect(() => {
    let cancelled = false;
    axios.get(`${API}/health`)
      .then(res => { if (!cancelled) setDataSource(res.data.data_source); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  const narrow   = useSyncExternalStore(subscribeNarrow, isNarrow);
  const iconOnly = collapsed || narrow;
  // Labels stay in the DOM so links keep their accessible names when only icons show.
  const labelClass = `sidebar-link-label${iconOnly ? " visually-hidden" : ""}`;
  const collapseLabel = collapsed ? "Expand sidebar" : "Collapse sidebar";

  const groups = NAV_GROUPS
    .map(g => ({ ...g, items: g.items.filter(n => n.roles.includes(user?.role)) }))
    .filter(g => g.items.length);
  const pages = groups.flatMap(g => g.items);

  return (
    <div className={`shell${collapsed ? " shell-collapsed" : ""}`}>
      <a className="skip-link" href="#main">Skip to content</a>
      <aside className="sidebar">
        {/* Logo + collapse */}
        <div className="sidebar-logo-row">
          <div className="logo">
            <LogoMark />
            {!iconOnly && <span className="logo-text">VIGIL</span>}
          </div>
          {/* Phones always show the icon rail, so collapsing does nothing there. */}
          {!narrow && (
          <Tooltip label={collapseLabel}>
            <button
              className="sidebar-collapse-btn"
              onClick={() => setCollapsed(c => !c)}
              aria-label={collapseLabel}
            >
              <Icon name={collapsed ? "chevronRight" : "chevronLeft"} size={16} />
            </button>
          </Tooltip>
          )}
        </div>

        <Tooltip label={`Search (${SHORTCUT_LABEL})`} disabled={!iconOnly}>
          <button
            type="button"
            className="sidebar-search"
            onClick={() => setPaletteOpen(true)}
            aria-keyshortcuts="Meta+K Control+K"
          >
            <Icon name="search" size={16} />
            <span className={labelClass}>Search</span>
            {!iconOnly && <kbd aria-hidden="true">{SHORTCUT_LABEL}</kbd>}
          </button>
        </Tooltip>

        <nav className="sidebar-nav" aria-label="Main">
          {groups.map(group => {
            const id = `nav-${group.label.toLowerCase()}`;
            return (
              <div key={group.label} role="group" aria-labelledby={id} className="sidebar-group">
                <p id={id} className={`sidebar-group-label${iconOnly ? " visually-hidden" : ""}`}>{group.label}</p>
                {group.items.map(item => (
                  <Tooltip key={item.to} label={item.label} disabled={!iconOnly}>
                    <NavLink
                      to={item.to}
                      className={({ isActive }) => `sidebar-link${isActive ? " active" : ""}`}
                    >
                      <Icon name={item.icon} size={18} className="sidebar-link-icon" />
                      <span className={labelClass}>{item.label}</span>
                    </NavLink>
                  </Tooltip>
                ))}
              </div>
            );
          })}
        </nav>

        {/* Footer: data source label, user info, sign out */}
        <div className="sidebar-footer">
          {dataSource === "seed" && (
            <div className="sidebar-data-label" title="This app runs on generated sample pipeline data">
              <span className="sidebar-data-dot" aria-hidden="true" />
              {!iconOnly && <span className="sidebar-data-text">Sample data</span>}
            </div>
          )}

          {!iconOnly && user && (
            <Link to="/app/account" style={{ textDecoration: "none" }}>
              <div className="sidebar-user" title="Account settings">
                <span className="sidebar-user-email">{user.email}</span>
                <span className={`sidebar-role-badge${user.role === "admin" ? " admin" : ""}`}>
                  {user.role}
                </span>
              </div>
            </Link>
          )}

          <Tooltip label="Sign out" disabled={!iconOnly}>
            <button className="sidebar-signout" onClick={onLogout}>
              <Icon name="logout" size={18} className="sidebar-link-icon" />
              <span className={labelClass}>Sign out</span>
            </button>
          </Tooltip>
        </div>
      </aside>

      <main className="shell-main" id="main" tabIndex={-1}>
        {/* Pages load on first visit; the sidebar stays put while they do. */}
        <Suspense fallback={<div className="route-loading" role="status"><span className="visually-hidden">Loading</span></div>}>
          <Outlet context={{ user }} />
        </Suspense>
      </main>

      <CommandPalette open={paletteOpen} onClose={closePalette} pages={pages} onLogout={onLogout} />
    </div>
  );
}
