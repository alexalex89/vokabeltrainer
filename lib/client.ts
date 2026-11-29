/**
 * Fehler, die ein Neuladen der Seite beheben kann: abgelaufene Anmeldung am Login-Proxy (Pangolin)
 * oder keine Verbindung. In der installierten App gibt es keinen Neu-laden-Knopf des Browsers.
 */
export class ReloadableError extends Error {
  constructor(
    readonly kind: "session" | "offline",
    message: string,
  ) {
    super(message);
    this.name = "ReloadableError";
  }
}

/** fetch-Helfer für Client-Komponenten: wirft eine lesbare Fehlermeldung. */
export async function api<T>(url: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    // Eigene API-Routen leiten nie um. Eine Weiterleitung kommt vom Login-Proxy, wenn die Sitzung abgelaufen ist;
    // ihr zu folgen, endet cross-origin in einem CORS-Fehler, der sich nicht von "offline" unterscheiden ließe.
    res = await fetch(url, { redirect: "manual", ...init });
  } catch {
    throw new ReloadableError("offline", "Keine Verbindung zum Server. Bitte prüfe die Internetverbindung.");
  }
  // Fehlende Verwaltungsrechte meldet die App (proxy.ts) als 403 mit error "Forbidden". Jede andere 401/403
  // kommt vom Login-Proxy, der bei fetch statt umzuleiten auch so antworten kann.
  if (res.status === 403) {
    const forbidden = await forbiddenDetails(res);
    if (forbidden) throw new Error(forbidden);
  }
  if (res.type === "opaqueredirect" || res.status === 401 || res.status === 403) {
    throw new ReloadableError("session", "Deine Anmeldung ist abgelaufen.");
  }
  if (!res.ok) {
    let message = `Fehler ${res.status}`;
    try {
      const body = await res.json();
      message = body.details ?? body.error ?? message;
    } catch {
      // keine JSON-Antwort
    }
    throw new Error(message);
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

async function forbiddenDetails(res: Response): Promise<string | null> {
  try {
    const body = await res.clone().json();
    return body?.error === "Forbidden" && typeof body.details === "string" ? body.details : null;
  } catch {
    return null;
  }
}

export function jsonInit(method: string, body: unknown): RequestInit {
  return { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) };
}
