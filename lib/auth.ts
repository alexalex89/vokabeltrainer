import { headers } from "next/headers";

/**
 * Rollen aus dem Login-Proxy (Pangolin). Pangolin setzt `Remote-Role` nur bei Anmeldung mit einem
 * Pangolin-Benutzer, bei mehreren Rollen kommagetrennt ("Vokabeln, Admin"). Vom Client mitgeschickte
 * `Remote-*`-Header entfernt Pangolin vorher. Der Header ist deshalb nur vertrauenswürdig, solange
 * die App ausschließlich über Pangolin erreichbar ist (siehe README, Abschnitt Anmeldung).
 *
 * Verwalten darf nur die Rolle "Admin". Alle anderen, auch ohne Rolle, dürfen lernen und die Statistik sehen.
 * Die API schützt `proxy.ts`. Mutationen laufen nur über `/api`; eine Server Action oder andere Mutation
 * außerhalb von `/api` läuft nicht durch den Proxy und muss `canManage` selbst prüfen.
 */
export const REMOTE_ROLE_HEADER = "remote-role";
const ADMIN_ROLE = "admin";

export function isAdminRole(value: string | null): boolean {
  if (!value) return false;
  return value.split(",").some((role) => role.trim().toLowerCase() === ADMIN_ROLE);
}

export function canManage(requestHeaders: Headers): boolean {
  return isAdminRole(requestHeaders.get(REMOTE_ROLE_HEADER));
}

/** Für Server-Komponenten: darf die aktuelle Anfrage verwalten? */
export async function canManageRequest(): Promise<boolean> {
  return canManage(await headers());
}
