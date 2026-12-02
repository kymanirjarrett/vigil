// Shown next to the Cmd K / Ctrl K quick-actions shortcut.
const IS_MAC = typeof navigator !== "undefined" && /Mac|iPhone|iPad/.test(navigator.platform ?? "");
export const SHORTCUT_LABEL = IS_MAC ? "⌘K" : "Ctrl K";
