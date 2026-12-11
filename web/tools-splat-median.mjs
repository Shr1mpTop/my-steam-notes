/* median-based splat cloud center (mean gets pulled by outlier floaters) */
import { readFileSync } from "node:fs";
const file = process.argv[2];
const buf = readFileSync(file);
const n = Math.floor(buf.length / 32);
const xs = [], ys = [], zs = [];
for (let i = 0; i < n; i++) {
  xs.push(buf.readFloatLE(i * 32));
  ys.push(buf.readFloatLE(i * 32 + 4));
  zs.push(buf.readFloatLE(i * 32 + 8));
}
const med = (a) => { const s = a.slice().sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
console.log(`${file}`);
console.log(`median=(${med(xs).toFixed(2)}, ${med(ys).toFixed(2)}, ${med(zs).toFixed(2)})`);
const q = (a, p) => { const s = a.slice().sort((x, y) => x - y); return s[Math.floor(s.length * p)]; };
console.log(`dense core x:[${q(xs, 0.1).toFixed(2)}..${q(xs, 0.9).toFixed(2)}] y:[${q(ys, 0.1).toFixed(2)}..${q(ys, 0.9).toFixed(2)}] z:[${q(zs, 0.1).toFixed(2)}..${q(zs, 0.9).toFixed(2)}]`);
