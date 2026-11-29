"use client";

import { useSyncExternalStore } from "react";

const QUERY = "(prefers-reduced-motion: reduce)";

function subscribe(onChange: () => void) {
  if (typeof window.matchMedia !== "function") return () => {};
  const mql = window.matchMedia(QUERY);
  mql.addEventListener("change", onChange);
  return () => mql.removeEventListener("change", onChange);
}

// Ohne matchMedia (Server, ältere Umgebungen) gilt „reduziert“: lieber keine Animation als eine ungewollte
const getSnapshot = () => (typeof window.matchMedia === "function" ? window.matchMedia(QUERY).matches : true);
const getServerSnapshot = () => true;

/** true, wenn das System reduzierte Bewegung wünscht – dann entfallen alle Feedback-Animationen (ALE-89). */
export function useReducedMotion(): boolean {
  return useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
}
