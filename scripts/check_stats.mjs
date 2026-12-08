// Headless check of the Distribution card's numbers (js/stats.js).
// Usage: node scripts/check_stats.mjs [all]   (default window: 4 years)
import { readFileSync, readdirSync } from 'node:fs';
import { buildModel } from '../js/engine.js';
import { ALL_INDICATORS } from '../js/config.js';
import { distribution, describeShape, normalCdf } from '../js/stats.js';

// Sanity: the normal CDF against known values.
for (const [z, p] of [[0, 0.5], [1, 0.841345], [1.96, 0.975002], [-2, 0.02275]]) {
  if (Math.abs(normalCdf(z) - p) > 1e-6) throw new Error(`normalCdf(${z}) = ${normalCdf(z)}, expected ${p}`);
}
const dir = new URL('../data/', import.meta.url);
const raw = {};
for (const f of readdirSync(dir)) if (f.endsWith('.json') && f !== 'latest.json' && f !== 'forecasts.json') raw[f.slice(0, -5)] = JSON.parse(readFileSync(new URL(f, dir)));
const M = buildModel(raw);
const win = process.argv[2] === 'all' ? Infinity : undefined;
console.log('indicator     days  log      z  bell  rank  heat   skew  exKurt  ±1σ   ±2σ   shape');
for (const ind of ALL_INDICATORS) {
  const D = distribution(M.series[ind.id], M.lastIdx, { log: ind.log, win });
  if (!D) { console.log(ind.id.padEnd(12), 'not enough history'); continue; }
  const N = D.now, f = (v, d = 0, w = 5) => (Number.isFinite(v) ? v.toFixed(d) : '-').padStart(w);
  console.log(ind.id.padEnd(12), String(D.n).padStart(5), (D.log ? 'ln' : '  ').padStart(4), f(N?.z, 2, 6), f(N?.normalPct), f(N?.actualPct), f(M.heat[ind.id][M.lastIdx]),
    f(D.skew, 2, 6), f(D.exKurt, 2, 7), f(D.within[1] * 100), f(D.within[2] * 100), ' ' + describeShape(D));
}
