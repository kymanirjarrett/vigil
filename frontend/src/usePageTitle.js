import { useEffect } from "react";

// Each screen names the tab, so history, bookmarks and screen readers know where you are.
export default function usePageTitle(title) {
  useEffect(() => {
    document.title = title ? `${title} · Vigil` : "Vigil";
  }, [title]);
}
