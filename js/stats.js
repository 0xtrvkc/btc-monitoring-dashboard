// Distribution statistics: mean, standard deviation, z-score, histogram and a
// fitted normal (bell) curve. Pure functions, no DOM — runs in Node too
// (scripts/check_stats.mjs).
//
// The dashboard's zones use percentile ranks, which assume nothing about the
// shape of the data. This module exists to show how far that shape is from a
// bell curve, not to replace the percentiles.

import { RANK_WINDOW_DAYS, RANK_MIN_DAYS } from './config.js';

const fin = Number.isFinite;

export const SIGMA_NORMAL = { 1: 0.682689, 2: 0.954500, 3: 0.997300 }; // share within ±kσ for a normal

// Standard normal CDF (Abramowitz & Stegun 7.1.26 erf, |error| < 1.5e-7).
export function normalCdf(z) {
  const x = Math.abs(z) / Math.SQRT2, t = 1 / (1 + 0.3275911 * x);
  const erf = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
  return z >= 0 ? (1 + erf) / 2 : (1 - erf) / 2;
}
// Ranks with ties averaged (for Spearman).
export function ranks(a) {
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

export const normalPdf = (x, mu, sd) => Math.exp(-0.5 * ((x - mu) / sd) ** 2) / (sd * Math.sqrt(2 * Math.PI));

// Moments of a plain array of finite numbers.
export function moments(a) {
  const n = a.length;
  if (n < 2) return null;
  let s = 0; for (const v of a) s += v;
  const mean = s / n;
  let m2 = 0, m3 = 0, m4 = 0;
  for (const v of a) { const d = v - mean, d2 = d * d; m2 += d2; m3 += d2 * d; m4 += d2 * d2; }
  const sd = Math.sqrt(m2 / (n - 1)), pv = m2 / n;
  return { n, mean, sd, skew: pv > 0 ? (m3 / n) / pv ** 1.5 : 0, exKurt: pv > 0 ? (m4 / n) / (pv * pv) - 3 : 0 };
}

/*
  Distribution of one series over a window ending at `end` (inclusive).
  opts.win: days (default 4 years, same as the percentile ranks); Infinity = all history.
  opts.log: fit in ln space (for ratio indicators drawn on log axes); falls back to
            linear if any value is ≤ 0.
  Returns null when there are fewer than RANK_MIN_DAYS readings.
*/
export function distribution(series, end, { win = RANK_WINDOW_DAYS, log = false, bins = 40, minCount = RANK_MIN_DAYS } = {}) {
  const from = fin(win) ? Math.max(0, end - win + 1) : 0;
  const raw = [];
  for (let i = from; i <= end; i++) if (fin(series[i])) raw.push(series[i]);
  if (raw.length < minCount) return null;
  const today = fin(series[end]) ? series[end] : null;
  const useLog = log && raw.every(v => v > 0);
  const f = useLog ? Math.log : (v => v), inv = useLog ? Math.exp : (v => v);
  const xs = raw.map(f);
  const m = moments(xs);
  if (!m || !(m.sd > 0)) return null;
  const { n, mean, sd } = m;

  // Histogram over the observed range.
  let lo = Infinity, hi = -Infinity;
  for (const x of xs) { if (x < lo) lo = x; if (x > hi) hi = x; }
  const w = (hi - lo) / bins || 1;
  const counts = new Array(bins).fill(0);
  for (const x of xs) counts[Math.min(bins - 1, Math.floor((x - lo) / w))]++;
  let cum = 0;
  const H = counts.map((c, k) => {
    const a = lo + k * w, b = a + w, below = cum; cum += c;
    const expected = normalCdf((b - mean) / sd) - normalCdf((a - mean) / sd);
    return { lo: a, hi: b, mid: a + w / 2, count: c, share: c / n, expected, pctMid: ((below + c / 2) / n) * 100 };
  });

  // Share of readings within ±kσ, and in each tail beyond 2σ.
  const within = { 1: 0, 2: 0, 3: 0 };
  let above2 = 0, below2 = 0;
  for (const x of xs) {
    const z = Math.abs(x - mean) / sd;
    for (const k of [1, 2, 3]) if (z <= k) within[k]++;
    if (x - mean > 2 * sd) above2++; else if (mean - x > 2 * sd) below2++;
  }
  for (const k of [1, 2, 3]) within[k] /= n;

  // Today: z-score, the percentile a bell curve would give, and the actual rank (ties count half).
  let now = null;
  if (today != null && (!useLog || today > 0)) {
    const x = f(today), z = (x - mean) / sd;
    let lt = 0, eq = 0; for (const v of xs) { if (v < x) lt++; else if (v === x) eq++; }
    now = { value: today, x, z, normalPct: normalCdf(z) * 100, actualPct: ((lt + eq / 2) / n) * 100 };
  }

  return {
    n, from, end, log: useLog, mean, sd, skew: m.skew, exKurt: m.exKurt,
    meanValue: inv(mean), sigmaValue: k => inv(mean + k * sd), toValue: inv, toX: f,
    binWidth: w, bins: H, within, tails: { above2: above2 / n, below2: below2 / n }, now,
  };
}

// One-line plain-English read of a distribution (used under the chart).
export function describeShape(D) {
  const parts = [];
  const sk = D.skew, ek = D.exKurt;
  if (Math.abs(sk) < 0.3) parts.push('roughly symmetric');
  else parts.push(`${Math.abs(sk) < 1 ? 'moderately' : 'strongly'} skewed to the ${sk > 0 ? 'right (a long tail of high readings)' : 'left (a long tail of low readings)'}`);
  if (ek > 1) parts.push('with fatter tails than a bell curve');
  else if (ek < -0.8) parts.push('flatter than a bell curve, with thin tails');
  return parts.join(', ');
}
