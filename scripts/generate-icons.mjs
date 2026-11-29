// Erzeugt die App-Icons unter public/icons/ (Ergebnis ist eingecheckt; nur nach Änderungen am Motiv ausführen).
// sharp kommt als transitive Abhängigkeit mit Next.js, daher createRequire aus dem next-Paket statt eigener Abhängigkeit.
// Aufruf: node scripts/generate-icons.mjs
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(createRequire(import.meta.url).resolve("next/package.json"));
const sharp = require("sharp");

const BLUE = "#2a78d6";
const out = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "public", "icons");

/** Motiv: zwei Karteikarten mit Haken. `scale` verkleinert es um die Mitte (Safe-Zone für maskable). */
function svg({ rounded, scale = 1 }) {
  const t = 256 * (1 - scale);
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512"${rounded ? ' rx="104"' : ""} fill="${BLUE}"/>
  <g transform="translate(${t} ${t}) scale(${scale})">
    <rect x="142" y="104" width="248" height="304" rx="28" fill="#ffffff" opacity="0.45" transform="rotate(8 266 256)"/>
    <rect x="122" y="104" width="248" height="304" rx="28" fill="#ffffff"/>
    <path d="M178 262 l52 52 l104 -116" fill="none" stroke="${BLUE}" stroke-width="40" stroke-linecap="round" stroke-linejoin="round"/>
  </g>
</svg>
`;
}

mkdirSync(out, { recursive: true });
const favicon = svg({ rounded: true });
writeFileSync(path.join(out, "icon.svg"), favicon);

const png = (source, size, file) => sharp(Buffer.from(source)).resize(size, size).png().toFile(path.join(out, file));
await png(favicon, 192, "icon-192.png");
await png(favicon, 512, "icon-512.png");
// maskable: randlos, Motiv innerhalb des 80-%-Kreises
await png(svg({ rounded: false, scale: 0.8 }), 512, "icon-maskable-512.png");
// iOS rundet selbst und füllt Transparenz schwarz → randlos und deckend
await png(svg({ rounded: false }), 180, "apple-touch-icon.png");
console.log("Icons geschrieben nach", out);
