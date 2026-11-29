// Minimaler Service Worker: zeigt eine verständliche Seite, wenn eine Navigation ohne Verbindung scheitert.
// Er cacht nichts (keine API-Antworten, keine Seiten) und fängt nur Navigationen ab.
// Zum Entfernen: diese Datei durch einen Worker ersetzen, der self.registration.unregister() aufruft.

const OFFLINE_HTML = `<!doctype html>
<html lang="de">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#ffffff">
<title>Keine Verbindung – Vokabeltrainer</title>
<style>
  body { margin: 0; min-height: 100dvh; display: flex; align-items: center; justify-content: center;
    font-family: system-ui, -apple-system, sans-serif; color: #171717; background: #fff;
    padding: max(1.5rem, env(safe-area-inset-top)) 1.5rem max(1.5rem, env(safe-area-inset-bottom)); box-sizing: border-box; }
  main { max-width: 24rem; text-align: center; }
  h1 { font-size: 1.5rem; margin: 0 0 0.75rem; }
  p { color: #525252; line-height: 1.5; margin: 0 0 1.5rem; }
  button { font: inherit; font-weight: 600; min-height: 44px; padding: 0 1.5rem; border: 0; border-radius: 0.5rem;
    background: #262626; color: #fff; }
</style>
</head>
<body>
<main>
  <h1>Keine Verbindung</h1>
  <p>Der Vokabeltrainer braucht eine Internetverbindung, weil die Antworten auf dem Server geprüft werden. Bitte prüfe die Verbindung.</p>
  <button type="button" onclick="location.reload()">Erneut versuchen</button>
</main>
</body>
</html>`;

function offlineResponse() {
  return new Response(OFFLINE_HTML, { status: 503, headers: { "Content-Type": "text/html; charset=utf-8" } });
}

self.addEventListener("install", () => {
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET" || request.mode !== "navigate") return;
  event.respondWith(fetch(request).catch(() => offlineResponse()));
});
