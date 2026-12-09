// Heatmaps: eight large, fully hoverable heat grids, each with a written
// explanation and findings generated from the current data (they update daily
// with the snapshot, nothing below is hard-coded commentary).
import { ALL_INDICATORS, HALVINGS } from '../config.js';
import {
  MONTHS, PHASES, HORIZONS, CYCLE_MONTHS, MONTH_DAYS,
  monthlyCalendar, cycleMonths, phaseHeat, forwardDeciles, correlation, holdingMatrix, dailyCalendar,
} from '../heatmaps.js';
import { cointMatrix } from '../coint.js';
import { fin, esc, usd, cyc, themeColors, tipRow, showTip, hideTip } from '../ui.js';

const state = { fh: 365, fm: 'median', fsort: 'rho', dm: 'avg', cm: 'dd', cmr: 'month', cr: 'level', cal: 'heat' };
const cache = {};
const RES = { month: { unit: MONTH_DAYS, word: 'month', ab: 'm' }, week: { unit: 7, word: 'week', ab: 'w' }, day: { unit: 1, word: 'day', ab: 'd' } };
const memo = (M, key, f) => { if (cache.M !== M) { for (const k in cache) delete cache[k]; cache.M = M; } return (cache[key] ??= f()); };

// ───────── colour ─────────
const isLight = () => document.documentElement.dataset.theme === 'light';
const MIDC = () => (isLight() ? [226, 225, 220] : [52, 52, 50]);
const NEG = [208, 59, 59], POS = [22, 150, 105], COLD = [57, 135, 229], HOT = [208, 59, 59];
const mix = (a, b, u) => a.map((v, j) => Math.round(v + (b[j] - v) * Math.max(0, Math.min(1, u))));
const div = (t, neg, pos) => (!fin(t) ? null : t < 0 ? mix(MIDC(), neg, -t) : mix(MIDC(), pos, t));
const retCol = (v, s) => div(Math.tanh(v / s), NEG, POS);
const heatCol = h => div((h - 50) / 50, COLD, HOT);
const rgb = a => (a ? `rgb(${a[0]},${a[1]},${a[2]})` : 'rgba(128,128,128,.10)');
const inkOn = a => (a && (0.299 * a[0] + 0.587 * a[1] + 0.114 * a[2]) / 255 > 0.6 ? '#1b1b1d' : '#ffffff');
const gradient = (f, stops = 11) => `linear-gradient(90deg, ${Array.from({ length: stops }, (_, j) => rgb(f(j / (stops - 1)))).join(',')})`;

// ───────── formatting ─────────
const sg = (v, d = 0) => (!fin(v) ? '—' : (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v * 100).toFixed(d) + '%');
const ret = v => (!fin(v) ? '—' : v >= 1 ? (1 + v).toFixed(1 + v >= 10 ? 0 : 1) + '×' : sg(v));
const cellRet = v => { if (!fin(v)) return ''; if (v >= 1) return (1 + v).toFixed(1 + v >= 10 ? 0 : 1) + '×'; const n = Math.round(v * 100); return (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n); };
const binLabel = b => `${b * 10}–${b * 10 + 10}`;
const li = s => `<li>${s}</li>`;

/*
  Generic canvas heat grid.
  o.rows  [{ label, bold, sub }]           o.cols [{ label, w }]  (w = fixed pixel width, otherwise shared)
  o.cell(r, c) → { fill:[r,g,b], text, tip, ring: css colour, dashed, faded, tick: css colour } | null
  o.labelW, o.rowH, o.headH, o.rowGaps / o.colGaps (Sets of indices a gap follows), o.cellW (fixed square cells)
  o.head(c) → header text or '' ; o.rotate (45° headers) ; o.font (cell text px)
*/
function heatGrid(host, o) {
  const C = themeColors(), font = getComputedStyle(document.body).fontFamily;
  const width = host.clientWidth || 1100, GAP = 8, nC = o.cols.length, nR = o.rows.length;
  const rowGaps = o.rowGaps || new Set(), colGaps = o.colGaps || new Set();
  const fixedW = o.cols.reduce((s, c) => s + (c.w || 0), 0), flex = o.cols.filter(c => !c.w).length;
  const cw = o.cellW || (width - o.labelW - fixedW - colGaps.size * GAP - 2) / Math.max(1, flex);
  const colX = [], colW = [];
  let x = o.labelW;
  for (let c = 0; c < nC; c++) { colX.push(x); colW.push(o.cols[c].w || cw); x += colW[c] + (colGaps.has(c) ? GAP : 0); }
  const rowY = [];
  let y = o.headH;
  for (let r = 0; r < nR; r++) { rowY.push(y); y += o.rowH + (rowGaps.has(r) ? GAP : 0); }
  const H = y + 4, W = Math.max(width, x + 2), dpr = devicePixelRatio || 1;
  host.style.position = 'relative';
  host.innerHTML = `<canvas width="${W * dpr}" height="${H * dpr}" style="width:${W}px;height:${H}px;display:block"></canvas><div class="hm-hl" hidden></div>`;
  const cv = host.querySelector('canvas'), g = cv.getContext('2d'), hl = host.querySelector('.hm-hl');
  g.scale(dpr, dpr);
  const pad = c => (colW[c] >= 6 ? 1 : 0);
  // headers
  g.fillStyle = C.muted; g.font = `11px ${font}`;
  for (let c = 0; c < nC; c++) {
    const t = o.head ? o.head(c) : o.cols[c].label; if (!t) continue;
    if (o.rotate) { g.save(); g.translate(colX[c] + colW[c] / 2 + 3, o.headH - 6); g.rotate(-Math.PI / 4); g.textAlign = 'left'; g.fillText(t, 0, 0); g.restore(); }
    else { g.textAlign = o.headAlign || 'center'; g.fillText(t, o.headAlign === 'left' ? colX[c] : colX[c] + colW[c] / 2, o.headH - 7); }
  }
  // rows
  const cells = [];
  for (let r = 0; r < nR; r++) {
    const R = o.rows[r];
    g.textAlign = 'right'; g.fillStyle = R.bold ? C.text : C.text2; g.font = `${R.bold ? '600 ' : ''}11.5px ${font}`;
    g.fillText(R.label, o.labelW - 10, rowY[r] + o.rowH / 2 + 4);
    if (R.sub) { g.fillStyle = C.muted; g.font = `10.5px ${font}`; g.textAlign = 'left'; g.fillText(R.sub, 4, rowY[r] + o.rowH / 2 + 4); }
    cells.push([]);
    for (let c = 0; c < nC; c++) {
      const k = o.cell(r, c); cells[r].push(k);
      if (!k) continue;
      const p = pad(c), X = colX[c] + p, Y = rowY[r] + 1, w = Math.max(1, colW[c] - 2 * p + (p ? 0 : 0.35)), h = o.rowH - 2;
      let fill = k.fill;
      if (fill && k.faded) fill = mix(fill, MIDC(), 0.55);
      g.fillStyle = rgb(fill);
      if (p && g.roundRect) { g.beginPath(); g.roundRect(X, Y, w, h, 3); g.fill(); } else g.fillRect(X, Y, w, h);
      if (k.tick) { const tw = Math.max(o.tickW || 1.5, w); g.fillStyle = k.tick; g.fillRect(X + w / 2 - tw / 2, rowY[r] - 1, tw, o.rowH + 2); }
      if (k.text) {
        g.font = `${k.bold ? '600 ' : ''}${o.font || 11}px ${font}`;
        if (g.measureText(k.text).width + 4 <= w) { g.fillStyle = fill ? inkOn(fill) : C.muted; g.textAlign = 'center'; g.fillText(k.text, X + w / 2, Y + h / 2 + 4); }
      }
      if (k.ring) { g.strokeStyle = k.ring; g.lineWidth = 2; g.setLineDash(k.dashed ? [3, 2] : []); g.strokeRect(X + 1, Y + 1, w - 2, h - 2); g.setLineDash([]); }
    }
  }
  // overlays: vertical marks [{ c, color, label }]
  (o.marks || []).forEach((m, j) => {
    if (m.c == null || m.c < 0 || m.c >= nC) return;
    const X = colX[m.c] + (m.at === 'end' ? colW[m.c] : m.at === 'mid' ? colW[m.c] / 2 : 0);
    g.fillStyle = m.color; g.fillRect(X - 1, o.headH - 4, 2, rowY[m.rows ?? nR - 1] + o.rowH - o.headH + 4);
    if (m.label) { g.font = `600 10.5px ${font}`; g.textAlign = X > W - 70 ? 'right' : 'center'; g.fillText(m.label, X, o.headH - 22 - (j % 2) * 13); }
  });
  const hit = (ex, ey) => {
    let c = -1, r = -1;
    for (let j = 0; j < nC; j++) if (ex >= colX[j] && ex < colX[j] + colW[j]) { c = j; break; }
    for (let j = 0; j < nR; j++) if (ey >= rowY[j] && ey < rowY[j] + o.rowH) { r = j; break; }
    return { r, c };
  };
  cv.addEventListener('mousemove', e => {
    const b = cv.getBoundingClientRect(), { r, c } = hit(e.clientX - b.left, e.clientY - b.top);
    const k = r >= 0 && c >= 0 ? cells[r][c] : null;
    if (!k || !k.tip) { hideTip(); hl.hidden = true; return; }
    hl.hidden = false; hl.style.cssText = `left:${colX[c]}px;top:${rowY[r]}px;width:${Math.max(3, colW[c])}px;height:${o.rowH}px`;
    showTip(e.clientX, e.clientY, k.tip);
  });
  cv.addEventListener('mouseleave', () => { hideTip(); hl.hidden = true; });
}

const seg = (id, key, opts) => `<div class="seg" id="${id}">${opts.map(([v, l]) => `<button data-v="${v}" aria-pressed="${String(state[key]) === String(v)}">${l}</button>`).join('')}</div>`;
function bindSeg(root, id, key, redraw, num = false) {
  root.querySelectorAll(`#${id} button`).forEach(b => b.onclick = () => {
    state[key] = num ? +b.dataset.v : b.dataset.v;
    root.querySelectorAll(`#${id} button`).forEach(x => x.setAttribute('aria-pressed', x === b));
    redraw();
  });
}
const explain = (what, how, id) => `<div class="hm-text">
  <div><div class="kicker">What it shows</div><p>${what}</p></div>
  <div><div class="kicker">How to read it</div><p>${how}</p></div>
  <div><div class="kicker">What the data says</div><ul class="hm-ins" id="${id}"></ul></div></div>`;
const legendBar = (f, left, mid, right, extra = '') => `<div class="legend hm-legend"><span>${left}</span><span class="hm-grad" style="background:${f}"></span><span>${right}</span>${mid ? `<span class="muted">${mid}</span>` : ''}${extra}</div>`;

// ═════════════════════════════════════════════════════════════════════
export function render(main, ctx) {
  const { M, W } = ctx;
  main.innerHTML = `
  <div class="page-h"><div><h1>Heatmaps</h1>
    <p>Eight ways to look at ${+W.date.slice(0, 4) - 2011}+ years of Bitcoin at once: what each indicator reading was followed by, how indicators move through the halving cycle, seasonality, cycle-aligned drawdowns, how many <i>independent</i> signals the dashboard really has, which cost bases price stays tied to, every buy-year × sell-year outcome, and a day-by-day calendar. Hover any cell for its full detail. Every finding below is computed from the data as of ${W.date} and changes as the data does.</p></div></div>
  <div class="card hm-key"><div class="card-h"><h3>Key findings</h3><span class="sub">the headline from each heatmap below · ${W.date}</span></div><div class="hm-tiles" id="hm-key"></div></div>
  ${card('fwd', 'What came next — forward return by indicator reading', 'rows = indicator · columns = its 4-year percentile, cheap → hot · cell = BTC return over the next N days', `
     ${seg('fh', 'fh', HORIZONS.map(h => [h, h >= 365 ? h / 365 + 'y' : h + 'd']))}
     ${seg('fm', 'fm', [['median', 'Median'], ['up', '% up'], ['p10', '10th pct'], ['p90', '90th pct']])}
     ${seg('fsort', 'fsort', [['rho', 'By ρ'], ['reg', 'Registry']])}`)}
  ${card('dna', 'Cycle DNA — every indicator through the 48 months after a halving', 'rows = indicator · columns = months since the halving · cell = average 4-year percentile in that month', `
     ${seg('dm', 'dm', [['avg', 'Completed cycles avg'], ...M.cycles.filter(c => c.k >= 1 && c.start <= M.lastIdx).map(c => [c.k, cyc(c.k) + (c.live ? ' (live)' : '')]), ['diff', 'Live − average']])}`)}
  ${card('cal', 'Monthly returns calendar & halving-year seasonality', 'rows = year (H = halving year) · columns = month · cell = close-to-close return', '')}
  ${card('cm', 'Cycle months — drawdown, returns and multiples aligned to the halving', 'rows = cycle · columns = months, weeks or days since the halving · ring / tick = cycle top (red) / bottom (blue)', `
     ${seg('cmm', 'cm', [['dd', 'Drawdown from cycle high'], ['ret', 'Return'], ['mult', '× halving-day price']])}
     ${seg('cmr', 'cmr', [['month', 'Month'], ['week', 'Week'], ['day', 'Day']])}`)}
  <div class="grid hm-split mt">
    ${card('cor', 'How many independent signals?', 'correlation of indicators’ 4-year percentiles · weekly samples · clustered order', `
       ${seg('cr', 'cr', [['level', 'Levels'], ['change', '4-week changes']])}`, true)}
    ${card('hold', 'Buy year × sell year', 'annualised return buying the first close of the row year, selling at the first close of the column year', '', true)}
  </div>
  ${card('coi', 'Cointegration — price and its anchors', 'rows = y, columns = x in ln y = α + β · ln x · cell = Engle-Granger p-value (green = the two stay tied) · weekly samples', '')}
  ${card('day', 'Daily calendar — one row per year, one column per day', 'cell = 4-year percentile that day · white ticks = halvings · red / blue ticks = cycle top / bottom', `
     <select class="sel" id="cal-ind" aria-label="Indicator">${ALL_INDICATORS.map(x => `<option value="${x.id}" ${x.id === state.cal ? 'selected' : ''}>${esc(x.name)}</option>`).join('')}</select>`)}
  <div class="footer">Historical, descriptive analysis of three completed halving cycles and one live one. Overlapping windows, few independent episodes: treat every pattern as a hypothesis, not a rule. Not financial advice.</div>`;

  const draw = {
    fwd: () => drawForward(main, M), dna: () => drawDna(main, M), cal: () => drawCalendar(main, M), cm: () => drawCycleMonths(main, M),
    cor: () => drawCorrelation(main, M), coi: () => drawCoint(main, M), hold: () => drawHolding(main, M), day: () => drawDaily(main, M),
  };
  bindSeg(main, 'fh', 'fh', () => { draw.fwd(); keyFindings(main, M); }, true);
  bindSeg(main, 'fm', 'fm', draw.fwd);
  bindSeg(main, 'fsort', 'fsort', draw.fwd);
  bindSeg(main, 'dm', 'dm', draw.dna);
  bindSeg(main, 'cmm', 'cm', draw.cm);
  bindSeg(main, 'cmr', 'cmr', draw.cm);
  bindSeg(main, 'cr', 'cr', () => { draw.cor(); keyFindings(main, M); });
  main.querySelector('#cal-ind').onchange = e => { state.cal = e.target.value; draw.day(); };
  for (const f of Object.values(draw)) f();
  keyFindings(main, M);
}

function card(id, title, sub, controls, half = false) {
  return `<div class="card ${half ? '' : 'mt'} hm-card" id="card-${id}"><div class="card-h"><h3>${title}</h3>${controls ? `<div class="right">${controls}</div>` : ''}</div>
    <div class="hm-sub">${sub}</div>
    <div class="hm-host" id="hm-${id}"></div><div id="leg-${id}"></div><div id="txt-${id}"></div></div>`;
}

// ═════════════════════ 1. forward returns ═════════════════════
function drawForward(main, M) {
  const h = state.fh, rows0 = memo(M, 'fwd' + h, () => forwardDeciles(M, h));
  const comp = rows0[0], rest = rows0.slice(1);
  const rows = [comp, ...(state.fsort === 'rho' ? [...rest].sort((a, b) => (fin(a.rho) ? a.rho : 9) - (fin(b.rho) ? b.rho : 9)) : rest)];
  const meds = rows.flatMap(r => r.cells.map(c => Math.abs(c.median))).filter(fin).sort((a, b) => a - b);
  const s = Math.max(0.06, meds[Math.floor(meds.length * 0.8)] || 0.3);
  const metric = state.fm, C = themeColors();
  const val = c => (metric === 'up' ? c.up : c[metric]);
  const colOf = v => (metric === 'up' ? div((v - 0.5) * 2.4, NEG, POS) : retCol(v, s));
  const txtOf = v => (metric === 'up' ? (fin(v) ? Math.round(v * 100) + '%' : '') : cellRet(v));
  const cols = [...Array.from({ length: 10 }, (_, b) => ({ label: binLabel(b) })), { label: 'ρ', w: 58 }, { label: 'cheap < 20', w: 82 }, { label: 'hot ≥ 80', w: 82 }];
  const hz = h >= 365 ? `${h / 365} year${h > 365 ? 's' : ''}` : `${h} days`;
  heatGrid(main.querySelector('#hm-fwd'), {
    rows: rows.map(r => ({ label: r.ind.short === 'Heat' ? 'Cycle Heat' : r.ind.short, bold: r.ind.id === 'heat' })),
    cols, labelW: 120, rowH: 30, headH: 26, rowGaps: new Set([0]), colGaps: new Set([9]), font: 11.5,
    cell: (ri, c) => {
      const R = rows[ri];
      if (c === 10) return { fill: div(-R.rho * 2, NEG, POS), text: fin(R.rho) ? R.rho.toFixed(2) : '—', bold: true,
        tip: `<div class="th">${esc(R.ind.name)} · ρ</div>` + tipRow('Spearman ρ (reading vs next ' + hz + ')', fin(R.rho) ? R.rho.toFixed(3) : '—') + tipRow('Days in sample', R.n.toLocaleString()) +
          `<div class="muted" style="margin-top:4px;white-space:normal">Negative = cheap readings were followed by better returns than hot ones (the signal works as intended). Near 0 = the reading said little about what came next. Positive = inverted.</div>` };
      if (c === 11 || c === 12) {
        const S = c === 11 ? R.low : R.high;
        return { fill: S.n >= 30 ? retCol(S.median, s) : null, text: S.n >= 30 ? ret(S.median) : 'n/a', faded: S.n < 120,
          tip: `<div class="th">${esc(R.ind.name)} · ${c === 11 ? 'cheapest 20%' : 'hottest 20%'} of its 4 years</div>` + statTips(S, hz) };
      }
      const k = R.cells[c]; if (!k.n) return { fill: null, text: '', tip: `<div class="th">${esc(R.ind.name)} · ${binLabel(c)} pct</div><div class="muted">Never in this bucket (with ${hz} of data after).</div>` };
      const thin = k.episodes < 3 || k.n < 60, v = val(k);
      return {
        fill: colOf(v), text: txtOf(v), faded: thin, ring: R.nowBin === c ? C.text : null,
        tip: `<div class="th">${esc(R.ind.name)} · ${binLabel(c)}th percentile${R.nowBin === c ? ' · <span style="color:#ffd60a">today</span>' : ''}</div>` + statTips(k, hz) +
          tipRow('Separate episodes', k.episodes) + tipRow('Cycles', k.cycles.map(cyc).join(' ')) + tipRow('First / last day', `${k.first} → ${k.last}`) +
          (thin ? `<div class="muted" style="margin-top:4px">Faded: fewer than 3 separate episodes or 60 days — anecdote.</div>` : ''),
      };
    },
  });
  main.querySelector('#leg-fwd').innerHTML = metric === 'up'
    ? legendBar(gradient(t => div((t - 0.5) * 2.4, NEG, POS)), 'fell more often', 'share of days the price was higher ' + hz + ' later', 'rose more often')
    : legendBar(gradient(t => retCol((t * 2 - 1) * s * 1.5, s)), `−${Math.round(s * 150)}%`, `return over the next ${hz} · numbers in % (× when the price more than doubled) · ring = today · faded = thin sample`, `+${Math.round(s * 150)}%`);
  const txt = main.querySelector('#txt-fwd');
  if (!txt.innerHTML) txt.innerHTML = explain(
    `Every day since each indicator had two years of history, its reading was ranked against its own previous four years (0 = cheapest, 100 = hottest; flipped for indicators where a high value means "bottom", so left is always cheap). Those days are pooled into ten buckets, and each cell answers: <b>when this indicator was in this bucket, what did BTC do over the following ${'<span id="fwd-hz"></span>'}?</b> The three columns on the right summarise each row.`,
    `A useful cheap/hot signal goes <b>green on the left, grey or red on the right</b>. <b>ρ</b> is the Spearman rank correlation between the reading and the forward return over every day: the more negative, the better the reading sorted good entries from bad ones. Rows are sorted by ρ, best first; the composite sits on top. The <b>ring</b> marks where each indicator is today. Days overlap — 365 neighbouring days share almost the same next year — so the honest sample size is the <i>episode</i> count in the tooltip, and faded cells have too few to mean much.`,
    'ins-fwd');
  main.querySelector('#fwd-hz').textContent = hz;
  // findings
  const ok = rest.filter(r => fin(r.rho) && r.n > 1000).sort((a, b) => a.rho - b.rho);
  const best = ok.slice(0, 3), inverted = ok.filter(r => r.rho > 0.05);
  const nowC = comp.nowBin != null ? comp.cells[comp.nowBin] : null;
  const agree = rest.filter(r => r.nowBin != null && r.nowBin <= 1).length, have = rest.filter(r => r.nowBin != null).length;
  main.querySelector('#ins-fwd').innerHTML = [
    nowC && nowC.n ? `Cycle Heat is <b>${comp.now.toFixed(0)}</b> today (bucket ${binLabel(comp.nowBin)}). The ${nowC.n.toLocaleString()} past days in that bucket (${nowC.episodes} episode${nowC.episodes === 1 ? '' : 's'}, ${nowC.cycles.map(cyc).join(', ')}) were followed by a median <b>${ret(nowC.median)}</b> over ${hz}; up on ${Math.round(nowC.up * 100)}% of them, middle 80% ${ret(nowC.p10)} to ${ret(nowC.p90)}.` : '',
    `Across all history, Cycle Heat <b>below 20</b> led to a median ${ret(comp.low.median)} over ${hz} (up ${Math.round(comp.low.up * 100)}% of days); <b>80 or above</b> led to ${ret(comp.high.median)} (up ${Math.round(comp.high.up * 100)}%). Gap: <b>${sg(comp.spread)}</b>.`,
    best.length ? `Sharpest sorters at ${hz}: ${best.map(r => `<b>${esc(r.ind.short)}</b> (ρ ${r.rho.toFixed(2)}, cheap ${ret(r.low.median)} vs hot ${ret(r.high.median)})`).join(', ')}.` : '',
    inverted.length ? `Inverted at this horizon (hot readings were followed by <i>better</i> returns): ${inverted.map(r => `${esc(r.ind.short)} (ρ +${r.rho.toFixed(2)})`).join(', ')} — these behave like momentum, not value, over ${hz}.` : `No indicator is inverted at ${hz}.`,
    have ? `<b>${agree} of ${have}</b> indicators are in their cheapest two buckets today.` : '',
    h < 180 ? `Short horizons are mostly noise: switch to 1y or 2y to see the valuation signal emerge.` : '',
  ].filter(Boolean).map(li).join('');
}
function statTips(S, hz) {
  return tipRow('Days', S.n.toLocaleString()) + tipRow(`Median next ${hz}`, ret(S.median)) + tipRow('Mean', ret(S.mean)) +
    tipRow('Bad case (10th pct)', ret(S.p10)) + tipRow('Good case (90th pct)', ret(S.p90)) + tipRow('Share of days up', fin(S.up) ? Math.round(S.up * 100) + '%' : '—');
}

// ═════════════════════ 2. cycle DNA ═════════════════════
function drawDna(main, M) {
  const P = memo(M, 'dna', () => phaseHeat(M)), Y = memo(M, 'cm', () => cycleMonths(M)), C = themeColors();
  const mode = state.dm, live = P.liveK, nowM = P.nowMonth;
  const done = Y.rows.filter(r => !r.live), med = a => { const s = a.filter(fin).sort((x, y) => x - y); return s.length ? s[Math.floor((s.length - 1) / 2)] : null; };
  const topM = med(done.map(r => r.topMonth)), botM = med(done.map(r => r.bottomMonth));
  const val = (id, b) => {
    const D = P.byInd[id];
    if (mode === 'avg') return D.avg[b].v;
    if (mode === 'diff') return live && D.perCycle[live] ? D.perCycle[live][b] - D.avg[b].v : NaN;
    return D.perCycle[mode]?.[b] ?? NaN;
  };
  const colOf = v => (mode === 'diff' ? div(Math.max(-1, Math.min(1, v / 40)), COLD, HOT) : heatCol(v));
  const kNum = mode === 'avg' || mode === 'diff' ? null : +mode;
  heatGrid(main.querySelector('#hm-dna'), {
    rows: ALL_INDICATORS.map(x => ({ label: x.id === 'heat' ? 'Cycle Heat' : x.short, bold: x.id === 'heat' })),
    cols: Array.from({ length: CYCLE_MONTHS }, (_, b) => ({ label: String(b) })), head: b => (b % 6 === 0 ? (b === 0 ? 'halving' : `m${b}`) : ''), headAlign: 'left',
    labelW: 110, rowH: 26, headH: 54, rowGaps: new Set([0]), font: 10.5,
    marks: [
      topM != null && { c: topM, color: C.hot, label: `▲ median top m${topM}`, at: 'mid' },
      botM != null && { c: botM, color: C.cold, label: `▼ median bottom m${botM}`, at: 'mid' },
      nowM != null && nowM < CYCLE_MONTHS && { c: nowM, color: C.text, label: `today m${nowM}`, at: 'mid' },
    ].filter(Boolean),
    cell: (r, b) => {
      const ind = ALL_INDICATORS[r], v = val(ind.id, b), D = P.byInd[ind.id];
      if (!fin(v)) return null;
      const isNow = (kNum === live || mode === 'diff') && b === nowM;
      return {
        fill: colOf(v), text: mode === 'diff' ? (v > 0 ? '+' : '') + Math.round(v) : String(Math.round(v)), ring: isNow ? C.text : null, dashed: isNow,
        tip: `<div class="th">${esc(ind.name)} · month ${b} after halving</div><div class="muted" style="margin-bottom:4px">days ${Math.round(b * MONTH_DAYS)}–${Math.round((b + 1) * MONTH_DAYS) - 1} of the cycle</div>` +
          P.cycles.map(c => tipRow(cyc(c.k) + (c.live ? ' (live)' : ''), fin(D.perCycle[c.k][b]) ? D.perCycle[c.k][b].toFixed(0) : '—', rgb(heatCol(D.perCycle[c.k][b])))).join('') +
          tipRow('Completed-cycle average', fin(D.avg[b].v) ? `${D.avg[b].v.toFixed(0)} (${D.avg[b].n} cycles)` : '—') +
          tipRow('Range across those cycles', fin(D.avg[b].spread) ? D.avg[b].spread.toFixed(0) + ' pts' : '—'),
      };
    },
  });
  main.querySelector('#leg-dna').innerHTML = mode === 'diff'
    ? legendBar(gradient(t => div(t * 2 - 1, COLD, HOT)), 'live cycle cooler (−40)', 'live-cycle percentile minus the completed-cycle average for the same month', 'hotter (+40)')
    : legendBar(gradient(t => heatCol(t * 100)), '0 · cheapest of 4 years', 'average 4-year percentile in that month of the cycle · vertical lines = median top / bottom month, today', '100 · hottest');
  const txt = main.querySelector('#txt-dna');
  if (!txt.innerHTML) txt.innerHTML = explain(
    'Each completed halving cycle is cut into 48 "cycle months" of 30.4 days, starting on the halving day. For every indicator and month the average 4-year percentile is taken in each cycle, then averaged across completed cycles. The result is the <b>typical rhythm</b> of every indicator through a cycle — when it usually runs hot, when it usually bottoms. Switch to a single cycle to compare, or to <b>Live − average</b> to see where this cycle is running ahead of or behind the usual script.',
    'Red = hot (near the top of its own 4-year range), blue = cheap, grey = middle. A <b>red band moving left-to-right</b> through the rows means indicators heat up in sequence; vertical alignment means they agree. The vertical lines mark the median month of past cycle tops and bottoms and today. The tooltip shows each cycle separately so you can see whether an average hides disagreement (large "range across cycles").',
    'ins-dna');
  // findings
  const comp = P.byInd.heat.avg.map(x => x.v);
  const argmax = a => a.reduce((m, v, j) => (fin(v) && (m < 0 || v > a[m]) ? j : m), -1), argmin = a => a.reduce((m, v, j) => (fin(v) && (m < 0 || v < a[m]) ? j : m), -1);
  const peaks = ALL_INDICATORS.slice(1).map(x => argmax(P.byInd[x.id].avg.map(y => y.v))).filter(j => j >= 0).sort((a, b) => a - b);
  const troughs = ALL_INDICATORS.slice(1).map(x => argmin(P.byInd[x.id].avg.map(y => y.v))).filter(j => j >= 0).sort((a, b) => a - b);
  const q = (a, p) => a[Math.floor((a.length - 1) * p)];
  const ins = [
    `On average Cycle Heat is hottest in <b>month ${argmax(comp)}</b> (${comp[argmax(comp)].toFixed(0)}) and coldest in <b>month ${argmin(comp)}</b> (${comp[argmin(comp)].toFixed(0)}) after the halving. Past price tops came in month ${done.map(r => r.topMonth).join(', ')} and bottoms in month ${done.map(r => r.bottomMonth).join(', ')} (${done.map(r => cyc(r.k)).join(', ')}).`,
    `Half of the indicators reach their hottest average month between <b>m${q(peaks, 0.25)} and m${q(peaks, 0.75)}</b>, and their coldest between <b>m${q(troughs, 0.25)} and m${q(troughs, 0.75)}</b> — the cycle's heat travels through the indicators over about ${q(peaks, 0.75) - q(peaks, 0.25) + 1} months, not all at once.`,
  ];
  if (live && nowM != null && nowM < CYCLE_MONTHS) {
    // use the last complete-enough month of the live cycle
    let m = nowM; while (m > 0 && !fin(P.byInd.heat.perCycle[live][m])) m--;
    const d = ALL_INDICATORS.map(x => ({ x, v: P.byInd[x.id].perCycle[live]?.[m], a: P.byInd[x.id].avg[m].v })).filter(o => fin(o.v) && fin(o.a)).map(o => ({ ...o, d: o.v - o.a }));
    const ch = d.find(o => o.x.id === 'heat');
    const hotter = d.filter(o => o.x.id !== 'heat' && o.d >= 1).sort((a, b) => b.d - a.d).slice(0, 3), colder = d.filter(o => o.x.id !== 'heat' && o.d <= -1).sort((a, b) => a.d - b.d).slice(0, 3);
    if (ch) ins.push(`${cyc(live)} is in <b>month ${nowM}</b>. In month ${m} its Cycle Heat averaged <b>${ch.v.toFixed(0)}</b> vs <b>${ch.a.toFixed(0)}</b> for completed cycles at the same point (${ch.d >= 0 ? '+' : ''}${ch.d.toFixed(0)}) — ${Math.abs(ch.d) < 8 ? 'right on the usual script' : ch.d > 0 ? 'running hotter than the usual script' : 'running colder than the usual script'}.`);
    if (hotter.length || colder.length) ins.push(`Hotter than the usual script for this month: ${hotter.map(o => `${esc(o.x.short)} +${o.d.toFixed(0)}`).join(', ') || 'none'}. Colder: ${colder.map(o => `${esc(o.x.short)} ${o.d.toFixed(0)}`).join(', ') || 'none'}.`);
    const nxt = comp.slice(nowM + 1, Math.min(CYCLE_MONTHS, nowM + 7)).filter(fin);
    if (nxt.length) ins.push(`In past cycles Cycle Heat averaged ${Math.round(Math.min(...nxt))}–${Math.round(Math.max(...nxt))} over the next six cycle months (m${nowM + 1}–m${Math.min(CYCLE_MONTHS - 1, nowM + 6)}).`);
  }
  main.querySelector('#ins-dna').innerHTML = ins.map(li).join('');
}

// ═════════════════════ 3. monthly calendar ═════════════════════
function drawCalendar(main, M) {
  const K = memo(M, 'cal', () => monthlyCalendar(M)), C = themeColors();
  const Ys = K.years, nY = Ys.length;
  const rows = [...Ys.map(Y => ({ label: String(Y.y), sub: PHASES[Y.phase].short, bold: Y.phase === 0 })),
    { label: 'Median', bold: true }, { label: 'Mean' }, { label: 'Share up' },
    ...PHASES.map(p => ({ label: `${p.short} median`, sub: '' }))];
  const cols = [...MONTHS.map(m => ({ label: m })), { label: 'Year', w: 96 }];
  heatGrid(main.querySelector('#hm-cal'), {
    rows, cols, labelW: 118, rowH: 27, headH: 24, rowGaps: new Set([nY - 1, nY + 2]), colGaps: new Set([11]), font: 11.5,
    cell: (r, c) => {
      if (r < nY) {
        const Y = Ys[r];
        if (c === 12) return fin(Y.annual) ? { fill: retCol(Y.annual, 1.2), text: ret(Y.annual), bold: true, ring: Y.ytd ? C.text : null, dashed: true,
          tip: `<div class="th">${Y.y}${Y.ytd ? ' (year to date)' : ''} · ${PHASES[Y.phase].label}</div>` + tipRow('Return', ret(Y.annual)) + (Y.partialBase ? '<div class="muted">From the first close in the data.</div>' : '') } : null;
        const v = Y.months[c]; if (!v) return null;
        return { fill: retCol(v.r, 0.25), text: cellRet(v.r), ring: v.partial ? C.text : null, dashed: true,
          tip: `<div class="th">${MONTHS[c]} ${Y.y}${v.partial ? ' (month to date)' : ''}</div>` + tipRow('Return', sg(v.r, 1)) +
            tipRow('From', `${M.G.dates[v.from.i]} · ${usd(v.from.p)}`) + tipRow('To', `${M.G.dates[v.to.i]} · ${usd(v.to.p)}`) + tipRow('Year type', PHASES[Y.phase].label) +
            tipRow(`${MONTHS[c]} median, all years`, sg(K.byMonth[c].median, 1)) + tipRow(`${MONTHS[c]} median, ${PHASES[Y.phase].short} years`, sg(K.byPhase[Y.phase].months[c].median, 1)) };
      }
      const j = r - nY;
      if (j < 3) {
        if (c === 12) { const S = K.allAnnual; const v = j === 0 ? S.median : j === 1 ? S.mean : S.up; return fin(v) ? { fill: j === 2 ? div((v - 0.5) * 2.4, NEG, POS) : retCol(v, 1.2), text: j === 2 ? Math.round(v * 100) + '%' : ret(v), bold: true, tip: `<div class="th">Full years</div>` + statTips(S, 'year') } : null; }
        const S = K.byMonth[c], v = j === 0 ? S.median : j === 1 ? S.mean : S.up;
        return { fill: j === 2 ? div((v - 0.5) * 2.4, NEG, POS) : retCol(v, 0.25), text: j === 2 ? Math.round(v * 100) + '%' : cellRet(v), bold: true,
          tip: `<div class="th">${MONTHS[c]} · all completed years</div>` + tipRow('Years', S.n) + tipRow('Median', sg(S.median, 1)) + tipRow('Mean', sg(S.mean, 1)) + tipRow('Share up', Math.round(S.up * 100) + '%') + tipRow('Worst / best', `${sg(S.min)} / ${sg(S.max)}`) };
      }
      const ph = K.byPhase[j - 3];
      const S = c === 12 ? ph.annual : ph.months[c];
      if (!S.n) return null;
      return { fill: retCol(S.median, c === 12 ? 1.2 : 0.25), text: c === 12 ? ret(S.median) : cellRet(S.median),
        tip: `<div class="th">${ph.label} · ${c === 12 ? 'full year' : MONTHS[c]}</div>` + tipRow('Years', ph.years.join(', ')) + tipRow('Median', sg(S.median, 1)) + tipRow('Share up', Math.round(S.up * 100) + '%') + tipRow('Worst / best', `${ret(S.min)} / ${ret(S.max)}`) };
    },
  });
  main.querySelector('#leg-cal').innerHTML = legendBar(gradient(t => retCol((t * 2 - 1) * 0.5, 0.25)), '−50%', 'monthly return · the Year column uses a wider scale · numbers in % (× when the price more than doubled) · ring = still open · H = halving year, H+1, H+2, H−1 = year before the next halving', '+50%');
  const txt = main.querySelector('#txt-cal');
  if (!txt.innerHTML) txt.innerHTML = explain(
    'Every calendar month since 2011, measured close-to-close on the last daily close of each month. The rows below the years summarise each month across all completed years, then split by where the year sits in the four-year halving rhythm: the <b>halving year</b> (H), the <b>year after</b> (H+1, historically the blow-off year), the <b>second year after</b> (H+2, historically the bear) and the <b>year before the next halving</b> (H−1).',
    'Green = up, red = down; the stronger the colour the bigger the move. Read <b>down a column</b> for seasonality and <b>across the H… rows</b> for the cycle effect. The cycle effect is far larger than any month effect — compare the Year column of the four H rows. With only 3–4 years per row type, one extreme year can carry a median: check the tooltip for the spread.',
    'ins-cal');
  const bm = K.byMonth.map((S, m) => ({ m, ...S })).filter(x => x.n);
  const best = [...bm].sort((a, b) => b.median - a.median), most = [...bm].sort((a, b) => b.up - a.up);
  const curY = Ys.at(-1), curM = +K.curKey.slice(5) - 1, cur = curY.months[curM];
  const lastFull = [...Ys].reverse().flatMap(Y => Y.months.map((v, m) => ({ v, m, y: Y.y }))).find(o => o.v && !o.v.partial);
  main.querySelector('#ins-cal').innerHTML = [
    `Year type dominates: median full-year return was ${K.byPhase.map(p => `<b>${p.short} ${ret(p.annual.median)}</b>`).join(' · ')} (n = ${K.byPhase.map(p => p.annual.n).join('/')} years).`,
    `Strongest months by median: ${best.slice(0, 3).map(x => `<b>${MONTHS[x.m]}</b> ${sg(x.median, 1)}`).join(', ')}. Weakest: ${best.slice(-3).reverse().map(x => `<b>${MONTHS[x.m]}</b> ${sg(x.median, 1)}`).join(', ')}.`,
    `Most reliable: ${most.slice(0, 2).map(x => `${MONTHS[x.m]} up in ${Math.round(x.up * 100)}% of ${x.n} years`).join(', ')}; least: ${most.slice(-2).reverse().map(x => `${MONTHS[x.m]} ${Math.round(x.up * 100)}%`).join(', ')}. Any single month is close to a coin flip with fat tails — the median month across all ${K.all.n} months was ${sg(K.all.median, 1)}, up ${Math.round(K.all.up * 100)}% of the time.`,
    cur ? `${MONTHS[curM]} ${curY.y} ${cur.partial ? 'so far' : ''}: <b>${sg(cur.r, 1)}</b> vs a median ${sg(K.byPhase[curY.phase].months[curM].median, 1)} for ${MONTHS[curM]} in past ${PHASES[curY.phase].short} years. ${curY.y} (${PHASES[curY.phase].label}) is <b>${ret(curY.annual)}</b> year to date.` : '',
    lastFull ? `Last completed month: ${MONTHS[lastFull.m]} ${lastFull.y}, ${sg(lastFull.v.r, 1)}.` : '',
  ].filter(Boolean).map(li).join('');
}

// ═════════════════════ 4. cycle months ═════════════════════
function drawCycleMonths(main, M) {
  const Y = memo(M, 'cm', () => cycleMonths(M)), C = themeColors(), m = state.cm, Rz = RES[state.cmr], fine = state.cmr !== 'month';
  const G = fine ? memo(M, 'cm' + state.cmr, () => cycleMonths(M, Rz.unit)) : Y;
  const medS = memo(M, 'cmmed' + m + state.cmr, () => G.median(m));
  const retS = 0.3 * Math.sqrt(Rz.unit / MONTH_DAYS);   // daily moves are ~5× smaller than monthly ones
  const colOf = v => (m === 'ret' ? retCol(v, retS) : m === 'mult' ? div(Math.tanh(Math.log10(v) / 1.1), NEG, POS) : v > -0.03 ? mix(MIDC(), POS, 0.75) : mix(MIDC(), NEG, Math.min(1, (-v / 0.85) ** 1.6)));
  const txtOf = v => (fine ? '' : m === 'ret' ? cellRet(v) : m === 'mult' ? (v >= 10 ? v.toFixed(0) : v.toFixed(1)) + '×' : v > -0.005 ? 'ATH' : String(Math.round(-v * 100)));
  const rows = [...G.rows.map(r => ({ label: cyc(r.k) + (r.live ? ' (live)' : ''), sub: r.cycle.startDate.slice(0, 4), bold: r.live })), { label: 'Median', bold: true, sub: 'done' }];
  const nR = G.rows.length, word = Rz.word, Word = word[0].toUpperCase() + word.slice(1);
  const monthOf = b => Math.floor((b * Rz.unit) / MONTH_DAYS + 1e-9);
  const head = b => (b === 0 ? 'halving' : monthOf(b) !== monthOf(b - 1) && monthOf(b) % 6 === 0 ? `m${monthOf(b)}` : '');
  const nowC = G.nowB != null && G.liveRow && !G.liveRow.cells[G.nowB] ? G.nowB - 1 : G.nowB;
  const ofMonth = b => (fine ? ` (cycle month ${monthOf(b)})` : '');
  heatGrid(main.querySelector('#hm-cm'), {
    rows, cols: Array.from({ length: G.nB }, (_, b) => ({ label: String(b) })), head, headAlign: 'left',
    labelW: 110, rowH: fine ? 40 : 34, tickW: 3, headH: 26, rowGaps: new Set([nR - 1]), font: 10.5,
    marks: nowC != null && nowC < G.nB ? [{ c: nowC, color: C.text, at: 'end', rows: nR - 1 }] : [],
    cell: (r, b) => {
      if (r === nR) {
        const S = medS[b]; if (!S.n) return null;
        return { fill: colOf(S.median), text: txtOf(S.median), bold: true,
          tip: `<div class="th">${Word} ${b}${ofMonth(b)} · completed cycles</div>` + G.rows.filter(x => !x.live).map(x => tipRow(cyc(x.k), x.cells[b] ? fmtCm(x.cells[b][m], m) : '—')).join('') + tipRow('Median', fmtCm(S.median, m)) };
      }
      const R = G.rows[r], k = R.cells[b]; if (!k) return null;
      const v = k[m], mark = k.top ? C.hot : k.bottom ? C.cold : null;
      return {
        fill: colOf(v), text: txtOf(v), ring: fine ? null : mark || (k.partial ? C.text : null), tick: fine ? mark : null, dashed: k.partial && !mark, faded: k.stub,
        tip: `<div class="th">${cyc(R.k)} · ${word} ${b}${ofMonth(b)}${k.partial ? ' (in progress)' : k.stub ? ' (final, short)' : ''}</div>` +
          (k.stub ? `<div class="muted">Only ${k.days} day${k.days === 1 ? '' : 's'}: the cycle ended at the next halving before this ${word} was complete. Left out of the median.</div>` : '') +
          (state.cmr === 'day' ? tipRow('Date', M.G.dates[k.e]) + tipRow('Close', usd(M.G.price[k.e])) + tipRow('Return that day', sg(k.ret, 1))
            : tipRow('Dates', `${M.G.dates[k.s]} → ${M.G.dates[k.e]}`) + tipRow(`Close at ${word} end`, usd(M.G.price[k.e])) + tipRow(`Range in ${word}`, `${usd(k.loIn)} – ${usd(k.hiIn)}`) + tipRow(`Peak in ${word} × halving`, (k.hiIn / R.cycle.halvingPrice).toFixed(2) + '×') + tipRow(`Return in ${word}`, sg(k.ret, 1))) +
          tipRow('From cycle high so far', sg(k.dd, 0)) + tipRow('× halving-day price', k.mult.toFixed(2) + '×') +
          (k.top ? tipRow('Cycle top', `${R.cycle.top.date} · ${usd(R.cycle.top.price)}${R.cycle.top.final ? '' : ' (provisional)'}`, C.hot) : '') +
          (k.bottom ? tipRow('Cycle bottom', `${R.cycle.bottom.date} · ${usd(R.cycle.bottom.price)}${R.cycle.bottom.final ? '' : ' (provisional)'}`, C.cold) : '') +
          tipRow(`Median of done cycles, ${Rz.ab}${b}`, fmtCm(medS[b].median, m)),
      };
    },
  });
  main.querySelector('#leg-cm').innerHTML = m === 'dd'
    ? legendBar(`linear-gradient(90deg, ${rgb(mix(MIDC(), POS, 0.75))} 0 8%, ${Array.from({ length: 9 }, (_, j) => `${rgb(mix(MIDC(), NEG, j / 8))} ${8 + j * 11.5}%`).join(', ')})`, 'at the cycle high (ATH)', `${word === 'day' ? 'daily' : word + '-end'} close vs the highest close since the halving${fine ? '' : ' · numbers = % below that high'}`, '−85% or deeper')
    : m === 'ret' ? legendBar(gradient(t => retCol((t * 2 - 1) * 2 * retS, retS)), `−${Math.round(200 * retS)}%`, `return within that cycle ${word}`, `+${Math.round(200 * retS)}%`)
      : legendBar(gradient(t => div(Math.tanh((t * 2 - 1) * 1.5 / 1.1), NEG, POS)), '0.03×', `${word === 'day' ? 'daily' : word + '-end'} close ÷ close on the halving day (log scale)`, '30×');
  const txt = main.querySelector('#txt-cm');
  if (!txt.innerHTML) txt.innerHTML = explain(
    'The price path of every halving cycle on one clock: column 0 starts on the halving day, each column is one 30.4-day cycle month. Three lenses: <b>drawdown</b> (how far below that cycle\'s highest close so far — the pain map), <b>monthly return</b>, and <b>× halving-day price</b> (how much the cycle had multiplied). The bottom row is the median of completed cycles.',
    'Read a column top-to-bottom to compare cycles at the same age; the live cycle is the bold row and the white line marks today. Every number is the <b>month-end close</b>, not the month\'s best or worst day. Red rings mark the month that contains the cycle top, blue rings the bottom; the top or bottom can fall mid-month, so the ringed cell can read lower (or higher) than its neighbour — the tooltip shows the full range within the month. The dashed ring is the live month still in progress. A faded last cell on a completed cycle is a short final month, cut off by the next halving. In drawdown mode, green "ATH" cells are months that closed at a new cycle high — the bull run — and the deepening red that follows is the bear market. Switch to <b>Week</b> or <b>Day</b> for one column per week or per day: no numbers fit, so hover for values, and the cycle top / bottom becomes a thin red / blue tick on the exact week or day. In Day mode each cell is that day\'s own close, so the top tick sits on the real top.',
    'ins-cm');
  const done = Y.rows.filter(r => !r.live), L = Y.liveRow, nm = Y.nowMonth;
  const ins = [
    `Tops came in cycle months <b>${done.map(r => `${cyc(r.k)} m${r.topMonth}`).join(', ')}</b>; bottoms in <b>${done.map(r => `${cyc(r.k)} m${r.bottomMonth}`).join(', ')}</b>. From top to bottom took ${done.map(r => r.bottomMonth - r.topMonth).join(', ')} months.`,
    `Deepest month-end drawdowns per cycle: ${Y.rows.map(r => { const v = Math.min(...r.cells.filter(Boolean).map(k => k.dd)); return `${cyc(r.k)} ${sg(v)}`; }).join(', ')} — each cycle's worst month has been ${trend(done.map(r => Math.min(...r.cells.filter(Boolean).map(k => k.dd))))}.`,
    `Peak multiple of the halving-day price: ${Y.rows.map(r => `${cyc(r.k)} ${Math.max(...r.cells.filter(Boolean).map(k => k.mult)).toFixed(1)}×`).join(', ')} — diminishing returns, cycle after cycle.`,
  ];
  if (L && nm != null && L.cells[nm]) {
    const k = L.cells[nm], same = done.map(r => r.cells[nm]).filter(Boolean);
    ins.push(`${cyc(L.k)} is in month <b>${nm}</b>: ${sg(k.dd)} from its high, ${k.mult.toFixed(2)}× the halving-day price. At the same month past cycles were ${same.map((x, j) => `${cyc(done[j].k)} ${sg(x.dd)} / ${x.mult.toFixed(1)}×`).join(', ')}.`);
    const after = done.filter(r => r.bottomMonth > nm);
    ins.push(after.length ? `${after.length} of ${done.length} completed cycles had not yet bottomed by month ${nm}.` : `Every completed cycle had already bottomed by month ${nm} (latest m${Math.max(...done.map(r => r.bottomMonth))}) — ${cyc(L.k)} is past the usual bottom window, or making its low now.`);
  }
  main.querySelector('#ins-cm').innerHTML = ins.map(li).join('');
}
const fmtCm = (v, m) => (m === 'mult' ? v.toFixed(2) + '×' : sg(v, m === 'dd' ? 0 : 1));
const trend = a => (a.every((v, j) => !j || v > a[j - 1]) ? 'shallower than the last' : a.every((v, j) => !j || v < a[j - 1]) ? 'deeper than the last' : 'mixed, with no clean trend');

// ═════════════════════ 5. correlation ═════════════════════
function drawCorrelation(main, M) {
  const K = memo(M, 'cor' + state.cr, () => correlation(M, state.cr)), C = themeColors();
  const ord = K.order, n = ord.length, host = main.querySelector('#hm-cor');
  const cell = Math.max(18, Math.min(32, Math.floor(((host.clientWidth || 560) - 96) / n)));
  heatGrid(host, {
    rows: ord.map(j => ({ label: K.inds[j].short })), cols: ord.map(j => ({ label: K.inds[j].short })), rotate: true,
    labelW: 92, rowH: cell, cellW: cell, headH: 76, font: 9.5,
    cell: (r, c) => {
      const a = ord[r], b = ord[c], v = K.R[a][b];
      if (!fin(v)) return { fill: null, tip: `<div class="th">${esc(K.inds[a].short)} × ${esc(K.inds[b].short)}</div><div class="muted">Under a year of overlapping history.</div>` };
      return { fill: div(v, COLD, HOT), text: a === b ? '' : (v < 0 ? '−' : '') + Math.abs(v).toFixed(2).replace(/^0/, ''),
        tip: `<div class="th">${esc(K.inds[a].name)} × ${esc(K.inds[b].name)}</div>` + tipRow('Correlation', v.toFixed(3)) + tipRow('Weeks of overlap', K.N[a][b]) + tipRow('Measure', state.cr === 'level' ? '4-year percentile levels' : '4-week change in percentile') };
    },
  });
  main.querySelector('#leg-cor').innerHTML = legendBar(gradient(t => div(t * 2 - 1, COLD, HOT)), '−1 · opposite', '', '+1 · the same signal');
  const txt = main.querySelector('#txt-cor');
  if (!txt.innerHTML) txt.innerHTML = explain(
    'The correlation between every pair of indicators\' 4-year percentiles, sampled weekly over their overlapping history. <b>Levels</b> asks "are they hot and cold at the same time?"; <b>4-week changes</b> asks "do they move together week to week?", which strips out the shared cycle trend.',
    'Red blocks along the diagonal are families that carry the same information; the order is a clustering, so related indicators sit together. A dashboard of 17 red-correlated indicators is not 17 votes. The "effective number of signals" is the participation ratio of the correlation matrix\'s eigenvalues: 1 if all move as one, 17 if all are unrelated.',
    'ins-cor');
  const pairs = [];
  for (let a = 0; a < K.inds.length; a++) for (let b = a + 1; b < K.inds.length; b++) if (fin(K.R[a][b])) pairs.push({ a: K.inds[a], b: K.inds[b], r: K.R[a][b], n: K.N[a][b] });
  pairs.sort((x, y) => y.r - x.r);
  const indep = K.inds.map((x, a) => ({ x, m: K.inds.reduce((s, _, b) => s + (a !== b && fin(K.R[a][b]) ? Math.abs(K.R[a][b]) : 0), 0) / (K.inds.length - 1), n: K.N[a][a] })).filter(o => o.n > 300).sort((p, q) => p.m - q.m);
  const neg = pairs.filter(p => p.r < -0.2);
  main.querySelector('#ins-cor').innerHTML = [
    `The ${K.keep.length} indicators behave like <b>${K.effN.toFixed(1)} independent signals</b> (${state.cr === 'level' ? 'levels' : '4-week changes'}); the first common factor alone explains <b>${Math.round(K.pc1 * 100)}%</b> of their variation.`,
    `Near-duplicates: ${pairs.slice(0, 4).map(p => `${esc(p.a.short)} ≈ ${esc(p.b.short)} (${p.r.toFixed(2)})`).join(', ')}. NUPL is 1 − 1/MVRV by construction, so its rank is identical to MVRV's.`,
    `Most independent (lowest average |correlation|): ${indep.slice(0, 3).map(o => `<b>${esc(o.x.short)}</b> (${o.m.toFixed(2)})`).join(', ')}. These add the most new information when they agree with the rest.`,
    neg.length ? `Opposite-moving pairs: ${neg.slice(-3).map(p => `${esc(p.a.short)} vs ${esc(p.b.short)} (${p.r.toFixed(2)})`).join(', ')}.` : 'No pair moves clearly opposite.',
  ].map(li).join('');
}

// ═════════════════════ 5b. cointegration ═════════════════════
const pTxt = p => (!fin(p) ? '—' : p < 0.001 ? '<.001' : p < 0.01 ? '<.01' : p.toFixed(2).replace(/^0/, ''));
const pCol = p => (!fin(p) ? null : mix(MIDC(), POS, Math.min(1, Math.max(0, -Math.log10(Math.max(p, 1e-4)) - 1) / 2)));
const hlTxt = hl => (hl === Infinity ? 'never' : !fin(hl) ? '—' : hl * 7 >= 365 ? (hl * 7 / 365).toFixed(1) + ' years' : Math.round(hl * 7) + ' days');
function drawCoint(main, M) {
  const K = memo(M, 'coi', () => cointMatrix(M)), S = K.series, n = S.length, host = main.querySelector('#hm-coi');
  const cell = Math.max(44, Math.min(84, Math.floor(((host.clientWidth || 900) - 150) / n)));
  heatGrid(host, {
    rows: S.map((s, a) => ({ label: s.name, bold: a === 0 })), cols: S.map(s => ({ label: s.short })),
    labelW: 150, rowH: 30, cellW: cell, headH: 30, font: 11,
    cell: (a, b) => {
      if (a === b) return { fill: null, text: '' };
      const c = K.cells[a][b];
      if (!c) return { fill: null, tip: `<div class="th">${esc(S[a].name)} ~ ${esc(S[b].name)}</div><div class="muted">Under 2 years of overlapping history.</div>` };
      return { fill: pCol(c.p), text: pTxt(c.p), bold: c.p < 0.05,
        tip: `<div class="th">ln ${esc(S[a].name)} ~ ln ${esc(S[b].name)}</div>` + tipRow('β (slope)', c.beta.toFixed(3)) + tipRow('R²', c.r2.toFixed(3)) +
          tipRow('Engle-Granger stat', c.stat.toFixed(2)) + tipRow('5% critical value', c.crit5.toFixed(2)) + tipRow('p-value', pTxt(c.p)) +
          tipRow('Half-life of the gap', hlTxt(c.halfLife)) + tipRow('Gap today', (c.zNow >= 0 ? '+' : '−') + Math.abs(c.zNow).toFixed(2) + 'σ') + tipRow('Weeks', c.n + ' since ' + c.from) };
    },
  });
  main.querySelector('#leg-coi').innerHTML = legendBar(gradient(t => pCol(10 ** (-1 - 2 * t))), 'p ≥ 0.10 · no tie', '', 'p ≤ 0.001 · tied', '<span class="muted">bold = significant at 5%</span>');
  const txt = main.querySelector('#txt-coi');
  if (!txt.innerHTML) txt.innerHTML = explain(
    'Two series are <b>cointegrated</b> when each wanders without a fixed average, but a fixed combination of them does not: they can drift apart for a while, and the gap closes again. Each cell regresses the row series on the column series (in logs) and runs an augmented Dickey-Fuller test on what is left over (the Engle-Granger test). The anchors are the price levels behind the ratio indicators: realized price behind MVRV, CVDD, the moving averages and so on.',
    'Read along the <b>Price</b> row: a green cell means price has stayed tied to that anchor, so the ratio indicator built on it has a stable centre to return to. A grey cell means the gap has drifted, and the indicator\'s "normal" range has shifted over time. The test is not symmetric, so the two cells of a pair can differ; trust a tie more when both are green. Hover for β (1 = the plain ratio) and the half-life of the gap.',
    'ins-coi');
  const P = S.map((s, b) => ({ s, c: K.cells[0][b] })).filter(o => o.c);
  const tied = P.filter(o => o.c.p < 0.05).sort((x, y) => x.c.p - y.c.p), loose = P.filter(o => o.c.p >= 0.05).sort((x, y) => y.c.p - x.c.p);
  const both = [];
  for (let a = 1; a < n; a++) for (let b = a + 1; b < n; b++) { const u = K.cells[a][b], v = K.cells[b][a]; if (u && v && u.p < 0.05 && v.p < 0.05) both.push(`${esc(S[a].short)} ~ ${esc(S[b].short)}`); }
  const stat = S.map((s, a) => ({ s, A: K.own[a] })).filter(o => o.A && o.A.p < 0.05);
  main.querySelector('#ins-coi').innerHTML = [
    tied.length ? `Price is cointegrated with <b>${tied.map(o => `${esc(o.s.name)}</b> (p ${pTxt(o.c.p)}, β ${o.c.beta.toFixed(2)}, gap half-life ${hlTxt(o.c.halfLife)})`).join(', <b>')}.` : 'Price is not cointegrated with any anchor at 5%.',
    loose.length ? `Not tied at 5%: ${loose.map(o => `${esc(o.s.name)} (p ${pTxt(o.c.p)})`).join(', ')}. Ratios on these anchors have no fixed centre, which is one reason their peaks shrink from cycle to cycle.` : null,
    both.length ? `Tied in both directions: ${both.slice(0, 6).join(', ')}${both.length > 6 ? ` and ${both.length - 6} more` : ''}.` : null,
    'Moving averages are built from price itself, so part of their tie is mechanical. Realized price, LTH realized price, CVDD and production cost come from separate data (on-chain or mining), so a tie there is the more meaningful result.',
    stat.length ? `Caution: ${stat.map(o => esc(o.s.name)).join(', ')} ${stat.length === 1 ? 'itself looks' : 'themselves look'} stationary on a plain ADF test (p < 0.05). For ln price that comes from growth slowing as it rose, not from mean reversion, but it weakens the Engle-Granger assumptions.` : null,
    `About ${Math.round(Math.max(...P.map(o => o.c.n)) / 208)} halving cycles of weekly data: few independent swings, so these p-values are rough.`,
  ].filter(Boolean).map(li).join('');
}

// ═════════════════════ 6. buy × sell ═════════════════════
function drawHolding(main, M) {
  const K = memo(M, 'hold', () => holdingMatrix(M)), host = main.querySelector('#hm-hold');
  const nE = K.entries.length, nX = K.exits.length;
  const cell = Math.max(22, Math.min(40, Math.floor(((host.clientWidth || 560) - 64) / nX)));
  heatGrid(host, {
    rows: K.entries.map(e => ({ label: String(e.y) })), cols: K.exits.map(x => ({ label: x.label })), head: c => (K.exits[c].now ? 'Now' : `’${String(K.exits[c].y).slice(2)}`),
    labelW: 56, rowH: Math.round(cell * 0.82), cellW: cell, headH: 24, font: 9.5,
    cell: (r, c) => {
      const k = K.cells[r][c]; if (!k) return null;
      const v = k.short ? k.simple : k.cagr;
      return { fill: retCol(v, 0.8), text: cellRet(v), faded: k.short,
        tip: `<div class="th">Buy ${k.from.date} → sell ${k.to.now ? 'today ' : ''}${k.to.date}</div>` + tipRow('Buy / sell', `${usd(k.from.p)} → ${usd(k.to.p)}`) +
          tipRow('Held', `${k.years.toFixed(1)} years`) + tipRow('Multiple', k.mult >= 10 ? k.mult.toFixed(0) + '×' : k.mult.toFixed(2) + '×') + tipRow(k.short ? 'Return (under 1 year, not annualised)' : 'Annualised (CAGR)', sg(v, 1)) };
    },
  });
  main.querySelector('#leg-hold').innerHTML = legendBar(gradient(t => retCol((t * 2 - 1) * 1.2, 0.8)), '−120%/yr', 'per year · faded = held under a year (plain return) · × = more than doubled per year', '+120%/yr');
  const txt = main.querySelector('#txt-hold');
  if (!txt.innerHTML) txt.innerHTML = explain(
    'Every entry year against every exit year: buy on the first close of the row\'s year, sell on the first close of the column\'s year (last column = today). Each cell is the compound annual growth rate.',
    'Follow a <b>row</b> to see one buyer\'s fate over time, a <b>diagonal</b> for fixed holding periods (the cells just right of the staircase are one-year holds). Red islands are buys near cycle tops sold in the following bear.',
    'ins-hold');
  const all = K.cells.flat().filter(Boolean);
  const byHold = [1, 2, 3, 4].map(y => { const s = all.filter(k => k.years >= y - 0.05 && k.years < y + 0.95 && !k.to.now); return { y, n: s.length, up: s.filter(k => k.mult > 1).length }; });
  const long = all.filter(k => k.years >= 3.95), worst = long.reduce((m, k) => (!m || k.cagr < m.cagr ? k : m), null);
  const toNow = K.cells.map(r => r.at(-1)).filter(k => k && !k.short);
  const pick = toNow.filter(k => HALVINGS.some(h => +h.date.slice(0, 4) + 1 === k.from.y));
  main.querySelector('#ins-hold').innerHTML = [
    `Share of profitable holds by length: ${byHold.map(b => `${b.y}y <b>${b.n ? Math.round(b.up / b.n * 100) : '—'}%</b> (${b.up}/${b.n})`).join(' · ')}.`,
    worst ? `Every hold of four years or more ${long.every(k => k.mult > 1) ? '<b>made money</b>' : 'did <b>not</b> always make money'}; the worst was ${worst.from.y} → ${worst.to.label} at <b>${sg(worst.cagr, 1)}/yr</b>.` : '',
    pick.length ? `Buying in each post-halving year and holding to today: ${pick.map(k => `${k.from.y} <b>${sg(k.cagr)}</b>/yr`).join(', ')} — ${trend(pick.map(k => -k.cagr)).replace('shallower than the last', 'lower each cycle').replace('deeper than the last', 'higher each cycle')}.`.replace(' — mixed, with no clean trend', '') : '',
    `Best entry year to today: ${[...toNow].sort((a, b) => b.cagr - a.cagr).slice(0, 1).map(k => `${k.from.y} (${sg(k.cagr)}/yr)`)}; worst: ${[...toNow].sort((a, b) => a.cagr - b.cagr).slice(0, 1).map(k => `${k.from.y} (${sg(k.cagr)}/yr)`)}.`,
  ].filter(Boolean).map(li).join('');
}

// ═════════════════════ 7. daily calendar ═════════════════════
function drawDaily(main, M) {
  const id = state.cal, ind = ALL_INDICATORS.find(x => x.id === id), K = memo(M, 'day' + id, () => dailyCalendar(M, id)), C = themeColors();
  const H = M.heat[id], hIdx = new Set(HALVINGS.map(h => M.G.index(h.date)));
  const tops = new Set(M.cycles.filter(c => c.k >= 1 && c.top?.i >= 0).map(c => c.top.i)), bots = new Set(M.cycles.filter(c => c.bottom).map(c => c.bottom.i));
  const ny = K.years.length;
  if (!ny) { main.querySelector('#hm-day').innerHTML = '<p class="muted">No history.</p>'; return; }
  const monthStart = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];
  const cols = [...Array.from({ length: 366 }, (_, d) => ({ label: '' })), { label: 'Avg', w: 46 }, { label: '≥ 80', w: 50 }, { label: '≤ 20', w: 50 }];
  heatGrid(main.querySelector('#hm-day'), {
    rows: K.years.map(Y => ({ label: String(Y.y), bold: HALVINGS.some(h => +h.date.slice(0, 4) === Y.y) })), cols,
    head: c => { const m = monthStart.indexOf(c); return c >= 366 ? cols[c].label : m >= 0 ? MONTHS[m] : ''; }, headAlign: 'left',
    labelW: 56, rowH: 24, headH: 22, colGaps: new Set([365]), font: 10.5,
    cell: (r, c) => {
      const Y = K.years[r];
      if (c >= 366) {
        const v = c === 366 ? Y.mean : (c === 367 ? Y.hot : Y.cold) / Math.max(1, Y.n);
        if (!Y.n) return null;
        return { fill: c === 366 ? heatCol(Y.mean) : c === 367 ? mix(MIDC(), HOT, v * 2) : mix(MIDC(), COLD, v * 2), text: c === 366 ? Math.round(v) + '' : Math.round(v * 100) + '%', bold: true,
          tip: `<div class="th">${Y.y} · ${esc(ind.name)}</div>` + tipRow('Days with data', Y.n) + tipRow('Average percentile', Y.mean.toFixed(0)) + tipRow('Days ≥ 80 (hot)', `${Y.hot} (${Math.round(Y.hot / Y.n * 100)}%)`) + tipRow('Days ≤ 20 (cheap)', `${Y.cold} (${Math.round(Y.cold / Y.n * 100)}%)`) };
      }
      const i = Y.days[c]; if (i < 0) return null;
      const v = H[i]; if (!fin(v)) return null;
      const tick = hIdx.has(i) ? '#ffffff' : tops.has(i) ? C.hot : bots.has(i) ? C.cold : null;
      return { fill: heatCol(v), tick: tick ? (isLight() && tick === '#ffffff' ? '#1b1b1d' : tick) : null,
        tip: `<div class="th">${M.G.dates[i]}</div>` + tipRow(ind.short === 'Heat' ? 'Cycle Heat' : '4-year percentile', v.toFixed(0), rgb(heatCol(v))) + (ind.id !== 'heat' ? tipRow('Value', fmtV(M.series[id][i])) : '') + tipRow('BTC', usd(M.G.price[i])) +
          (hIdx.has(i) ? tipRow('Halving', '') : '') + (tops.has(i) ? tipRow('Cycle top', '', C.hot) : '') + (bots.has(i) ? tipRow('Cycle bottom', '', C.cold) : '') };
    },
  });
  main.querySelector('#leg-day').innerHTML = legendBar(gradient(t => heatCol(t * 100)), '0 · cheapest of 4 years', 'one pixel column per day · Avg = yearly average, ≥ 80 / ≤ 20 = share of the year spent hot / cheap', '100 · hottest');
  const txt = main.querySelector('#txt-day');
  if (!txt.innerHTML) txt.innerHTML = explain(
    'The whole history of one indicator\'s 4-year percentile, one row per year and one thin column per day — the densest view on the dashboard (about 5,000 cells). Pick any indicator; the default is Cycle Heat, the composite.',
    'Stacked years line up by calendar date, so the four-year rhythm shows up as a diagonal pattern: a red year, then a blue year two years later. White ticks are halvings, red and blue ticks the cycle top and bottom. The three columns on the right score each year.',
    'ins-day');
  const full = K.years.filter(Y => Y.n > 300);
  const hottest = [...full].sort((a, b) => b.hot / b.n - a.hot / a.n).slice(0, 3), coldest = [...full].sort((a, b) => b.cold / b.n - a.cold / a.n).slice(0, 3);
  const cur = K.years.at(-1);
  main.querySelector('#ins-day').innerHTML = [
    `Most time spent hot (≥ 80): ${hottest.map(Y => `<b>${Y.y}</b> ${Math.round(Y.hot / Y.n * 100)}%`).join(', ')}. Most time cheap (≤ 20): ${coldest.map(Y => `<b>${Y.y}</b> ${Math.round(Y.cold / Y.n * 100)}%`).join(', ')}.`,
    fin(K.now) ? `Today: <b>${K.now.toFixed(0)}</b>. It has been on the ${K.side} side of 50 for <b>${K.run.toLocaleString()} days</b> in a row.` : '',
    cur?.n ? `${cur.y} so far averages ${cur.mean.toFixed(0)}, with ${Math.round(cur.hot / cur.n * 100)}% of days hot and ${Math.round(cur.cold / cur.n * 100)}% cheap.` : '',
  ].filter(Boolean).map(li).join('');
}
const fmtV = v => (!fin(v) ? '—' : Math.abs(v) >= 100 ? v.toFixed(0) : Math.abs(v) >= 10 ? v.toFixed(1) : v.toFixed(3));

// ═════════════════════ key findings ═════════════════════
function coiTile(M) {
  const K = memo(M, 'coi', () => cointMatrix(M)), row = K.series.map((s, b) => ({ s, c: K.cells[0][b] })).filter(o => o.c);
  if (!row.length) return null;
  const tied = row.filter(o => o.c.p < 0.05).sort((x, y) => x.c.p - y.c.p);
  return { k: 'Price stays tied to', v: `${tied.length} <small>of ${row.length} anchors</small>`, s: tied.length ? `cointegrated at 5%: ${tied.slice(0, 4).map(o => esc(o.s.short)).join(', ')}${tied.length > 4 ? '…' : ''}` : 'no anchor passes the Engle-Granger test at 5%', go: 'coi' };
}

function keyFindings(main, M) {
  const h = state.fh, F = memo(M, 'fwd' + h, () => forwardDeciles(M, h)), comp = F[0];
  const Kc = memo(M, 'cor' + state.cr, () => correlation(M, state.cr)), cal = memo(M, 'cal', () => monthlyCalendar(M)), Y = memo(M, 'cm', () => cycleMonths(M));
  const Hm = memo(M, 'hold', () => holdingMatrix(M));
  const hz = h >= 365 ? `${h / 365}y` : `${h}d`;
  const nowC = comp.nowBin != null ? comp.cells[comp.nowBin] : null;
  const best = F.slice(1).filter(r => fin(r.rho) && r.n > 1000).sort((a, b) => a.rho - b.rho)[0];
  const ph = cal.byPhase, curPh = cal.years.at(-1).phase;
  const long = Hm.cells.flat().filter(k => k && k.years >= 3.95);
  const done = Y.rows.filter(r => !r.live), L = Y.liveRow;
  const tiles = [
    nowC && nowC.n ? { k: `Cycle Heat now ${comp.now.toFixed(0)} → next ${hz}`, v: ret(nowC.median), s: `median after the ${nowC.episodes} past episode${nowC.episodes === 1 ? '' : 's'} in bucket ${binLabel(comp.nowBin)} · up ${Math.round(nowC.up * 100)}% of days`, go: 'fwd' } : null,
    best ? { k: `Best single sorter (${hz})`, v: esc(best.ind.short), s: `ρ ${best.rho.toFixed(2)} · cheapest 20% → ${ret(best.low.median)}, hottest 20% → ${ret(best.high.median)}`, go: 'fwd' } : null,
    coiTile(M),
    { k: 'Independent signals', v: `${Kc.effN.toFixed(1)} <small>of ${Kc.keep.length}</small>`, s: `one common factor explains ${Math.round(Kc.pc1 * 100)}% of the indicators' ${state.cr === 'level' ? 'levels' : 'changes'}`, go: 'cor' },
    { k: `This is a ${ph[curPh].short} year`, v: ret(ph[curPh].annual.median), s: `median full-year return of past ${ph[curPh].plural} (${ph[curPh].years.filter(y => y < cal.years.at(-1).y).join(', ')}) · ${cal.years.at(-1).y} so far ${ret(cal.years.at(-1).annual)}`, go: 'cal' },
    L ? { k: `${cyc(L.k)} month ${Y.nowMonth}`, v: sg(L.cells[Math.min(Y.nowMonth, L.cells.length - 1)]?.dd), s: `from the cycle high · past bottoms at m${done.map(r => r.bottomMonth).join(', m')} with ${done.map(r => sg(Math.min(...r.cells.filter(Boolean).map(k => k.dd)))).join(', ')}`, go: 'cm' } : null,
    { k: 'Holds of 4+ years', v: `${Math.round(long.filter(k => k.mult > 1).length / long.length * 100)}%`, s: `profitable (${long.filter(k => k.mult > 1).length} of ${long.length} buy-year × sell-year pairs)`, go: 'hold' },
  ].filter(Boolean);
  const el = main.querySelector('#hm-key');
  el.innerHTML = tiles.map(t => `<button class="hm-tile" data-jump="card-${t.go}"><div class="kicker">${t.k}</div><div class="mid">${t.v}</div><div class="note">${t.s}</div></button>`).join('');
  el.querySelectorAll('[data-jump]').forEach(b => b.onclick = () => main.ownerDocument.getElementById(b.dataset.jump)?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
}
