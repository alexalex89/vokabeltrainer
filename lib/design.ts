/** Zwei wählbare Designs (ALE-89). Die Wahl liegt in einem Cookie, damit das Layout sie serverseitig setzt (kein Aufblitzen). */
export const DESIGNS = ["klassisch", "bunt"] as const;
export type Design = (typeof DESIGNS)[number];

export const DESIGN_LABELS: Record<Design, string> = { klassisch: "Klassisch", bunt: "Bunt" };

// Mit Präfix, damit nichts mit Cookies des Login-Proxys auf derselben Domain kollidiert
export const DESIGN_COOKIE = "vt_design";
export const SOUND_COOKIE = "vt_sound";

/** Farbe der Statusleiste = Seitenhintergrund des Designs (`--background` in app/globals.css). */
export const THEME_COLORS: Record<Design, string> = { klassisch: "#ffffff", bunt: "#f5f3ff" };

export function parseDesign(value: string | undefined): Design {
  return (DESIGNS as readonly string[]).includes(value ?? "") ? (value as Design) : "klassisch";
}

/** Ton ist an, solange er nicht ausdrücklich ausgeschaltet wurde. */
export function parseSound(value: string | undefined): boolean {
  return value !== "off";
}

export const COOKIE_MAX_AGE = 60 * 60 * 24 * 365;

/** Nur Notlösung, wenn /api/design nicht erreichbar ist: Safari hält per Skript gesetzte Cookies höchstens 7 Tage. */
export function cookieString(name: string, value: string, secure: boolean): string {
  return `${name}=${value}; path=/; max-age=${COOKIE_MAX_AGE}; samesite=lax${secure ? "; secure" : ""}`;
}

/** Kurze Zusprüche nach einer richtigen Antwort, nur im Design „Bunt“. */
export const PRAISES = ["Stark!", "Weiter so!", "Sitzt!", "Genau!", "Top!", "Läuft!"] as const;

export function pickPraise(random: () => number = Math.random): string {
  return PRAISES[Math.min(PRAISES.length - 1, Math.floor(random() * PRAISES.length))];
}

/** Lob für die Abschluss-Ansicht, abhängig vom Anteil richtiger Antworten. */
export function completionPraise(correct: number, total: number): string {
  const share = total > 0 ? correct / total : 0;
  if (share >= 0.9) return "Klasse gemacht!";
  if (share >= 0.6) return "Gut gemacht!";
  return "Dranbleiben – das wird!";
}
