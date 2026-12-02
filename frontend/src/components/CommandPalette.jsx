import { useEffect, useId, useMemo, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import axios from "axios";
import { API } from "../api";
import Icon from "./Icon";

/**
 * Quick actions (Cmd/Ctrl K): jump to a page, open a job, or sign out.
 * A native <dialog> opened with showModal() traps focus, makes the page inert
 * and closes on Escape; the search field is an ARIA combobox over a listbox.
 */
export default function CommandPalette({ open, onClose, pages, onLogout }) {
  const dialog = useRef(null);
  const input = useRef(null);
  const navigate = useNavigate();
  const listId = useId();
  const [query, setQuery] = useState("");
  const [active, setActive] = useState(0);
  const [jobs, setJobs] = useState(null);

  useEffect(() => {
    const d = dialog.current;
    if (!d) return;
    if (open && !d.open) {
      d.showModal();
      input.current?.focus();
    } else if (!open && d.open) {
      d.close();
    }
  }, [open]);

  // Job names load the first time the palette opens, then stay cached.
  useEffect(() => {
    if (!open || jobs) return;
    axios.get(`${API}/api/v1/glue/jobs`)
      .then(res => setJobs(res.data.jobs.map(j => j.name)))
      .catch(() => setJobs([]));
  }, [open, jobs]);

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const match = (label) => !q || label.toLowerCase().includes(q);
    return [
      { label: "Pages", items: pages.filter(p => match(p.label)).map(p => ({ ...p, run: () => navigate(p.to) })) },
      {
        label: "Jobs",
        items: (jobs ?? []).filter(match).map(name => ({
          label: name, icon: "activity", run: () => navigate(`/app/dashboard?job=${encodeURIComponent(name)}`),
        })),
      },
      { label: "Actions", items: match("Sign out") ? [{ label: "Sign out", icon: "logout", run: onLogout }] : [] },
    ].filter(g => g.items.length);
  }, [query, pages, jobs, navigate, onLogout]);

  const flat = groups.flatMap(g => g.items);
  const current = Math.min(active, Math.max(flat.length - 1, 0));
  const optionId = (i) => `${listId}-opt-${i}`;

  const close = () => {
    setQuery("");
    setActive(0);
    onClose();
  };

  const run = (item) => {
    close();
    item.run();
  };

  const onKeyDown = (e) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!flat.length) return;
      const step = e.key === "ArrowDown" ? 1 : -1;
      const next = (current + step + flat.length) % flat.length;
      setActive(next);
      document.getElementById(optionId(next))?.scrollIntoView?.({ block: "nearest" });
    } else if (e.key === "Enter" && flat[current]) {
      e.preventDefault();
      run(flat[current]);
    }
  };

  let index = -1;
  return (
    <dialog
      ref={dialog}
      className="palette"
      aria-label="Quick actions"
      onClose={close}
      onClick={(e) => { if (e.target === dialog.current) close(); }} // click on the backdrop
    >
      <div className="palette-search">
        <Icon name="search" size={18} />
        <input
          ref={input}
          role="combobox"
          aria-expanded="true"
          aria-controls={listId}
          aria-activedescendant={flat.length ? optionId(current) : undefined}
          aria-autocomplete="list"
          aria-label="Search pages, jobs and actions"
          placeholder="Search pages, jobs and actions"
          value={query}
          onChange={e => { setQuery(e.target.value); setActive(0); }}
          onKeyDown={onKeyDown}
        />
        <kbd>Esc</kbd>
      </div>

      <div className="palette-list" id={listId} role="listbox" aria-label="Results">
        {groups.map(g => (
          <div key={g.label} role="group" aria-label={g.label}>
            <p className="palette-group" aria-hidden="true">{g.label}</p>
            {g.items.map(item => {
              index += 1;
              const i = index;
              return (
                <div
                  key={`${g.label}-${item.label}`}
                  id={optionId(i)}
                  role="option"
                  aria-selected={i === current}
                  className="palette-option"
                  onMouseMove={() => setActive(i)}
                  onClick={() => run(item)}
                >
                  <Icon name={item.icon} size={16} />
                  <span>{item.label}</span>
                </div>
              );
            })}
          </div>
        ))}
        {!flat.length && <p className="palette-empty">No matches for “{query}”.</p>}
      </div>
    </dialog>
  );
}
