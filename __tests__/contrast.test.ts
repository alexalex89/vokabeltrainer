import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

// WCAG AA (4,5:1) für die Farbpaare, die die App tatsächlich als Text auf Fläche nutzt (ALE-89).
const css = readFileSync(path.join(__dirname, "../app/globals.css"), "utf8");

function block(selector: string): Record<string, string> {
  const escaped = selector.replace(/[[\]"]/g, "\\$&");
  const body = css.match(new RegExp(`(?:^|\\n)${escaped}\\s*\\{([^}]*)\\}`))?.[1];
  if (!body) throw new Error(`Block ${selector} fehlt`);
  return Object.fromEntries([...body.matchAll(/--([\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]));
}

type Rgb = [number, number, number];

function oklchToLinearRgb(l: number, c: number, h: number): Rgb {
  const a = c * Math.cos((h * Math.PI) / 180);
  const b = c * Math.sin((h * Math.PI) / 180);
  const l_ = (l + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m_ = (l - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s_ = (l - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const clamp = (v: number) => Math.min(1, Math.max(0, v));
  return [
    clamp(4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_),
    clamp(-1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_),
    clamp(-0.0041960863 * l_ - 0.7034186147 * m_ + 1.707614701 * s_),
  ];
}

function linearRgb(value: string): Rgb {
  const hex = value.match(/^#([0-9a-f]{6})$/i)?.[1];
  if (hex) {
    return [0, 2, 4].map((i) => {
      const v = parseInt(hex.slice(i, i + 2), 16) / 255;
      return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
    }) as Rgb;
  }
  const ok = value.match(/^oklch\(([\d.]+) ([\d.]+) ([\d.]+)\)$/);
  if (ok) return oklchToLinearRgb(Number(ok[1]), Number(ok[2]), Number(ok[3]));
  throw new Error(`Unbekannte Farbe ${value}`);
}

const luminance = (v: string) => {
  const [r, g, b] = linearRgb(v);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

function contrast(a: string, b: string) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

const root = block(":root");
const bunt = { ...root, ...block('[data-design="bunt"]') };
const WHITE = "#ffffff";

const sharedPairs: [string, string][] = [
  ["foreground", "background"],
  ["card-foreground", "card"],
  ["primary-foreground", "primary"],
  ["secondary-foreground", "secondary"],
  ["accent-foreground", "accent"],
  ["muted-foreground", "background"],
  ["muted-foreground", "card"],
  ["success", "card"],
  ["success", "background"],
  ["destructive", "card"],
  ["destructive", "background"],
  ["primary", "background"],
  ["primary", "card"],
];

describe.each([
  ["klassisch", root, sharedPairs],
  // Klassisch bewusst ohne muted-foreground/muted (4,34:1): bestehender Zustand, AC1 (Klassisch unverändert) hat Vorrang.
  // Es betrifft nur den Platzhalter eines nach dem Prüfen leer gebliebenen, nur lesbaren Felds. Offener Punkt im PR.
  ["bunt", bunt, [...sharedPairs, ["muted-foreground", "muted"]] as [string, string][]],
])("text contrast in design %s", (_name, tokens, pairs) => {
  it.each(pairs)("%s on %s is at least 4.5:1", (fg, bg) => {
    expect(contrast(tokens[fg], tokens[bg])).toBeGreaterThanOrEqual(4.5);
  });
});

describe("language accents in design bunt", () => {
  it.each(["lang-latein", "lang-englisch", "lang-franzoesisch"])("%s works as text on cards and background and behind white text", (token) => {
    expect(contrast(bunt[token], bunt.card)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(bunt[token], bunt.background)).toBeGreaterThanOrEqual(4.5);
    expect(contrast(WHITE, bunt[token])).toBeGreaterThanOrEqual(4.5);
  });
});
