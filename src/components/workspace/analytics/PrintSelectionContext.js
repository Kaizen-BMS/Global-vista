"use client";
import { createContext, useContext, useState } from "react";

/**
 * Owner-only "choose what to print" for Project UDAAN Insights — tracked as
 * an EXCLUDE set (not include), so the default with no provider/selection
 * made is "print everything", matching the plain single-button behaviour a
 * Principal still gets. A section's PrintableSection wrapper stays fully
 * visible on screen either way — only print:hidden toggles, so unchecking a
 * box never changes what you see while browsing, only what comes out on paper.
 */
const Ctx = createContext(null);

export function PrintSelectionProvider({ children }) {
  const [excluded, setExcluded] = useState(() => new Set());
  function toggle(key) {
    setExcluded((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }
  return <Ctx.Provider value={{ excluded, toggle }}>{children}</Ctx.Provider>;
}

export function usePrintSelection() {
  return useContext(Ctx) || { excluded: new Set(), toggle: () => {} };
}

export function PrintableSection({ sectionKey, children }) {
  const { excluded } = usePrintSelection();
  return <div className={excluded.has(sectionKey) ? "print:hidden" : undefined}>{children}</div>;
}
