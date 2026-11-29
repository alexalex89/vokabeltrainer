import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import {
  DESIGNS,
  DESIGN_COOKIE,
  PRAISES,
  SOUND_COOKIE,
  THEME_COLORS,
  completionPraise,
  cookieString,
  parseDesign,
  parseSound,
  pickPraise,
} from "@/lib/design";

const css = readFileSync(path.join(__dirname, "../app/globals.css"), "utf8");

describe("parseDesign / parseSound", () => {
  it("falls back to the classic design for missing or unknown values", () => {
    expect(parseDesign(undefined)).toBe("klassisch");
    expect(parseDesign("")).toBe("klassisch");
    expect(parseDesign("neon")).toBe("klassisch");
    expect(parseDesign("bunt")).toBe("bunt");
    expect(parseDesign("klassisch")).toBe("klassisch");
  });

  it("keeps the sound on unless it was switched off", () => {
    expect(parseSound(undefined)).toBe(true);
    expect(parseSound("on")).toBe(true);
    expect(parseSound("xyz")).toBe(true);
    expect(parseSound("off")).toBe(false);
  });
});

describe("cookieString", () => {
  it("stores the choice for a year on the whole site", () => {
    expect(cookieString(DESIGN_COOKIE, "bunt", false)).toBe(`${DESIGN_COOKIE}=bunt; path=/; max-age=31536000; samesite=lax`);
  });

  it("marks the cookie secure only over https", () => {
    expect(cookieString(SOUND_COOKIE, "off", true)).toBe(`${SOUND_COOKIE}=off; path=/; max-age=31536000; samesite=lax; secure`);
  });

  it("uses prefixed names that do not collide with the login proxy", () => {
    expect(DESIGN_COOKIE).toBe("vt_design");
    expect(SOUND_COOKIE).toBe("vt_sound");
  });
});

describe("praise", () => {
  it("picks a short praise from the list", () => {
    expect(pickPraise(() => 0)).toBe(PRAISES[0]);
    expect(pickPraise(() => 0.9999)).toBe(PRAISES[PRAISES.length - 1]);
    expect(PRAISES).toContain("Stark!");
    expect(PRAISES).toContain("Weiter so!");
  });

  it("praises the end of a session depending on the share of correct answers", () => {
    expect(completionPraise(15, 15)).toBe("Klasse gemacht!");
    expect(completionPraise(14, 15)).toBe("Klasse gemacht!");
    expect(completionPraise(10, 15)).toBe("Gut gemacht!");
    expect(completionPraise(3, 15)).toBe("Dranbleiben – das wird!");
    expect(completionPraise(0, 0)).toBe("Dranbleiben – das wird!");
  });
});

describe("theme colours", () => {
  it("match the page background of each design", () => {
    expect(DESIGNS).toEqual(["klassisch", "bunt"]);
    expect(THEME_COLORS.klassisch).toBe("#ffffff");
    const bunt = css.match(/\[data-design="bunt"\]\s*\{([^}]*)\}/)?.[1] ?? "";
    expect(bunt).toMatch(new RegExp(`--background:\\s*${THEME_COLORS.bunt};`));
  });
});

describe("reduced motion in CSS", () => {
  it("switches all feedback animations off as a second safeguard", () => {
    const block = css.match(/@media \(prefers-reduced-motion: reduce\)\s*\{([\s\S]*?)\n\}/)?.[1] ?? "";
    for (const cls of ["animate-pop", "animate-shake", "animate-glow"]) expect(block).toContain(cls);
    expect(block).toMatch(/animation:\s*none/);
  });
});
