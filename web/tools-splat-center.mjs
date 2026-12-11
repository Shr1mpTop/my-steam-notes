/* parse .splat rows (32B: pos3f, scale3f, rgba4b, rot4b) and print the
   splat-cloud centroid + bounds — feeds the portal's default camera poses */
import { readFileSync } from "node:fs";
const file = process.argv[2];
const buf = readFileSync(file);
const n = Math.floor(buf.length / 32);
let cx = 0, cy = 0, cz = 0;
const min = [Infinity, Infinity, Infinity], max = [-Infinity, -Infinity, -Infinity];
for (let i = 0; i < n; i++) {
  const x = buf.readFloatLE(i * 32), y = buf.readFloatLE(i * 32 + 4), z = buf.readFloatLE(i * 32 + 8);
  cx += x; cy += y; cz += z;
  if (x < min[0]) min[0] = x; if (x > max[0]) max[0] = x;
  if (y < min[1]) min[1] = y; if (y > max[1]) max[1] = y;
  if (z < min[2]) min[2] = z; if (z > max[2]) max[2] = z;
}
const size = [max[0] - min[0], max[1] - min[1], max[2] - min[2]];
console.log(file);
console.log(`splats=${n} centroid=(${cx / n .toFixed(2)}, ${cy / n .toFixed(2)}, ${cz / n .toFixed(2)})`);
console.log(`bounds min=(${min.map((v) => v.toFixed(2)).join(", ")}) max=(${max.map((v) => v.toFixed(2)).join(", ")})`);
console.log(`size=(${size.map((v) => v.toFixed(2)).join(", ")})`);
