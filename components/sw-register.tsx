"use client";

import { useEffect } from "react";

/** Registriert den Service Worker für die Offline-Meldung (nur im Produktions-Build). */
export function ServiceWorkerRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js").catch(() => {
      // z. B. hinter dem Login-Proxy ohne Sitzung – die App funktioniert auch ohne
    });
  }, []);
  return null;
}
