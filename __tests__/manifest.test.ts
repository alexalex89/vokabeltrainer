import { describe, it, expect } from "vitest";
import { readFileSync, existsSync } from "fs";
import path from "path";

const publicDir = path.join(__dirname, "..", "public");

function pngSize(file: string): string {
  const buf = readFileSync(file);
  expect(buf.subarray(1, 4).toString("ascii")).toBe("PNG");
  return `${buf.readUInt32BE(16)}x${buf.readUInt32BE(20)}`;
}

describe("web app manifest", () => {
  const manifest = JSON.parse(readFileSync(path.join(publicDir, "manifest.webmanifest"), "utf8"));

  it("makes the app installable in standalone mode", () => {
    expect(manifest).toMatchObject({
      name: "Vokabeltrainer",
      start_url: "/",
      scope: "/",
      display: "standalone",
      theme_color: "#ffffff",
      background_color: "#ffffff",
    });
    expect(manifest.short_name.length).toBeLessThanOrEqual(12);
  });

  it("references existing PNG icons of the declared size, including a maskable one", () => {
    const sizes = manifest.icons.map((i: { sizes: string }) => i.sizes);
    expect(sizes).toEqual(expect.arrayContaining(["192x192", "512x512"]));
    expect(manifest.icons.some((i: { purpose?: string }) => i.purpose === "maskable")).toBe(true);
    for (const icon of manifest.icons) {
      const file = path.join(publicDir, icon.src);
      expect(existsSync(file), icon.src).toBe(true);
      expect(icon.type).toBe("image/png");
      expect(pngSize(file)).toBe(icon.sizes);
    }
  });

  it("ships an apple touch icon and the SVG favicon", () => {
    expect(pngSize(path.join(publicDir, "icons", "apple-touch-icon.png"))).toBe("180x180");
    expect(existsSync(path.join(publicDir, "icons", "icon.svg"))).toBe(true);
  });
});
