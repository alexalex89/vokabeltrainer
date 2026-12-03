import { timingSafeEqual } from "node:crypto";
import { headers } from "next/headers";

/**
 * Rollen aus dem Login-Proxy (Pangolin). Pangolin setzt `Remote-Role` nur bei Anmeldung mit einem
 * Pangolin-Benutzer, bei mehreren Rollen kommagetrennt ("Vokabeln, Admin"). Vom Client mitgeschickte
 * `Remote-*`-Header entfernt Pangolin vorher. Der Header ist deshalb nur vertrauenswürdig, solange
 * die App ausschließlich über Pangolin erreichbar ist (siehe README, Abschnitt Anmeldung).
 *
 * Verwalten darf nur die Rolle "Admin". Lernen und die Statistik brauchen einen Pangolin-Benutzer (`Remote-User`,
 * ALE-91): Jeder hat seinen eigenen Lernstand; ohne Benutzer (PIN, Passwort, Freigabelink) gibt es nur eine Meldung.
 * Die API schützt `proxy.ts`. Mutationen laufen nur über `/api`; eine Server Action oder andere Mutation
 * außerhalb von `/api` läuft nicht durch den Proxy und muss `canManage` selbst prüfen.
 */
export const REMOTE_ROLE_HEADER = "remote-role";
/** Pangolin-Benutzer (ALE-91): Schlüssel für den eigenen Lernstand. Fehlt bei PIN, Passwort und Freigabelink. */
export const REMOTE_USER_HEADER = "remote-user";
export const REMOTE_NAME_HEADER = "remote-name";
/** Schlüssel für Automationen ohne Pangolin-Benutzer (z. B. Agents), gleichwertig zur Rolle Admin. Pangolin reicht ihn unverändert durch. */
export const API_KEY_HEADER = "x-api-key";
const MAX_REMOTE_USER_LENGTH = 200;
const ADMIN_ROLE = "admin";

export function isAdminRole(value: string | null): boolean {
  if (!value) return false;
  return value.split(",").some((role) => role.trim().toLowerCase() === ADMIN_ROLE);
}

/** Stimmt `X-Api-Key` mit `ADMIN_API_KEY` überein? Ohne gesetzten Key ist der Zugang abgeschaltet. */
function hasAdminApiKey(requestHeaders: Headers): boolean {
  const expected = process.env.ADMIN_API_KEY;
  const sent = requestHeaders.get(API_KEY_HEADER);
  if (!expected || !sent) return false;
  const a = Buffer.from(sent);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export function canManage(requestHeaders: Headers): boolean {
  return isAdminRole(requestHeaders.get(REMOTE_ROLE_HEADER)) || hasAdminApiKey(requestHeaders);
}

/** Für Server-Komponenten: darf die aktuelle Anfrage verwalten? */
export async function canManageRequest(): Promise<boolean> {
  return canManage(await headers());
}

/**
 * Node liest Header-Bytes als latin1. Pangolin schickt UTF-8, ein "ü" käme sonst als "Ã¼" an. Ergibt die
 * Umdeutung kein gültiges UTF-8 (Ersatzzeichen), bleibt der Wert unverändert.
 */
export function decodeHeader(value: string): string {
  if (!/[\u0080-\u00ff]/.test(value) || /[^\u0000-\u00ff]/.test(value)) return value;
  const decoded = Buffer.from(value, "latin1").toString("utf8");
  return decoded.includes("\uFFFD") ? value : decoded;
}

function headerValue(requestHeaders: Headers, name: string): string | null {
  const raw = requestHeaders.get(name);
  const value = raw === null ? "" : decodeHeader(raw).trim();
  return value ? value : null;
}

/** Der angemeldete Pangolin-Benutzer oder null (kein Benutzer, leer oder unplausibel lang). */
export function remoteUser(requestHeaders: Headers): string | null {
  const value = headerValue(requestHeaders, REMOTE_USER_HEADER);
  return value && value.length <= MAX_REMOTE_USER_LENGTH ? value : null;
}

/** Anzeigename aus `Remote-Name`, sonst der Benutzername. */
export function remoteDisplayName(requestHeaders: Headers, user: string): string {
  return headerValue(requestHeaders, REMOTE_NAME_HEADER)?.slice(0, MAX_REMOTE_USER_LENGTH) ?? user;
}
