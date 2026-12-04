// Headless check of the Heatmaps view's numbers: node scripts/check_heatmaps.mjs
import { readFileSync, readdirSync } from 'node:fs';
import { buildModel } from '../js/engine.js';
import { monthlyCalendar, cycleMonths, phaseHeat, forwardDeciles, correlation, holdingMatrix, dailyCalendar, MONTHS } from '../js/heatmaps.js';

const dir = new URL('../data/', import.meta.url);
const raw = {};
for (const f of readdirSync(dir)) if (f.endsWith('.json') && f !== 'latest.json' && f !== 'forecasts.json') raw[f.slice(0, -5)] = JSON.parse(readFileSync(new URL(f, dir)));
const M = buildModel(raw);
const p = v => (Number.isFinite(v) ? (v * 100).toFixed(1) + '%' : '—');
const t0 = Date.now();

const C = monthlyCalendar(M);
console.log('MONTHLY', C.years.length, 'years · all months median', p(C.all.median), '· up', p(C.all.up));
console.log('  by month median:', C.byMonth.map((s, m) => `${MONTHS[m]} ${p(s.median)}`).join(' '));
for (const ph of C.byPhase) console.log(`  ${ph.label.padEnd(20)} years ${ph.years.join(',')} annual median ${p(ph.annual.median)} (n ${ph.annual.n})`);

const Y = cycleMonths(M);
for (const r of Y.rows) console.log(`CYCLE C${r.k} top month ${r.topMonth} bottom month ${r.bottomMonth} cells ${r.cells.filter(Boolean).length}${r.live ? ' (live, now month ' + Y.nowMonth + ')' : ''}`);

const PH = phaseHeat(M);
console.log('PHASE live', PH.liveK, 'month', PH.nowMonth, 'heat avg m0..47:', PH.byInd.heat.avg.map(x => Number.isFinite(x.v) ? x.v.toFixed(0) : '·').join(' '));

for (const h of [90, 365]) {
  console.log(`FORWARD ${h}d  (ind · rho · low20 median · high80 median · now bin)`);
  for (const r of forwardDeciles(M, h)) console.log('  ', r.ind.id.padEnd(12), r.rho.toFixed(2).padStart(6), p(r.low.median).padStart(8), p(r.high.median).padStart(8), r.nowBin, r.cells.map(c => c.n).join('/'));
}
for (const mode of ['level', 'change']) {
  const K = correlation(M, mode);
  console.log(`CORR ${mode} effN ${K.effN.toFixed(2)} pc1 ${p(K.pc1)} on ${K.keep.length} · order ${K.order.map(j => K.inds[j].id).join(' ')}`);
}
const HM = holdingMatrix(M);
console.log('HOLD', HM.entries.length, 'entries; 2015→now', p(HM.cells.find(r => r.find(Boolean)?.from.y === 2015).at(-1).cagr));
const D = dailyCalendar(M, 'heat');
console.log('CAL', D.years.map(y => `${y.y}:${y.mean.toFixed(0)}`).join(' '), 'run', D.run, D.side);
console.log('heatmaps computed in', Date.now() - t0, 'ms');
