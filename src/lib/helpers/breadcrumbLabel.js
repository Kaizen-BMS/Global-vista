"use client";
import { useEffect, useSyncExternalStore } from "react";
import { usePathname } from "next/navigation";

// Breadcrumbs is generic/path-based and has no idea what a dynamic [id]
// segment actually refers to, so every detail page's final crumb used to
// fall back to the literal word "Details". A detail page instead registers
// its own entity's display name here for its current path; Breadcrumbs
// reads it back reactively and prefers it over humanize()/"Details".
const labels = new Map();
const listeners = new Set();
function emit() { listeners.forEach((fn) => fn()); }

/** Call from a detail page/component with the human-readable name of the
 * entity it's showing (a group's display_name, a lead's name, a workshop's
 * title, a session's subject). No-ops while `label` is falsy/still loading. */
export function useBreadcrumbLabel(label) {
  const pathname = usePathname();
  useEffect(() => {
    if (!label) return undefined;
    labels.set(pathname, label);
    emit();
    return () => { labels.delete(pathname); emit(); };
  }, [pathname, label]);
}

export function useRegisteredBreadcrumbLabel(path) {
  return useSyncExternalStore(
    (onChange) => { listeners.add(onChange); return () => listeners.delete(onChange); },
    () => labels.get(path),
    () => undefined
  );
}
