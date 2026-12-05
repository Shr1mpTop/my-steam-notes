// One-off generator: render text in the Isometric1 FIGlet font (downloaded
// from patorjk.com/software/taag) so the deck can hardcode authentic ASCII
// block letters without shipping a runtime font parser.
//   node scripts/ascii-brand.mjs "STEAM DECK" ../src/deck/ascii-brand.txt
import { readFileSync, writeFileSync } from "node:fs";

const fontPath = new URL("./Isometric1.flf", import.meta.url);
const text = process.argv[2] ?? "STEAM DECK";

const raw = readFileSync(fontPath, "utf-8").split(/\r?\n/);
const header = raw[0].split(/\s+/);
const hardblank = header[0].slice(5) || "$";
const height = parseInt(header[1], 10);
const commentLines = parseInt(header[5], 10);

let i = 1 + commentLines;
const glyphs = new Map();
for (let code = 32; code < 127 && i < raw.length; code++) {
  const lines = [];
  for (let l = 0; l < height; l++, i++) {
    let line = raw[i] ?? "";
    // strip 1-2 trailing endmarks ('@' or '#')
    line = line.replace(/[@#]{1,2}$/, "");
    lines.push([...line].map((c) => (c === hardblank ? " " : c)).join(""));
  }
  glyphs.set(code, lines);
}

const out = Array.from({ length: height }, () => "");
for (const ch of text) {
  const g = glyphs.get(ch.charCodeAt(0)) ?? glyphs.get(63) /* ? */;
  if (!g) continue;
  for (let l = 0; l < height; l++) out[l] += g[l] + " ";
}
const art = out.map((l) => l.replace(/\s+$/, "")).join("\n");
const dest = process.argv[3];
if (dest) writeFileSync(dest, art + "\n", "utf-8");
console.log(art);
