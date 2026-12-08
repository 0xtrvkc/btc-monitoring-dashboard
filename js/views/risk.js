import { computeRisk, RISK_SOURCES, RISK_NORMS, RISK_BANDS, bandOf } from '../risk.js';
import { fin, esc, usd, int, cyc, themeColors, group, joinGroup, pts, cycleMarkers, tipRow, plainChart, bindTips, yearTicks, compactNum } from '../ui.js';

const state = { src: 'price', norm: 'hind' };
const sgn = (v, d = 0) => (fin(v) ? (v >= 0 ? '+' : '') + v.toFixed(d) + '%' : '—');

// Diverging scale on the theme's own poles (--cold blue ↔ --hot red) with a gray
// midpoint, stepped into five action levels instead of blended, so each step reads
// as its own colour. Steps checked with the dataviz palette validator per theme
// (adjacent pairs ΔE ≥ 15, colour-blind ΔE ≥ 15; the gray midpoint is gray by design).
export const RISK_STEPS = [
  { lo: 0, hi: 0.2, label: 'Strong buy', dark: '#3a7ae8', light: '#1a56b8' },
  { lo: 0.2, hi: 0.4, label: 'Buy', dark: '#86b6f7', light: '#5b95e8' },
  { lo: 0.4, hi: 0.6, label: 'DCA', dark: '#76766f', light: '#5f5f5a', neutral: true },
  { lo: 0.6, hi: 0.8, label: 'Slow / sell', dark: '#ff9a7a', light: '#ee8466' },
  { lo: 0.8, hi: 1.01, label: 'Strong sell', dark: '#e0382c', light: '#b3241a' },
];
const isLight = () => document.documentElement.dataset.theme === 'light';
const stepOf = r => RISK_STEPS[Math.max(0, Math.min(4, Math.floor(Math.max(0, r) * 5)))];
const hexA = (hex, a) => (a >= 1 ? hex : `rgba(${parseInt(hex.slice(1, 3), 16)},${parseInt(hex.slice(3, 5), 16)},${parseInt(hex.slice(5, 7), 16)},${a})`);
export function riskColor(r, a = 1) {
  if (!fin(r)) return `rgba(128,128,128,${a * 0.4})`;
  const S = stepOf(r);
  return hexA(isLight() ? S.light : S.dark, a);
}
// Background band tint: the step colour, faint; the neutral DCA zone stays clear.
const bandFill = B => { const m = (B.lo + Math.min(1, B.hi)) / 2; return stepOf(m).neutral ? 'transparent' : riskColor(m, isLight() ? 0.13 : 0.16); };
const stepBar = (h = 12) => `<div style="display:flex;gap:2px;height:${h}px;border-radius:6px;overflow:hidden">${RISK_STEPS.map(S => `<span style="flex:1;background:${riskColor((S.lo + Math.min(1, S.hi)) / 2)}"></span>`).join('')}</div>`;
const sideChip = B => `<span class="chip ${B.side === 'buy' ? 'bottom' : B.side === 'sell' ? 'top' : 'mid'}"><i></i>${B.lo.toFixed(1)}–${Math.min(1, B.hi).toFixed(1)}</span>`;

export function render(main, ctx) {
  const { M } = ctx, R = computeRisk(M);
  main.innerHTML = `
  <div class="page-h"><div><h1>Risk metric &amp; dynamic DCA</h1>
    <p>One number from 0 to 1 for how stretched Bitcoin is. Low risk = buy more, high risk = buy less or take profit. Split into ten 0.1 bands, each with a fixed weekly action, and tested against plain weekly DCA on every past cycle.</p></div></div>
  <div class="row" style="margin:0 0 14px;gap:12px;flex-wrap:wrap">
    <span class="note">Source</span><div class="seg" id="rk-src">${RISK_SOURCES.map(s => `<button data-k="${s.key}" aria-pressed="${state.src === s.key}">${esc(s.label)}</button>`).join('')}</div>
    <span class="note" style="margin-left:8px">Scale</span><div class="seg" id="rk-norm">${RISK_NORMS.map(s => `<button data-k="${s.key}" aria-pressed="${state.norm === s.key}">${esc(s.label)}</button>`).join('')}</div>
    <span class="note" id="rk-note" style="flex:1;min-width:280px"></span></div>
  <div id="rk-body"></div>`;
  const draw = () => {
    const src = RISK_SOURCES.find(s => s.key === state.src), norm = RISK_NORMS.find(s => s.key === state.norm);
    main.querySelector('#rk-note').innerHTML = esc(src.note) + (state.src === 'heat' ? ' · already walk-forward, so Scale has no effect' : ' · ' + esc(norm.note));
    main.querySelectorAll('#rk-norm button').forEach(b => { b.disabled = state.src === 'heat'; b.style.opacity = state.src === 'heat' ? 0.45 : 1; });
    body(main.querySelector('#rk-body'), M, R.get(state.src, state.norm), src);
  };
  for (const [id, key] of [['#rk-src', 'src'], ['#rk-norm', 'norm']]) {
    main.querySelectorAll(id + ' button').forEach(b => b.onclick = () => {
      state[key] = b.dataset.k; main.querySelectorAll(id + ' button').forEach(x => x.setAttribute('aria-pressed', x === b)); draw();
    });
  }
  draw();
  bindTips(main);
}

function body(el, M, X, src) {
  const i = M.lastIdx, r = X.now, B = bandOf(r), S = X.lazyStudy(), P = M.G.price[i];
  const levels = X.levels;
  const tops = M.cycles.filter(c => c.k >= 1).map(c => ({ c, t: X.risk[c.top.i], b: c.bottom ? X.risk[c.bottom.i] : NaN }));
  const beat = S.cycles.filter(c => c.diff > 0).length;
  el.innerHTML = `
  <div class="card"><div class="card-h"><h3>BTC price and ${esc(src.label.toLowerCase())}</h3><span class="sub">price on the left (log) · risk on the right · price and bands coloured by risk step: blue = buy, red = sell</span></div>
      <div class="chart" style="height:520px"><canvas id="rk-main"></canvas></div>
      <div class="legend" style="margin-top:8px">${RISK_STEPS.map(S => `<span><i style="background:${riskColor((S.lo + Math.min(1, S.hi)) / 2)};height:4px"></i>${S.lo.toFixed(1)}–${Math.min(1, S.hi).toFixed(1)} ${esc(S.label)}</span>`).join('')}<span><i style="background:var(--muted);height:1px"></i>Risk (right axis)</span></div></div>
  <div class="grid g2 mt">
      <div class="card" style="display:flex;flex-direction:column"><div class="kicker">${esc(src.label)} · as of ${M.G.dates[i]}</div>
        <div class="row" style="margin:8px 0 4px;gap:14px"><span class="big" style="color:${riskColor(r)}">${fin(r) ? r.toFixed(2) : '—'}</span>${B ? sideChip(B) : ''}</div>
        <div class="lead">${B ? `This week's action: <b>${esc(B.label)}</b>` : 'Not enough history yet.'}</div>
        <div style="margin-top:14px">${stepBar()}</div>
        <div style="position:relative;height:0">${fin(r) ? `<i style="position:absolute;left:${r * 100}%;top:-16px;width:4px;height:20px;border-radius:2px;background:var(--text);box-shadow:0 0 0 2px var(--surface-chart);transform:translateX(-2px)"></i>` : ''}</div>
        <div class="row note" style="justify-content:space-between;margin-top:5px"><span>0 · buy</span><span>0.5</span><span>sell · 1</span></div>
        <div class="note" style="margin-top:10px">Same measure at past turns: ${tops.map(x => `${cyc(x.c.k)} top <b class="t2">${fin(x.t) ? x.t.toFixed(2) : '—'}</b>${x.c.top.final ? '' : '?'}${x.c.bottom?.final ? `, bottom <b class="t2">${fin(x.b) ? x.b.toFixed(2) : '—'}</b>` : ''}`).join(' · ')}</div>
        <div class="row" style="justify-content:space-between;margin-top:16px"><span class="kicker">Last 12 months</span><span class="note">${fin(X.risk[i - 365]) ? `a year ago <b class="t2">${X.risk[i - 365].toFixed(2)}</b> · ` : ''}range <b class="t2">${yr(X.risk, i).lo.toFixed(2)}–${yr(X.risk, i).hi.toFixed(2)}</b></span></div>
        <div class="chart" style="flex:1;min-height:150px;margin-top:6px;position:relative"><canvas id="rk-12m"></canvas></div></div>
      <div class="card"><div class="card-h"><h3>Price for each risk level today</h3></div>
        ${levels ? `<div class="tbl-wrap compact"><table><thead><tr><th>Risk</th><th class="n" title="BTC price at the bottom of each band today">Price</th><th class="n">vs now</th><th>Action</th></tr></thead><tbody>
          ${levels.slice(0, 10).map((l, j) => { const b = RISK_BANDS[j], on = b === B; return `<tr ${on ? 'class="sel"' : ''}><td>${sideChip(b)}</td><td class="n">${l.price >= 1e6 ? usd(l.price, true) : usd(l.price)}</td><td class="n">${sgn((l.price / P - 1) * 100)}</td><td>${esc(b.short)}${on ? ' <span class="note">←</span>' : ''}</td></tr>`; }).join('')}
        </tbody></table></div>
        <div class="note" style="margin-top:8px">${state.src === 'blend' ? 'Holds Cycle Heat at today\'s value. ' : ''}The 374-day average moves slowly, so these levels hold for days, not months.</div>`
        : `<div class="note">Cycle Heat is a percentile of 13 on-chain and price indicators, so it can't be turned back into one price. Switch to Price risk or Blend to see levels.</div>`}</div>
  </div>

  <div class="grid g2 mt">
    <div class="card"><div class="card-h"><h3>Time in each band and what came next</h3><span class="sub">BTC return over the following 12 months</span></div>
      <div class="tbl-wrap compact"><table><thead><tr><th>Band</th><th>Action</th><th class="n">Share of days</th><th class="n">Median 12m</th><th class="n">Middle 80%</th><th class="n">Up</th><th class="n">Episodes</th></tr></thead><tbody>
      ${S.outcomes.map(o => `<tr ${o.now ? 'class="sel"' : ''}><td>${sideChip(o.band)}</td><td>${esc(o.band.short)}${o.now ? ' <span class="note">←</span>' : ''}</td><td class="n">${(o.share * 100).toFixed(0)}%</td>${o.n ? `<td class="n"><b>${sgn(o.median)}</b></td><td class="n">${sgn(o.p10)} to ${sgn(o.p90)}</td><td class="n">${o.up.toFixed(0)}%</td>` : '<td colspan="3" class="muted n">no 12-month outcome yet</td>'}<td class="n">${o.episodes}</td></tr>`).join('')}
      </tbody></table></div>
      <div class="note" style="margin-top:8px">Days inside one episode move together; a band with 2–3 episodes is anecdote, not statistics.</div></div>
    <div class="card"><div class="card-h"><h3>Dynamic DCA vs plain weekly DCA</h3><span class="sub">$100 deposited every Monday from ${S.all.from}</span></div>
      <div class="grid g3" style="gap:10px">
        <div class="callout"><div class="note">Plain DCA</div><div class="mid">×${S.all.dca.mult.toFixed(1)}</div><div class="note">${usd(S.all.dca.dep, true)} in → ${usd(S.all.dca.value, true)}</div></div>
        <div class="callout"><div class="note">Dynamic DCA</div><div class="mid">×${S.all.dyn.mult.toFixed(1)}</div><div class="note">${usd(S.all.dyn.dep, true)} in → ${usd(S.all.dyn.value, true)} · ${usd(S.all.dyn.cash, true)} cash</div></div>
        <div class="callout"><div class="note">Difference</div><div class="mid" style="color:${S.all.dyn.value > S.all.dca.value ? 'var(--good)' : 'var(--serious)'}">${sgn((S.all.dyn.value / S.all.dca.value - 1) * 100)}</div><div class="note">beat DCA in ${beat} of ${S.cycles.length} cycles</div></div>
      </div>
      <div class="tbl-wrap compact" style="margin-top:12px"><table><thead><tr><th>Cycle</th><th class="n">Plain DCA</th><th class="n">Dynamic</th><th class="n">Dynamic vs DCA</th><th class="n">Cash</th></tr></thead><tbody>
        ${S.cycles.map(c => `<tr><td title="${c.from} → ${c.to}"><b>${cyc(c.k)}</b> <span class="note">${c.from.slice(0, 4)}–${c.live ? 'now' : c.to.slice(0, 4)}</span></td><td class="n">×${c.dca.mult.toFixed(2)}</td><td class="n">×${c.dyn.mult.toFixed(2)}</td><td class="n" style="color:${c.diff > 0 ? 'var(--good)' : 'var(--serious)'}"><b>${sgn(c.diff, 1)}</b></td><td class="n">${((c.dyn.cash / c.dyn.value) * 100).toFixed(0)}%</td></tr>`).join('')}
      </tbody></table></div>
      <div class="note" style="margin-top:8px">Each cycle runs halving to halving, valued at the last day. Unspent cash counts at face value (no interest). No fees or taxes.</div></div>
  </div>

  <div class="card mt"><div class="card-h"><h3>Portfolio value: dynamic vs plain DCA</h3><span class="sub">whole history, log scale · grey = total deposited</span></div>
    <div class="chart" style="height:260px"><canvas id="rk-eq"></canvas></div>
    <div class="legend" style="margin-top:6px"><span><i style="background:#3987e5"></i>Dynamic DCA</span><span><i style="background:var(--text-2)"></i>Plain DCA</span><span><i class="dash" style="color:var(--muted)"></i>Deposited</span></div></div>

  <div class="card mt"><div class="card-h"><h3>The weekly rules</h3><span class="sub">$100 deposited every Monday; the band on that day decides what happens</span></div>
    <div class="grid" style="grid-template-columns:repeat(5,minmax(0,1fr));gap:8px">${RISK_BANDS.map(b => `<div class="callout" style="border-color:${riskColor((b.lo + Math.min(1, b.hi)) / 2, 0.6)}">${sideChip(b)}<div style="margin-top:6px;font-weight:600">${esc(b.label)}</div></div>`).join('')}</div>
    <div class="note" style="margin-top:10px">“Reserve” = cash saved while the rules bought less than the deposit, plus the proceeds of sells. These multiples were chosen after looking at the backtest, so the result above is in-sample: it describes the past, it doesn't prove the rules will work next cycle.</div></div>

  <div class="callout mt"><b>Method and limits.</b> Price risk = (ln price − ln 374-day average) × (days since 3 Jan 2009)<sup>0.395</sup>, rescaled to 0–1 between the lowest and highest reading — a public rebuild of the risk chart shown in Benjamin Cowen's videos, not his exact (unpublished) model. With <b>Hindsight</b> scaling the past peaks sit near 1 only because we know they were peaks; <b>Walk-forward</b> uses only data known on each day (needs 2 years first). Peaks have shrunk every cycle, so the recent tops read ${tops.filter(x => x.c.k >= 3).map(x => `${cyc(x.c.k)} ${fin(x.t) ? x.t.toFixed(2) : '—'}`).join(', ')} on price risk — the top sell bands may not trigger again. Cycle Heat adapts to that because it ranks each indicator against only its last 4 years. 4 cycles is a small sample. Descriptive only, not financial advice.</div>`;
  drawMain(M, X);
  drawYear(M, X);
  drawEquity(M, S);
}

function drawMain(M, X) {
  const C = themeColors(), r = X.risk, P = M.G.price;
  let from = 0; while (from < r.length && !fin(r[from])) from++;
  const to = M.lastIdx;
  const priceData = pts(P, from, to, 2), riskData = pts(r, from, to, 2);
  const g = group('risk', x => {
    if (x < from || x > to) return '';
    const B = bandOf(r[x]);
    return `<div class="th">${M.G.dates[x]}</div>` + tipRow('Price', usd(P[x])) + tipRow('Risk', fin(r[x]) ? r[x].toFixed(3) : '—', riskColor(r[x])) + (B ? tipRow('Band', esc(B.label)) : '');
  });
  const A = {};
  RISK_BANDS.forEach((B, j) => {
    A['b' + j] = { type: 'box', yScaleID: 'yr', xScaleID: 'x', yMin: B.lo, yMax: Math.min(1, B.hi), backgroundColor: bandFill(B), borderWidth: 0, drawTime: 'beforeDatasetsDraw',
      label: { display: true, content: B.side === 'buy' ? 'Buy' : B.side === 'mid' ? 'DCA' : B.lo >= 0.7 ? 'Sell' : 'Slow', position: { x: 'center', y: 'center' }, color: C.text2, font: { size: 11, weight: '600' } } };
  });
  for (const v of [0.4, 0.6]) A['l' + v] = { type: 'line', yScaleID: 'yr', yMin: v, yMax: v, borderColor: v === 0.4 ? 'rgba(57,135,229,.7)' : 'rgba(208,59,59,.7)', borderWidth: 1.2 };
  Object.assign(A, cycleMarkers(M, from, to, { labels: false, extremes: false }));
  const ch = plainChart(document.getElementById('rk-main'), {
    type: 'line',
    data: { datasets: [
      { label: 'Risk', data: riskData, yAxisID: 'yr', borderColor: C.muted, borderWidth: 1, pointRadius: 0, tension: 0, order: 2 },
      { label: 'Price', data: priceData, yAxisID: 'y', borderWidth: 3, pointRadius: 0, tension: 0, order: 1,
        segment: { borderColor: s => riskColor(r[Math.round(s.p1.parsed.x)]) } },
    ] },
    options: {
      responsive: true, maintainAspectRatio: false, animation: false, parsing: false, normalized: true,
      interaction: { mode: 'nearest', intersect: false, axis: 'x' },
      scales: {
        x: { type: 'linear', min: from, max: to, grid: { color: C.grid, drawTicks: false }, border: { display: false },
          ticks: { color: C.muted, maxRotation: 0, autoSkip: false, padding: 6, callback: v => M.G.dates[Math.round(v)]?.slice(0, 4) ?? '' },
          afterBuildTicks: s => yearTicks(M, s, 1) },
        y: { type: 'logarithmic', position: 'left', grid: { color: C.grid, drawTicks: false }, border: { display: false },
          title: { display: true, text: 'BTC price ($)', color: C.muted, font: { size: 11 } },
          ticks: { color: C.muted, padding: 8, callback: v => (/^[15]/.test(String(v)) ? usd(v, true) : '') }, afterFit: s => { s.width = 66; } },
        yr: { type: 'linear', position: 'right', min: 0, max: 1, grid: { display: false }, border: { display: false },
          title: { display: true, text: 'Risk', color: C.muted, font: { size: 11 } },
          ticks: { color: C.muted, stepSize: 0.1, callback: v => v.toFixed(1) } },
      },
      plugins: { legend: { display: false }, tooltip: { enabled: false }, crosshair: { group: g }, annotation: { annotations: A } },
    },
  });
  joinGroup(g, ch);
}

const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const monthLbl = d => (d ? MON[Number(d.slice(5, 7)) - 1] + (d.slice(5, 7) === '01' ? " '" + d.slice(2, 4) : '') : '');

// Lowest and highest risk over the 365 days ending at i.
function yr(r, i) {
  let lo = Infinity, hi = -Infinity;
  for (let k = Math.max(0, i - 364); k <= i; k++) if (fin(r[k])) { lo = Math.min(lo, r[k]); hi = Math.max(hi, r[k]); }
  return { lo, hi };
}

// Small 12-month risk chart under the gauge: line coloured by step, faint step bands, dot on today.
function drawYear(M, X) {
  const C = themeColors(), r = X.risk, to = M.lastIdx, from = Math.max(0, to - 364);
  const g = group('risk-12m', x => (x < from || x > to || !fin(r[x])) ? '' : `<div class="th">${M.G.dates[x]}</div>` + tipRow('Risk', r[x].toFixed(3), riskColor(r[x])) + tipRow('Band', esc(bandOf(r[x])?.label ?? '—')));
  const A = {};
  RISK_STEPS.forEach((S, j) => { const m = (S.lo + Math.min(1, S.hi)) / 2; if (!S.neutral) A['s' + j] = { type: 'box', yMin: S.lo, yMax: Math.min(1, S.hi), backgroundColor: riskColor(m, isLight() ? 0.09 : 0.11), borderWidth: 0, drawTime: 'beforeDatasetsDraw' }; });
  if (fin(r[to])) A.now = { type: 'point', xValue: to, yValue: r[to], radius: 4.5, backgroundColor: riskColor(r[to]), borderColor: C.surface ?? '#fff', borderWidth: 2 };
  const ch = plainChart(document.getElementById('rk-12m'), {
    type: 'line',
    data: { datasets: [{ data: pts(r, from, to, 1), borderWidth: 2.2, pointRadius: 0, tension: 0, segment: { borderColor: s => riskColor(r[Math.round(s.p1.parsed.x)]) } }] },
    options: {
      responsive: true, maintainAspectRatio: false, animation: false, parsing: false, normalized: true,
      interaction: { mode: 'nearest', intersect: false, axis: 'x' },
      layout: { padding: { right: 10, top: 6 } },
      scales: {
        x: { type: 'linear', min: from, max: to + 5, grid: { display: false }, border: { display: false },
          ticks: { color: C.muted, maxRotation: 0, autoSkip: false, padding: 4, font: { size: 10 }, callback: v => monthLbl(M.G.dates[Math.round(v)]) },
          afterBuildTicks: s => { const t = []; for (let k = from; k <= to; k++) if (M.G.dates[k]?.endsWith('-01') && Number(M.G.dates[k].slice(5, 7)) % 3 === 1) t.push({ value: k }); s.ticks = t; } },
        y: { min: 0, max: 1, grid: { color: C.grid, drawTicks: false }, border: { display: false },
          ticks: { color: C.muted, stepSize: 0.5, padding: 6, font: { size: 10 }, callback: v => v.toFixed(1) }, afterFit: s => { s.width = 30; } },
      },
      plugins: { legend: { display: false }, tooltip: { enabled: false }, crosshair: { group: g }, annotation: { annotations: A } },
    },
  });
  joinGroup(g, ch);
}

function drawEquity(M, S) {
  const C = themeColors(), d = S.all.dca.curve, y = S.all.dyn.curve;
  const g = group('risk-eq', x => {
    const j = d.findIndex(p => p.x >= x); if (j < 0) return '';
    return `<div class="th">${M.G.dates[d[j].x]}</div>` + tipRow('Deposited', usd(d[j].dep)) + tipRow('Plain DCA', usd(d[j].value), C.text2) + tipRow('Dynamic', usd(y[j].value), '#3987e5') + tipRow('… of which cash', usd(y[j].cash));
  });
  const ch = plainChart(document.getElementById('rk-eq'), {
    type: 'line',
    data: { datasets: [
      { data: d.map(p => ({ x: p.x, y: p.dep })), borderColor: C.muted, borderWidth: 1, borderDash: [4, 4], pointRadius: 0 },
      { data: d.map(p => ({ x: p.x, y: p.value })), borderColor: C.text2, borderWidth: 1.6, pointRadius: 0 },
      { data: y.map(p => ({ x: p.x, y: p.value })), borderColor: '#3987e5', borderWidth: 2.2, pointRadius: 0 },
    ] },
    options: {
      responsive: true, maintainAspectRatio: false, animation: false, parsing: false,
      scales: {
        x: { type: 'linear', min: d[0]?.x, max: d.at(-1)?.x, grid: { color: C.grid, drawTicks: false }, border: { display: false },
          ticks: { color: C.muted, maxRotation: 0, autoSkip: false, padding: 6, callback: v => M.G.dates[Math.round(v)]?.slice(0, 4) ?? '' }, afterBuildTicks: s => yearTicks(M, s, 1) },
        y: { type: 'logarithmic', grid: { color: C.grid, drawTicks: false }, border: { display: false },
          ticks: { color: C.muted, padding: 8, callback: v => (/^[1]/.test(String(v)) ? '$' + compactNum(v) : '') }, afterFit: s => { s.width = 66; } },
      },
      plugins: { legend: { display: false }, tooltip: { enabled: false }, crosshair: { group: g }, annotation: { annotations: cycleMarkers(M, d[0]?.x, d.at(-1)?.x, { labels: false, extremes: false }) } },
    },
  });
  joinGroup(g, ch);
}
