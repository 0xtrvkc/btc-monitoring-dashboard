// Correlation and cointegration with price. Pure functions, no DOM — runs in
// the browser and in Node (scripts/check_coint.mjs).
//
// Everything is sampled weekly (every 7th day, counted back from the newest
// day), because neighbouring days are nearly identical. Three questions:
//
//   1. Correlation: do the indicator's weekly changes move with BTC's weekly
//      log returns? Full history, rolling 52 weeks, and at leads / lags.
//      Levels are not correlated: two trending series correlate by accident.
//   2. Stationarity: does the indicator itself mean-revert? Augmented
//      Dickey-Fuller test on its level (ln level for ratio indicators).
//   3. Cointegration (ratio indicators only): price ÷ anchor, where the anchor
//      is a cost basis or moving average. Engle-Granger: regress ln price on
//      ln anchor, then test the residual for a unit root. The ratio itself is
//      the special case β = 1, which is test 2.
//
// p-values use MacKinnon's (1994) response surfaces, as in statsmodels.

import { INDICATORS } from './config.js';
import { pearson, spearman, normalCdf } from './stats.js';

const fin = Number.isFinite;
export const WEEK = 7;
export const ROLL_WEEKS = 52;
export const MAX_LAG_WEEKS = 26;
export const MIN_WEEKS = 104;

// ───────── least squares ─────────
// X: array of rows (include a 1 for the constant yourself), y: array.
export function ols(X, y) {
  const n = y.length, k = X[0]?.length ?? 0;
  if (n <= k || !k) return null;
  const A = Array.from({ length: k }, () => new Float64Array(k)), b = new Float64Array(k);
  for (let t = 0; t < n; t++) {
    const r = X[t];
    for (let i = 0; i < k; i++) { b[i] += r[i] * y[t]; for (let j = i; j < k; j++) A[i][j] += r[i] * r[j]; }
  }
  for (let i = 0; i < k; i++) for (let j = 0; j < i; j++) A[i][j] = A[j][i];
  const inv = invert(A);
  if (!inv) return null;
  const beta = new Float64Array(k);
  for (let i = 0; i < k; i++) { let s = 0; for (let j = 0; j < k; j++) s += inv[i][j] * b[j]; beta[i] = s; }
  const resid = new Float64Array(n);
  let ssr = 0, my = 0;
  for (let t = 0; t < n; t++) my += y[t];
  my /= n;
  let sst = 0;
  for (let t = 0; t < n; t++) {
    let f = 0; for (let i = 0; i < k; i++) f += X[t][i] * beta[i];
    resid[t] = y[t] - f; ssr += resid[t] ** 2; sst += (y[t] - my) ** 2;
  }
  const s2 = ssr / (n - k);
  return { beta, se: beta.map((_, i) => Math.sqrt(Math.max(0, s2 * inv[i][i]))), resid, ssr, n, k, r2: sst > 0 ? 1 - ssr / sst : NaN };
}
function invert(A0) {
  const n = A0.length, A = A0.map(r => Float64Array.from(r)), I = Array.from({ length: n }, (_, i) => { const r = new Float64Array(n); r[i] = 1; return r; });
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(A[r][c]) > Math.abs(A[p][c])) p = r;
    if (Math.abs(A[p][c]) < 1e-12) return null;
    [A[c], A[p]] = [A[p], A[c]]; [I[c], I[p]] = [I[p], I[c]];
    const d = A[c][c];
    for (let j = 0; j < n; j++) { A[c][j] /= d; I[c][j] /= d; }
    for (let r = 0; r < n; r++) if (r !== c && A[r][c] !== 0) {
      const f = A[r][c];
      for (let j = 0; j < n; j++) { A[r][j] -= f * A[c][j]; I[r][j] -= f * I[c][j]; }
    }
  }
  return I;
}

// ───────── unit-root tests ─────────
// MacKinnon (1994) p-value coefficients for a test with a constant, by N = number
// of series (1 = ADF, 2 = Engle-Granger with one regressor). Same tables as statsmodels.
const MK = {
  1: { max: 2.74, min: -18.83, star: -1.61, small: [2.1659, 1.4412, 0.038269], large: [1.7339, 0.93202, -0.12745, -0.010368] },
  2: { max: 0.92, min: -18.86, star: -2.62, small: [2.92, 1.5012, 0.039796], large: [2.1945, 0.64695, -0.29198, -0.042377] },
};
export function mackinnonP(stat, N = 1) {
  const T = MK[N];
  if (!fin(stat)) return NaN;
  if (stat > T.max) return 1;
  if (stat < T.min) return 0;
  const c = stat <= T.star ? T.small : T.large;
  let z = 0; for (let j = c.length - 1; j >= 0; j--) z = z * stat + c[j];
  return normalCdf(z);
}
// MacKinnon (2010) finite-sample critical values, constant, N = 1 or 2.
const MKCRIT = {
  1: { 1: [-3.43035, -6.5393, -16.786], 5: [-2.86154, -2.8903, -4.234], 10: [-2.56677, -1.5384, -2.809] },
  2: { 1: [-3.89644, -10.9519, -22.527], 5: [-3.33613, -6.1101, -6.823], 10: [-3.04445, -4.2412, -2.720] },
};
export function critical(N, T, level = 5) { const c = MKCRIT[N][level]; return c[0] + c[1] / T + c[2] / (T * T); }

/*
  Augmented Dickey-Fuller test.
    Δy_t = [α] + γ·y_{t−1} + Σ_{j=1..p} φ_j·Δy_{t−j} + ε_t,   H0: γ = 0 (unit root)
  opts.constant: include α (default true; false for residuals of a regression with a constant)
  opts.N:        MacKinnon table (1 = plain ADF, 2 = Engle-Granger residuals)
  opts.maxLag:   largest p tried; p picked by AIC on a common sample, then refitted.
*/
export function adf(y, { constant = true, N = 1, maxLag } = {}) {
  const T = y.length;
  if (T < 30) return null;
  const pmax = Math.max(0, Math.min(maxLag ?? Math.floor(12 * (T / 100) ** 0.25), 12, Math.floor(T / 4)));
  const dy = new Float64Array(T); for (let t = 1; t < T; t++) dy[t] = y[t] - y[t - 1];
  const fit = (p, start) => {
    const X = [], Y = [];
    for (let t = start; t < T; t++) {
      const r = constant ? [1, y[t - 1]] : [y[t - 1]];
      for (let j = 1; j <= p; j++) r.push(dy[t - j]);
      X.push(r); Y.push(dy[t]);
    }
    return ols(X, Y);
  };
  let best = null;
  for (let p = 0; p <= pmax; p++) {
    const R = fit(p, pmax + 1); if (!R) continue;
    const aic = R.n * Math.log(R.ssr / R.n) + 2 * R.k;
    if (!best || aic < best.aic) best = { p, aic };
  }
  if (!best) return null;
  const R = fit(best.p, best.p + 1);
  if (!R) return null;
  const g = constant ? 1 : 0, stat = R.beta[g] / R.se[g];
  return { stat, p: mackinnonP(stat, N), lag: best.p, n: R.n, gamma: R.beta[g], crit5: critical(N, R.n, 5), crit1: critical(N, R.n, 1), halfLife: halfLife(y) };
}

// Half-life of mean reversion, in sampling periods, from Δy_t = a + γ·y_{t−1}.
// Infinity when the series does not pull back (γ ≥ 0).
export function halfLife(y) {
  const X = [], Y = [];
  for (let t = 1; t < y.length; t++) { X.push([1, y[t - 1]]); Y.push(y[t] - y[t - 1]); }
  const R = ols(X, Y);
  if (!R) return NaN;
  const g = R.beta[1];
  return g < 0 && g > -1 ? -Math.LN2 / Math.log(1 + g) : Infinity;
}

// Engle-Granger two-step: y = α + β·x + e, then ADF on e (no constant, N = 2 table).
export function engleGranger(y, x) {
  const R = ols(x.map(v => [1, v]), y);
  if (!R) return null;
  const A = adf(Array.from(R.resid), { constant: false, N: 2 });
  if (!A) return null;
  let s = 0; for (const e of R.resid) s += e * e;
  const sd = Math.sqrt(s / (R.n - 2));
  return { alpha: R.beta[0], beta: R.beta[1], betaSe: R.se[1], r2: R.r2, resid: R.resid, sd, ...A };
}

// ───────── weekly sampling ─────────
// Every 7th day, counted back from the newest day on which every array is
// finite, for as long as all of them stay finite (one contiguous run).
export function weekly(arrays, last) {
  let end = last;
  while (end >= 0 && !arrays.every(a => fin(a[end]))) end--;
  const idx = [];
  for (let i = end; i >= 0 && arrays.every(a => fin(a[i])); i -= WEEK) idx.push(i);
  idx.reverse();
  return { idx, cols: arrays.map(a => idx.map(i => a[i])) };
}

const diff = a => a.slice(1).map((v, t) => v - a[t]);

// ln anchor for a ratio indicator: ln price − ln value / pe (NaN where undefined).
export function lnAnchor(M, ind) {
  const P = M.G.price, V = M.series[ind.id], out = new Float64Array(M.G.n).fill(NaN);
  for (let i = 0; i < M.G.n; i++) if (P[i] > 0 && V[i] > 0) out[i] = Math.log(P[i]) - Math.log(V[i]) / ind.pe;
  return out;
}

/*
  Everything about one indicator against BTC price.
  Returns null when there are fewer than MIN_WEEKS weekly readings.
*/
export function priceRelation(M, ind) {
  const P = M.G.price, V = M.series[ind.id];
  const W = weekly([P, V], M.lastIdx);
  if (W.idx.length < MIN_WEEKS) return null;
  const [p, v] = W.cols, idx = W.idx;
  const log = !!ind.log && v.every(x => x > 0);
  const lnP = p.map(Math.log), X = log ? v.map(Math.log) : v;

  // 1. Correlation of weekly changes.
  const rP = diff(lnP), rX = diff(X), n = rP.length;
  const rolling = [];
  for (let t = ROLL_WEEKS; t <= n; t++) rolling.push({ i: idx[t], r: pearson(rX.slice(t - ROLL_WEEKS, t), rP.slice(t - ROLL_WEEKS, t)) });
  const lags = [];
  for (let k = -MAX_LAG_WEEKS; k <= MAX_LAG_WEEKS; k++) {
    const a = [], b = [];
    for (let t = 0; t < n; t++) if (t + k >= 0 && t + k < n) { a.push(rX[t]); b.push(rP[t + k]); }
    lags.push({ k, r: pearson(a, b), n: a.length });
  }
  const off = lags.filter(l => l.k !== 0 && fin(l.r)).sort((a, b) => Math.abs(b.r) - Math.abs(a.r))[0] || null;
  const corr = {
    pearson: pearson(rX, rP), spearman: spearman(rX, rP), n, rolling, lags, band: 1.96 / Math.sqrt(n),
    latest: rolling.at(-1)?.r ?? NaN, peakOff: off, sameDir: ind.dir,
    mechanical: !!ind.pe, // ratio over a slow anchor: most of its change IS the price change
  };

  // 2. Is the indicator itself stationary (mean-reverting)?
  const level = adf(X);
  const price = adf(lnP);

  // 3. Cointegration of price with the indicator's anchor.
  let coint = null;
  if (ind.pe) {
    const lnA = v.map((x, t) => (x > 0 ? lnP[t] - Math.log(x) / ind.pe : NaN));
    if (lnA.every(fin)) {
      const E = engleGranger(lnP, lnA);
      if (E) {
        const rA = diff(lnA);
        const zNow = E.resid.at(-1) / E.sd;
        coint = { ...E, anchor: ind.anchor || 'anchor', anchorAdf: adf(lnA), anchorCorr: pearson(rA, rP), zNow, gapNow: Math.exp(E.resid.at(-1)) - 1,
          fitted: Math.exp(E.alpha + E.beta * lnA.at(-1)), spread: Array.from(E.resid, (e, t) => ({ i: idx[t], e })), resid: undefined };
      }
    }
  }
  return { ind, log, n: idx.length, from: idx[0], to: idx.at(-1), corr, level, price, coint };
}

// ───────── pairwise cointegration: price and every anchor ─────────
export function anchorSeries(M) {
  const lnP = new Float64Array(M.G.n).fill(NaN);
  for (let i = 0; i < M.G.n; i++) if (M.G.price[i] > 0) lnP[i] = Math.log(M.G.price[i]);
  return [{ id: 'price', name: 'BTC price', short: 'Price', ln: lnP },
    ...INDICATORS.filter(x => x.pe && x.anchor).map(x => ({ id: x.id, name: x.anchor, short: x.anchor.replace(' realized price', ' RP').replace('Realized price', 'Realized'), ind: x, ln: lnAnchor(M, x) }))];
}

// cells[a][b]: Engle-Granger with series a as y and series b as x (the test is not symmetric).
export function cointMatrix(M) {
  const S = anchorSeries(M), n = S.length;
  const cells = Array.from({ length: n }, () => new Array(n).fill(null));
  for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) {
    if (a === b) continue;
    const W = weekly([S[a].ln, S[b].ln], M.lastIdx);
    if (W.idx.length < MIN_WEEKS) continue;
    const E = engleGranger(W.cols[0], W.cols[1]);
    if (!E) continue;
    cells[a][b] = { beta: E.beta, r2: E.r2, stat: E.stat, p: E.p, lag: E.lag, halfLife: E.halfLife, crit5: E.crit5, n: W.idx.length, from: M.G.dates[W.idx[0]], zNow: E.resid.at(-1) / E.sd };
  }
  // Each series' own unit-root test (should be non-stationary for Engle-Granger to apply).
  const own = S.map(s => { const W = weekly([s.ln], M.lastIdx); return W.idx.length >= MIN_WEEKS ? adf(W.cols[0]) : null; });
  return { series: S, cells, own };
}
