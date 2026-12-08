// Risk metric (0–1) and dynamic DCA. Pure functions, no DOM.
//
// Three sources, all on one 0–1 scale (0 = low risk / buy, 1 = high risk / sell):
//  price  Log distance of price from its 374-day average, multiplied by
//         (days since the genesis block)^0.395 so the shrinking cycle peaks
//         line up, then rescaled to 0–1. This is the common public rebuild of
//         the risk chart popularised by Benjamin Cowen; the exact original is
//         not published.
//  heat   Cycle Heat ÷ 100: the average 4-year percentile of the 13 composite
//         indicators already in this dashboard (MVRV, MVRV-Z, Puell, …).
//  blend  The average of the two.
//
// Rescaling the price risk to 0–1 needs a minimum and maximum. "Hindsight"
// uses the whole history (what the published charts do: past peaks sit at 1
// because we know they were peaks). "Walk-forward" uses only the history up to
// each day, so every past reading is one you could have seen at the time.
// Cycle Heat is already a trailing percentile, so it is walk-forward by design.
//
// Dynamic DCA: $100 is deposited every Monday. Each risk band says how much of
// the cash to spend (buy bands, which also redeploy part of the saved reserve)
// or how much of the stack to sell (sell bands); unspent cash waits at face value. Compared with plain DCA ($100 bought every Monday).

export const RISK = { MA: 374, EXP: 0.395, GENESIS: '2009-01-03', WARMUP: 730 };

export const RISK_SOURCES = [
  { key: 'price', label: 'Price risk', note: 'log(price / 374-day average) × time^0.395, rescaled 0–1 — a rebuild of the risk chart in Benjamin Cowen\'s videos' },
  { key: 'heat', label: 'Cycle Heat', note: 'average 4-year percentile of the 13 composite indicators in this dashboard, ÷ 100' },
  { key: 'blend', label: 'Blend', note: 'average of price risk and Cycle Heat' },
];
export const RISK_NORMS = [
  { key: 'hind', label: 'Hindsight', note: 'rescaled with the full history\'s min and max (as on the published charts)' },
  { key: 'walk', label: 'Walk-forward', note: 'rescaled with only the history known on each day' },
];

// Ten bands of 0.1. buy = multiple of the $100 weekly deposit to spend; deploy = share of
// the extra cash reserve also spent that week; sell = share of the stack sold that week.
// These multiples were picked after looking at the backtest (in-sample), so read the
// result as a description of the past, not as an out-of-sample test.
export const RISK_BANDS = [
  { lo: 0.0, hi: 0.1, side: 'buy', buy: 3, deploy: 0.20, sell: 0, label: 'Buy 3× + 20% of reserve', short: 'Buy 3×' },
  { lo: 0.1, hi: 0.2, side: 'buy', buy: 2, deploy: 0.10, sell: 0, label: 'Buy 2× + 10% of reserve', short: 'Buy 2×' },
  { lo: 0.2, hi: 0.3, side: 'buy', buy: 1.5, deploy: 0.05, sell: 0, label: 'Buy 1.5× + 5% of reserve', short: 'Buy 1.5×' },
  { lo: 0.3, hi: 0.4, side: 'buy', buy: 1, deploy: 0, sell: 0, label: 'Buy 1×', short: 'Buy 1×' },
  { lo: 0.4, hi: 0.5, side: 'mid', buy: 1, deploy: 0, sell: 0, label: 'Buy 1×', short: 'Buy 1×' },
  { lo: 0.5, hi: 0.6, side: 'mid', buy: 1, deploy: 0, sell: 0, label: 'Buy 1×', short: 'Buy 1×' },
  { lo: 0.6, hi: 0.7, side: 'sell', buy: 0.5, deploy: 0, sell: 0, label: 'Buy 0.5×', short: 'Buy 0.5×' },
  { lo: 0.7, hi: 0.8, side: 'sell', buy: 0, deploy: 0, sell: 0.01, label: 'Sell 1% / week', short: 'Sell 1%/wk' },
  { lo: 0.8, hi: 0.9, side: 'sell', buy: 0, deploy: 0, sell: 0.03, label: 'Sell 3% / week', short: 'Sell 3%/wk' },
  { lo: 0.9, hi: 1.01, side: 'sell', buy: 0, deploy: 0, sell: 0.05, label: 'Sell 5% / week', short: 'Sell 5%/wk' },
];
export const bandOf = r => (Number.isFinite(r) ? RISK_BANDS[Math.max(0, Math.min(9, Math.floor(r * 10)))] : null);

const fin = Number.isFinite;
const DAY = 864e5;
const median = v => { const s = [...v].sort((a, b) => a - b), n = s.length; return n ? (n % 2 ? s[n >> 1] : (s[n / 2 - 1] + s[n / 2]) / 2) : null; };

function sma(a, w) {
  const out = new Float64Array(a.length).fill(NaN);
  let s = 0, n = 0;
  for (let i = 0; i < a.length; i++) {
    if (fin(a[i])) { s += a[i]; n++; }
    if (i >= w && fin(a[i - w])) { s -= a[i - w]; n--; }
    if (i >= w - 1 && n === w) out[i] = s / w;
  }
  return out;
}

// Raw (un-rescaled) price risk and the pieces needed to invert it.
function priceRaw(M) {
  const P = M.G.price, ma = sma(P, RISK.MA), g0 = Date.parse(RISK.GENESIS + 'T00:00:00Z') / DAY;
  const t = new Float64Array(P.length), raw = new Float64Array(P.length).fill(NaN);
  for (let i = 0; i < P.length; i++) {
    t[i] = Math.pow(M.G.first + i - g0, RISK.EXP);
    if (fin(P[i]) && fin(ma[i]) && P[i] > 0) raw[i] = (Math.log(P[i]) - Math.log(ma[i])) * t[i];
  }
  return { raw, ma, t };
}

function rescale(raw, mode) {
  const out = new Float64Array(raw.length).fill(NaN);
  let first = -1; for (let i = 0; i < raw.length; i++) if (fin(raw[i])) { first = i; break; }
  if (first < 0) return { r: out, lo: NaN, hi: NaN, los: out, his: out };
  const los = new Float64Array(raw.length).fill(NaN), his = new Float64Array(raw.length).fill(NaN);
  if (mode === 'hind') {
    let lo = Infinity, hi = -Infinity;
    for (const v of raw) if (fin(v)) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
    for (let i = 0; i < raw.length; i++) if (fin(raw[i])) { out[i] = (raw[i] - lo) / (hi - lo); los[i] = lo; his[i] = hi; }
    return { r: out, lo, hi, los, his };
  }
  let lo = Infinity, hi = -Infinity;
  for (let i = first; i < raw.length; i++) {
    if (!fin(raw[i])) continue;
    lo = Math.min(lo, raw[i]); hi = Math.max(hi, raw[i]);
    if (i - first >= RISK.WARMUP && hi > lo) { out[i] = (raw[i] - lo) / (hi - lo); los[i] = lo; his[i] = hi; }
  }
  return { r: out, lo, hi, los, his };
}

// Weekly dynamic DCA between grid days a (incl.) and b (excl.).
function simulate(M, mondays, risk, a, b, dynamic, track = false) {
  const P = M.G.price;
  let cash = 0, btc = 0, dep = 0, sold = 0, last = NaN;
  const curve = track ? [] : null;
  for (const i of mondays) {
    if (i < a || i >= b || !fin(risk[i])) continue;
    cash += 100; dep += 100; last = P[i];
    if (!dynamic) { btc += cash / P[i]; cash = 0; }
    else {
      const B = bandOf(risk[i]);
      if (B.buy || B.deploy) { const amt = Math.min(cash, 100 * B.buy + Math.max(0, cash - 100) * (B.deploy || 0)); btc += amt / P[i]; cash -= amt; }
      if (B.sell && btc > 0) { const q = btc * B.sell; btc -= q; cash += q * P[i]; sold += q * P[i]; }
    }
    if (track) curve.push({ x: i, value: btc * P[i] + cash, dep, btc, cash });
  }
  return dep ? { dep, btc, cash, sold, value: btc * last + cash, mult: (btc * last + cash) / dep, curve } : null;
}

function bandOutcomes(M, risk) {
  const rows = RISK_BANDS.map(B => ({ band: B, fwd: [], days: 0, episodes: 0, last: -99 }));
  let now = 0;
  for (let i = 0; i <= M.lastIdx; i++) {
    const B = bandOf(risk[i]); if (!B) continue;
    const row = rows[RISK_BANDS.indexOf(B)];
    row.days++;
    if (i === M.lastIdx) now = RISK_BANDS.indexOf(B);
    if (i - row.last > 30) row.episodes++;
    row.last = i;
    if (i + 365 <= M.lastIdx && fin(M.G.price[i + 365]) && fin(M.G.price[i])) row.fwd.push((M.G.price[i + 365] / M.G.price[i] - 1) * 100);
  }
  const total = rows.reduce((s, r) => s + r.days, 0);
  return rows.map((r, j) => {
    const v = r.fwd.slice().sort((x, y) => x - y), q = x => v[Math.floor(x * (v.length - 1))];
    return { band: r.band, now: j === now, days: r.days, share: total ? r.days / total : 0, episodes: r.episodes, n: v.length,
      median: v.length ? median(v) : null, p10: v.length ? q(0.1) : null, p90: v.length ? q(0.9) : null, up: v.length ? (v.filter(x => x > 0).length / v.length) * 100 : null };
  });
}

function study(M, mondays, risk) {
  let first = -1; for (let i = 0; i < risk.length; i++) if (fin(risk[i])) { first = i; break; }
  const end = M.lastIdx + 1;
  const all = { dca: simulate(M, mondays, risk, first, end, false, true), dyn: simulate(M, mondays, risk, first, end, true, true), from: M.G.dates[first] };
  const cycles = [];
  for (const c of M.cycles.filter(x => x.k >= 1)) {
    const a = Math.max(c.start, first), b = Math.min(c.end, end);
    if (a >= b) continue;
    const d = simulate(M, mondays, risk, a, b, false), y = simulate(M, mondays, risk, a, b, true);
    if (!d || d.dep < 5200) continue;
    cycles.push({ k: c.k, from: M.G.dates[a], to: M.G.dates[b - 1], live: c.end > M.lastIdx, dca: d, dyn: y, diff: (y.value / d.value - 1) * 100 });
  }
  return { all, cycles, outcomes: bandOutcomes(M, risk) };
}

const CACHE = new WeakMap();
export function computeRisk(M) {
  if (CACHE.has(M)) return CACHE.get(M);
  const P = M.G.price, i = M.lastIdx;
  const pr = priceRaw(M);
  const heat = M.series.heat.map(v => (fin(v) ? Math.max(0, Math.min(1, v / 100)) : NaN));
  const mondays = []; for (let j = 0; j <= i; j++) if (fin(P[j]) && new Date(M.G.dates[j] + 'T00:00:00Z').getUTCDay() === 1) mondays.push(j);
  const per = {};
  const get = (src, norm) => {
    const key = src + ':' + norm;
    if (per[key]) return per[key];
    const sc = rescale(pr.raw, norm);
    const r = src === 'price' ? sc.r : src === 'heat' ? heat : sc.r.map((v, j) => (fin(v) && fin(heat[j]) ? (v + heat[j]) / 2 : NaN));
    // Price that would put today's reading in each band (price source only; the 374-day average moves slowly, so good for days, not months).
    let levels = null;
    if (src !== 'heat' && fin(sc.los[i])) {
      const at = rr => {
        // blend: price risk needed = 2·rr − heat
        const pr0 = src === 'blend' ? 2 * rr - heat[i] : rr;
        const x = sc.los[i] + pr0 * (sc.his[i] - sc.los[i]);
        return Math.exp(x / pr.t[i] + Math.log(pr.ma[i]));
      };
      levels = Array.from({ length: 11 }, (_, k) => ({ r: k / 10, price: at(k / 10) }));
    }
    return (per[key] = { risk: r, now: r[i], levels, study: null, lazyStudy() { return (this.study ??= study(M, mondays, r)); } });
  };
  const out = { M, get, heat, priceRaw: pr.raw, ma: pr.ma };
  CACHE.set(M, out);
  return out;
}
