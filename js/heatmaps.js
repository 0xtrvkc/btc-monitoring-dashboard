// Heatmap analytics. Pure functions, no DOM — runs in the browser and in Node
// (scripts/check_heatmaps.mjs) so every number behind the Heatmaps view can be
// checked headless. Every function takes the model M from engine.buildModel().

import { INDICATORS, ALL_INDICATORS, HALVINGS } from './config.js';
import { cycleOf } from './engine.js';

const fin = Number.isFinite;
export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const PHASES = [
  { key: 0, label: 'Halving year', short: 'H', plural: 'halving years' },
  { key: 1, label: 'Year after halving', short: 'H+1', plural: 'years after a halving' },
  { key: 2, label: 'Second year after', short: 'H+2', plural: 'second years after a halving' },
  { key: 3, label: 'Year before halving', short: 'H−1', plural: 'years before a halving' },
];
export const MONTH_DAYS = 30.4375;      // one "cycle month"
export const CYCLE_MONTHS = 48;         // a halving interval is ~47.9 of them
export const HORIZONS = [30, 90, 180, 365, 730];

// ───────── small statistics ─────────
export function quantile(sorted, q) {
  if (!sorted.length) return NaN;
  const p = (sorted.length - 1) * q, lo = Math.floor(p), hi = Math.ceil(p);
  return sorted[lo] + (sorted[hi] - sorted[lo]) * (p - lo);
}
export function stats(arr) {
  const a = arr.filter(fin).sort((x, y) => x - y), n = a.length;
  if (!n) return { n: 0, median: NaN, mean: NaN, up: NaN, p10: NaN, p90: NaN, min: NaN, max: NaN };
  return {
    n, median: quantile(a, 0.5), mean: a.reduce((s, x) => s + x, 0) / n, up: a.filter(x => x > 0).length / n,
    p10: quantile(a, 0.1), p90: quantile(a, 0.9), min: a[0], max: a[n - 1],
  };
}
function ranks(a) {
  const idx = a.map((v, i) => i).sort((x, y) => a[x] - a[y]), r = new Float64Array(a.length);
  for (let j = 0; j < idx.length;) {
    let k = j; while (k + 1 < idx.length && a[idx[k + 1]] === a[idx[j]]) k++;
    const avg = (j + k) / 2; for (let m = j; m <= k; m++) r[idx[m]] = avg;
    j = k + 1;
  }
  return r;
}
export function pearson(x, y) {
  const n = x.length; if (n < 3) return NaN;
  let mx = 0, my = 0; for (let i = 0; i < n; i++) { mx += x[i]; my += y[i]; } mx /= n; my /= n;
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < n; i++) { const a = x[i] - mx, b = y[i] - my; sxy += a * b; sxx += a * a; syy += b * b; }
  return sxx > 0 && syy > 0 ? sxy / Math.sqrt(sxx * syy) : NaN;
}
export const spearman = (x, y) => pearson(ranks(x), ranks(y));

// Year → position in the 4-year halving rhythm (0 = halving year … 3 = year before the next).
export function phaseOfYear(y) {
  const hy = HALVINGS.map(h => +h.date.slice(0, 4)).sort((a, b) => a - b);
  let base = hy.filter(x => x <= y).at(-1);
  if (base == null) base = hy[0] - 4 * Math.ceil((hy[0] - y) / 4);
  return Math.min(3, Math.max(0, y - base));
}

// ───────── 1. Calendar of monthly returns ─────────
export function monthlyCalendar(M) {
  const { G } = M, P = G.price, last = M.lastIdx;
  const ends = new Map();
  for (let i = 0; i <= last; i++) if (fin(P[i])) ends.set(G.dates[i].slice(0, 7), { i, p: P[i] });
  const keys = [...ends.keys()];
  const lastDate = G.dates[last], nextDay = new Date(Date.parse(lastDate) + 864e5).toISOString().slice(0, 10);
  const curMonthOpen = nextDay.slice(0, 7) === lastDate.slice(0, 7);
  const cell = {};
  for (let j = 1; j < keys.length; j++) {
    const a = ends.get(keys[j - 1]), b = ends.get(keys[j]);
    cell[keys[j]] = { r: b.p / a.p - 1, partial: j === keys.length - 1 && curMonthOpen, from: a, to: b };
  }
  const y0 = +keys[0].slice(0, 4), y1 = +lastDate.slice(0, 4);
  const years = [];
  for (let y = y0; y <= y1; y++) {
    const months = MONTHS.map((_, m) => cell[`${y}-${String(m + 1).padStart(2, '0')}`] || null);
    const prevDec = ends.get(`${y - 1}-12`);
    let base = prevDec;
    if (!base) { for (let i = G.index(`${y}-01-01`); i <= last; i++) if (i >= 0 && fin(P[i])) { base = { i, p: P[i] }; break; } }
    const endK = keys.filter(k => k.startsWith(String(y))).at(-1), end = endK ? ends.get(endK) : null;
    years.push({ y, phase: phaseOfYear(y), months, annual: base && end ? end.p / base.p - 1 : NaN, ytd: y === y1, partialBase: !prevDec });
  }
  const done = v => v && !v.partial;
  const byMonth = MONTHS.map((_, m) => stats(years.map(Y => (done(Y.months[m]) ? Y.months[m].r : NaN))));
  const byPhase = PHASES.map(ph => {
    const Ys = years.filter(Y => Y.phase === ph.key);
    return {
      ...ph, years: Ys.map(Y => Y.y),
      months: MONTHS.map((_, m) => stats(Ys.map(Y => (done(Y.months[m]) ? Y.months[m].r : NaN)))),
      annual: stats(Ys.filter(Y => !Y.ytd && !Y.partialBase).map(Y => Y.annual)),
    };
  });
  const all = stats(years.flatMap(Y => Y.months.filter(done).map(v => v.r)));
  const allAnnual = stats(years.filter(Y => !Y.ytd && !Y.partialBase).map(Y => Y.annual));
  return { years, byMonth, byPhase, all, allAnnual, curKey: lastDate.slice(0, 7), curMonthOpen };
}

// ───────── 2. Cycle months: each cycle on one clock ─────────
// metric: 'ret' (return over that cycle month) · 'dd' (close vs the cycle's high so far) · 'mult' (× the halving-day close)
// unit = column length in days: MONTH_DAYS (default), 7 for weeks, 1 for days.
// A month or week cell runs from the close that starts it to the close that ends it;
// a day cell is that day's close (vs the day before), so day 0 is the halving day itself.
export function cycleMonths(M, unit = MONTH_DAYS) {
  const { G } = M, P = G.price, last = M.lastIdx, nB = Math.ceil(CYCLE_MONTHS * MONTH_DAYS / unit - 1e-9), off = unit === 1 ? 1 : 0;
  const rows = M.cycles.filter(c => c.k >= 1 && c.start <= last).map(c => {
    const cells = [];
    let hi = 0, iRun = c.start;
    for (let b = 0; b < nB; b++) {
      const s = c.start + Math.round(b * unit) - off, eWant = c.start + Math.round((b + 1) * unit) - off;
      if (s + off > last || s + off >= c.end) { cells.push(null); continue; }
      const e = Math.min(eWant, last, c.end);
      if (e <= s) { cells.push(null); continue; }
      for (; iRun <= e; iRun++) if (fin(P[iRun])) hi = Math.max(hi, P[iRun]);
      if (!fin(P[s]) || !fin(P[e])) { cells.push(null); continue; }
      let hiIn = -Infinity, loIn = Infinity;
      for (let i = s + off; i <= e; i++) if (fin(P[i])) { hiIn = Math.max(hiIn, P[i]); loIn = Math.min(loIn, P[i]); }
      cells.push({
        hiIn, loIn, b, s, e, partial: e < eWant && e === last, stub: e < eWant && e < last, days: e - s, ret: P[e] / P[s] - 1, dd: P[e] / hi - 1, mult: P[e] / c.halvingPrice,
        top: c.top && c.top.i >= s + off && c.top.i < eWant + off && c.top.i <= e, bottom: c.bottom && c.bottom.i >= s + off && c.bottom.i < eWant + off && c.bottom.i <= e,
      });
    }
    return { k: c.k, live: c.live, cycle: c, cells,
      topMonth: c.top ? Math.floor((c.top.i - c.start) / MONTH_DAYS) : null, bottomMonth: c.bottom ? Math.floor((c.bottom.i - c.start) / MONTH_DAYS) : null,
      topB: c.top ? Math.floor((c.top.i - c.start) / unit) : null, bottomB: c.bottom ? Math.floor((c.bottom.i - c.start) / unit) : null };
  });
  const done = rows.filter(r => !r.live);
  const median = metric => Array.from({ length: nB }, (_, b) => stats(done.map(r => (r.cells[b] && !r.cells[b].partial && !r.cells[b].stub ? r.cells[b][metric] : NaN))));
  const liveRow = rows.find(r => r.live);
  const nowMonth = liveRow ? Math.floor((last - liveRow.cycle.start) / MONTH_DAYS) : null;
  const nowB = liveRow ? Math.floor((last - liveRow.cycle.start) / unit) : null;
  return { rows, median, nowMonth, nowB, nB, unit, liveRow };
}

// ───────── 3. Indicator × cycle month (the cycle's "DNA") ─────────
export function phaseHeat(M) {
  const last = M.lastIdx, cycles = M.cycles.filter(c => c.k >= 1 && c.start <= last);
  const out = {};
  for (const ind of ALL_INDICATORS) {
    const H = M.heat[ind.id];
    const perCycle = {};
    for (const c of cycles) {
      perCycle[c.k] = Array.from({ length: CYCLE_MONTHS }, (_, b) => {
        const s = c.start + Math.round(b * MONTH_DAYS), e = Math.min(c.start + Math.round((b + 1) * MONTH_DAYS) - 1, c.end - 1, last);
        let sum = 0, n = 0; for (let i = s; i <= e; i++) if (fin(H[i])) { sum += H[i]; n++; }
        return n >= 10 ? sum / n : NaN;
      });
    }
    const doneK = cycles.filter(c => !c.live).map(c => c.k);
    const avg = Array.from({ length: CYCLE_MONTHS }, (_, b) => {
      const v = doneK.map(k => perCycle[k][b]).filter(fin);
      return { v: v.length ? v.reduce((s, x) => s + x, 0) / v.length : NaN, n: v.length, spread: v.length > 1 ? Math.max(...v) - Math.min(...v) : NaN };
    });
    out[ind.id] = { perCycle, avg };
  }
  const live = cycles.find(c => c.live);
  return { byInd: out, cycles: cycles.map(c => ({ k: c.k, live: c.live })), liveK: live?.k ?? null, nowMonth: live ? Math.floor((last - live.start) / MONTH_DAYS) : null };
}

// ───────── 4. What came next: forward return by 4-year-percentile decile ─────────
export function forwardDeciles(M, h) {
  const { G } = M, P = G.price, last = M.lastIdx, rows = [];
  for (const ind of ALL_INDICATORS) {
    const H = M.heat[ind.id];
    const bins = Array.from({ length: 10 }, () => ({ r: [], lastI: -1e9, episodes: 0, cyc: new Set(), first: null, lastDate: null }));
    const xs = [], ys = [], lo = [], hi = [];
    for (let i = 0; i + h <= last; i++) {
      const v = H[i], p0 = P[i], p1 = P[i + h];
      if (!fin(v) || !fin(p0) || !fin(p1)) continue;
      const r = p1 / p0 - 1, b = Math.min(9, Math.floor(v / 10)), B = bins[b];
      B.r.push(r);
      if (i - B.lastI > 14) B.episodes++;
      B.lastI = i; B.cyc.add(cycleOf(M.cycles, i).k);
      if (!B.first) B.first = G.dates[i]; B.lastDate = G.dates[i];
      xs.push(v); ys.push(Math.log1p(r));
      if (v < 20) lo.push(r); else if (v >= 80) hi.push(r);
    }
    const cells = bins.map((B, b) => ({ b, ...stats(B.r), episodes: B.episodes, cycles: [...B.cyc].sort(), first: B.first, last: B.lastDate }));
    const L = stats(lo), Hh = stats(hi);
    const now = M.heat[ind.id][last];
    rows.push({
      ind, cells, rho: xs.length > 200 ? spearman(xs, ys) : NaN, n: xs.length, low: L, high: Hh, spread: L.median - Hh.median,
      now, nowBin: fin(now) ? Math.min(9, Math.floor(now / 10)) : null,
    });
  }
  return rows;
}

// ───────── 5. How many independent signals? (correlation of 4-year percentiles) ─────────
export function correlation(M, mode = 'level') {
  const inds = INDICATORS, n = inds.length, last = M.lastIdx, lag = 28;
  const val = (id, i) => {
    const H = M.heat[id];
    if (mode === 'level') return H[i];
    return i >= lag ? H[i] - H[i - lag] : NaN;
  };
  const R = Array.from({ length: n }, () => new Float64Array(n).fill(NaN)), N = Array.from({ length: n }, () => new Int32Array(n));
  for (let a = 0; a < n; a++) for (let b = a; b < n; b++) {
    const x = [], y = [];
    for (let i = 0; i <= last; i += 7) { const u = val(inds[a].id, i), v = val(inds[b].id, i); if (fin(u) && fin(v)) { x.push(u); y.push(v); } }
    const r = x.length >= 52 ? (a === b ? 1 : pearson(x, y)) : NaN;
    R[a][b] = R[b][a] = r; N[a][b] = N[b][a] = x.length;
  }
  // order by average-linkage clustering on distance 1 − r (missing = 1)
  const D = (a, b) => (fin(R[a][b]) ? 1 - R[a][b] : 1);
  let clusters = inds.map((_, j) => [j]);
  while (clusters.length > 1) {
    let best = null;
    for (let p = 0; p < clusters.length; p++) for (let q = p + 1; q < clusters.length; q++) {
      let s = 0; for (const a of clusters[p]) for (const b of clusters[q]) s += D(a, b);
      const d = s / (clusters[p].length * clusters[q].length);
      if (!best || d < best.d) best = { p, q, d };
    }
    const merged = [...clusters[best.p], ...clusters[best.q]];
    clusters = clusters.filter((_, j) => j !== best.p && j !== best.q); clusters.push(merged);
  }
  const order = clusters[0];
  // effective number of independent signals: participation ratio of the eigenvalues,
  // on the indicators whose correlations with every other one are known
  const keep = [...Array(n).keys()].filter(a => R[a].every(fin));
  const sub = keep.map(a => keep.map(b => R[a][b]));
  const eig = jacobiEigen(sub).sort((a, b) => b - a);
  const sum = eig.reduce((s, x) => s + Math.max(0, x), 0), sq = eig.reduce((s, x) => s + Math.max(0, x) ** 2, 0);
  return { inds, R, N, order, keep: keep.map(a => inds[a]), eig, effN: sq > 0 ? (sum * sum) / sq : NaN, pc1: sum > 0 ? Math.max(0, eig[0]) / sum : NaN };
}
export function jacobiEigen(A0) {
  const n = A0.length, A = A0.map(r => [...r]);
  for (let sweep = 0; sweep < 60; sweep++) {
    let off = 0; for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) off += A[p][q] ** 2;
    if (off < 1e-12) break;
    for (let p = 0; p < n; p++) for (let q = p + 1; q < n; q++) {
      if (Math.abs(A[p][q]) < 1e-15) continue;
      const th = (A[q][q] - A[p][p]) / (2 * A[p][q]), t = Math.sign(th || 1) / (Math.abs(th) + Math.sqrt(th * th + 1));
      const c = 1 / Math.sqrt(t * t + 1), s = t * c;
      for (let k = 0; k < n; k++) { const akp = A[k][p], akq = A[k][q]; A[k][p] = c * akp - s * akq; A[k][q] = s * akp + c * akq; }
      for (let k = 0; k < n; k++) { const apk = A[p][k], aqk = A[q][k]; A[p][k] = c * apk - s * aqk; A[q][k] = s * apk + c * aqk; }
    }
  }
  return A.map((r, i) => r[i]);
}

// ───────── 6. Buy year × sell year: annualised return ─────────
export function holdingMatrix(M) {
  const { G } = M, P = G.price, last = M.lastIdx;
  const firstClose = y => { for (let i = Math.max(0, G.index(`${y}-01-01`)); i <= last; i++) if (fin(P[i])) return i; return -1; };
  const y0 = +G.dates[0].slice(0, 4), y1 = +G.dates[last].slice(0, 4);
  const entries = [];
  for (let y = y0; y <= y1; y++) { const i = firstClose(y); if (i >= 0) entries.push({ y, i, p: P[i], date: G.dates[i] }); }
  const exits = [...entries.slice(1).map(e => ({ ...e, label: String(e.y) })), { y: y1 + 1, i: last, p: P[last], date: G.dates[last], label: 'Now', now: true }];
  const cells = entries.map(e => exits.map(x => {
    if (x.i <= e.i) return null;
    const days = x.i - e.i, years = days / 365.25, mult = x.p / e.p;
    return { from: e, to: x, days, years, mult, cagr: years >= 1 ? mult ** (1 / years) - 1 : NaN, simple: mult - 1, short: years < 1 };
  }));
  return { entries, exits, cells };
}

// ───────── 7. Daily calendar of one indicator's 4-year percentile ─────────
export function dailyCalendar(M, id) {
  const { G } = M, H = M.heat[id], last = M.lastIdx;
  let first = -1; for (let i = 0; i <= last; i++) if (fin(H[i])) { first = i; break; }
  if (first < 0) return { years: [] };
  const years = [];
  for (let y = +G.dates[first].slice(0, 4); y <= +G.dates[last].slice(0, 4); y++) {
    const s = G.index(`${y}-01-01`), days = [];
    for (let d = 0; d < 366; d++) { const i = s + d; days.push(i <= last && i >= 0 && G.dates[i]?.startsWith(String(y)) ? i : -1); }
    const v = days.filter(i => i >= 0 && fin(H[i])).map(i => H[i]);
    years.push({ y, days, n: v.length, mean: v.length ? v.reduce((s, x) => s + x, 0) / v.length : NaN, hot: v.filter(x => x >= 80).length, cold: v.filter(x => x <= 20).length });
  }
  // the current run: consecutive days on the same side of 50
  const side = H[last] >= 50;
  let run = 0; for (let i = last; i >= 0 && fin(H[i]) && (H[i] >= 50) === side; i--) run++;
  return { years, run, side: side ? 'hot' : 'cool', now: H[last] };
}
