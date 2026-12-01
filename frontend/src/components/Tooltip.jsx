import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

const GAP_PX = 8;
const CLOSE_DELAY_MS = 120; // time to move the pointer across the gap onto the tooltip

/**
 * Tooltip for an icon-only control, following WCAG 1.4.13 (content on hover or focus):
 * shows on hover and keyboard focus, closes with Escape, and stays open while the
 * pointer is over it. It also hides on click, since the control may move or change
 * label. The child must already have an accessible name (aria-label); the tooltip
 * repeats that name, so it is hidden from screen readers.
 *
 * Rendered in a portal with fixed positioning so overflow: hidden on the sidebar
 * can't clip it.
 */
export default function Tooltip({ label, placement = "right", disabled = false, children }) {
  const [anchor, setAnchor] = useState(null);
  const timer = useRef();

  // The wrapper has no box of its own (display: contents), so measure the control.
  const show  = (e) => {
    clearTimeout(timer.current);
    setAnchor(e.currentTarget.firstElementChild.getBoundingClientRect());
  };
  const keep  = () => clearTimeout(timer.current);
  const hide  = () => { clearTimeout(timer.current); setAnchor(null); };
  const leave = () => { timer.current = setTimeout(hide, CLOSE_DELAY_MS); };

  useEffect(() => {
    if (!anchor) return;
    const onKey = (e) => { if (e.key === "Escape") setAnchor(null); };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [anchor]);

  useEffect(() => () => clearTimeout(timer.current), []);

  const position = placement === "bottom"
    ? { left: anchor?.left + anchor?.width / 2, top: anchor?.bottom + GAP_PX }
    : { left: anchor?.right + GAP_PX, top: anchor?.top + anchor?.height / 2 };

  return (
    <>
      <span
        className="tooltip-anchor"
        onMouseEnter={disabled ? undefined : show}
        onMouseLeave={disabled ? undefined : leave}
        onFocus={disabled ? undefined : show}
        onBlur={disabled ? undefined : hide}
        onClick={disabled ? undefined : hide}
      >
        {children}
      </span>
      {anchor && !disabled && createPortal(
        <div
          role="tooltip"
          aria-hidden="true"
          className={`tooltip tooltip-${placement}`}
          style={position}
          onMouseEnter={keep}
          onMouseLeave={leave}
        >
          {label}
        </div>,
        document.body,
      )}
    </>
  );
}
