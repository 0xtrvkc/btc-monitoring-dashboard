// Headless check of the correlation / cointegration numbers (js/coint.js).
// Usage: node scripts/check_coint.mjs [pairs]
//   default: self-tests on simulated data, then one row per indicator vs price
//   pairs:   also print the pairwise Engle-Granger p-value matrix of price and anchors
import { readFileSync, readdirSync } from 'node:fs';
import { buildModel } from '../js/engine.js';
import { INDICATORS } from '../js/config.js';
import { adf, engleGranger, mackinnonP, critical, priceRelation, cointMatrix, ols } from '../js/coint.js';

const assert = (ok, msg) => { if (!ok) throw new Error('check failed: ' + msg); };

// ───────── self-tests on known cases ─────────
// MacKinnon p at its own 5% critical values.
assert(Math.abs(mackinnonP(-2.86, 1) - 0.05) < 0.005, `ADF p(−2.86) = ${mackinnonP(-2.86, 1)}`);
assert(Math.abs(mackinnonP(-3.34, 2) - 0.05) < 0.005, `EG p(−3.34) = ${mackinnonP(-3.34, 2)}`);
assert(Math.abs(critical(1, 1e9) + 2.8615) < 1e-3 && Math.abs(critical(2, 1e9) + 3.3361) < 1e-3, 'asymptotic critical values');
// OLS recovers known coefficients.
{
  const X = [], y = [];
  for (let t = 0; t < 200; t++) { const a = Math.sin(t), b = Math.cos(t * 0.7); X.push([1, a, b]); y.push(2 - 3 * a + 0.5 * b); }
  const R = ols(X, y);
  assert(Math.abs(R.beta[0] - 2) < 1e-9 && Math.abs(R.beta[1] + 3) < 1e-9 && Math.abs(R.beta[2] - 0.5) < 1e-9, 'OLS coefficients');
}
// Seeded simulations: unit root vs stationary vs cointegrated.
let seed = 12345;
const rnd = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
const gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(2 * Math.PI * rnd());
const walk = n => { const a = [0]; for (let t = 1; t < n; t++) a.push(a[t - 1] + gauss()); return a; };
const ar = (n, phi) => { const a = [0]; for (let t = 1; t < n; t++) a.push(phi * a[t - 1] + gauss()); return a; };
let rwReject = 0, arReject = 0, egReject = 0, spurReject = 0;
const R = 200;
for (let r = 0; r < R; r++) {
  if (adf(walk(500)).p < 0.05) rwReject++;
  if (adf(ar(500, 0.5)).p < 0.05) arReject++;
  const x = walk(500), y = x.map((v, t) => 1 + 0.8 * v + gauss() * 0.5);
  if (engleGranger(y, x).p < 0.05) egReject++;
  if (engleGranger(walk(500), walk(500)).p < 0.05) spurReject++;
}
console.log(`size/power over ${R} runs: random walk rejected ${rwReject / R * 100}% (want ~5%), AR(0.5) ${arReject / R * 100}% (want ~100%), ` +
  `cointegrated pair ${egReject / R * 100}% (want ~100%), independent walks ${spurReject / R * 100}% (want ~5%)`);
assert(rwReject / R < 0.12 && spurReject / R < 0.12, 'test size too large');
assert(arReject / R > 0.95 && egReject / R > 0.95, 'test power too small');
{
  const A = adf(ar(2000, 0.9));
  assert(Math.abs(A.halfLife - Math.LN2 / -Math.log(0.9)) < 2, `half-life ${A.halfLife}`);
}
console.log('self-tests passed\n');

// ───────── real data ─────────
const dir = new URL('../data/', import.meta.url);
const raw = {};
for (const f of readdirSync(dir)) if (f.endsWith('.json') && f !== 'latest.json' && f !== 'forecasts.json') raw[f.slice(0, -5)] = JSON.parse(readFileSync(new URL(f, dir)));
const M = buildModel(raw);
const f = (v, d = 2, w = 6) => (Number.isFinite(v) ? v.toFixed(d) : v === Infinity ? '∞' : '-').padStart(w);
const pv = v => (!Number.isFinite(v) ? '-' : v < 0.001 ? '<.001' : v.toFixed(3)).padStart(6);
let t0 = Date.now();
console.log('indicator     weeks  ρ(Δ)  ρ52w  | level ADF   p    HL(d) | anchor              β     EG stat   p    HL(d)  z now');
for (const ind of INDICATORS) {
  const P = priceRelation(M, ind);
  if (!P) { console.log(ind.id.padEnd(12), 'not enough history'); continue; }
  const C = P.coint;
  console.log(ind.id.padEnd(12), String(P.n).padStart(6), f(P.corr.pearson), f(P.corr.latest), ' |', f(P.level?.stat, 2, 7), pv(P.level?.p), f(P.level?.halfLife * 7, 0, 7), ' |',
    C ? `${C.anchor.padEnd(18)} ${f(C.beta, 3)} ${f(C.stat, 2, 7)} ${pv(C.p)} ${f(C.halfLife * 7, 0, 6)} ${f(C.zNow, 2)}` : '—');
}
console.log(`(${Date.now() - t0} ms)`);
if (process.argv[2] === 'pairs') {
  t0 = Date.now();
  const K = cointMatrix(M);
  console.log('\nEngle-Granger p (row = y, column = x)', `(${Date.now() - t0} ms)`);
  console.log(''.padEnd(14) + K.series.map(s => s.short.slice(0, 8).padStart(9)).join(''));
  K.series.forEach((s, a) => console.log(s.short.slice(0, 13).padEnd(14) + K.cells[a].map(c => (c ? pv(c.p) : '     ·').padStart(9)).join('')));
  console.log('\nown ADF p (levels):', K.series.map((s, a) => `${s.short} ${pv(K.own[a]?.p).trim()}`).join(', '));
}
