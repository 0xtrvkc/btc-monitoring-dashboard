import { ALL_INDICATORS, byId } from '../config.js';
import { heatLabel, classicZone, adaptiveZone, namedZone, progressTo, impliedPrice, VERDICTS } from '../engine.js';
import {
  fin, esc, fmtVal, usd, pct, int, cyc, cycleColor, chip, heatbar, heatColor, themeColors,
  timePanel, group, pts, cycleMarkers, hLine, tipRow, bindTips, signedDays, plainChart, showTip, hideTip,
} from '../ui.js';
import { clockModel, renderClock, clockLegend } from '../clock.js';
import { renderOverlay } from '../overlay.js';
import { renderRegression, renderZoneDays } from './extremes.js';
import { distribution, describeShape, SIGMA_NORMAL } from '../stats.js';
import { renderRelation } from './relation.js';

export function render(main, ctx, id) {
  const { M } = ctx;
  const ind = byId(id) || byId('nupl');
  const i = M.lastIdx, v = M.series[ind.id][i], h = M.heat[ind.id][i];
  const zone = ind.id === 'heat' ? (v <= ind.bottom ? 'bottom' : v >= ind.top ? 'top' : 'mid') : classicZone(ind, v);
  const nz = namedZone(ind, v);
  const B = M.backtest[ind.id].sides, fr = M.fresh?.[ind.id];
  const ids = ALL_INDICATORS.map(x => x.id), j = ids.indexOf(ind.id);
  const prev = ids[(j - 1 + ids.length) % ids.length], next = ids[(j + 1) % ids.length];
  const fitted = side => B[side].rows.at(-1)?.insample?.thrDisplay;
  const refs = M.latest?.indicators?.[ind.src]?.data?.refs;
  const D4 = distribution(M.series[ind.id], i, { log: ind.log });

  const lineBlock = side => {
    const thr = side === 'top' ? ind.top : ind.bottom;
    if (thr == null) return `<div class="note">No conventional ${side} line.</div>`;
    const pr = progressTo(M, ind, side), ip = impliedPrice(M, ind, thr);
    return `<div class="row"><span class="t2" style="width:70px">${side === 'top' ? 'Top' : 'Bottom'}</span><b class="num">${fmtVal(ind, thr)}</b>
      <span class="note" style="margin-left:auto">${ip ? 'at ' + usd(ip, true) + ` (${pct(ip / M.G.price[i] - 1)})` : ''}</span></div>
      <div class="prog" style="margin:5px 0 10px" title="progress from the 4-year opposite extreme"><i style="width:${pr ?? 0}%;background:var(--${side === 'top' ? 'hot' : 'cold'})"></i></div>`;
  };
  const verdictBlock = side => {
    const S = B[side], V = VERDICTS[S.verdict];
    return `<div class="row wrap" style="margin-bottom:6px;gap:6px"><span class="t2" style="width:64px">${side === 'top' ? 'Tops' : 'Bottoms'}</span><span class="chip ${V.tone}">${V.label}</span>${S.verdict !== 'na' && S.verdict !== 'insufficient' ? `<span class="chip ${S.stable ? 'mid' : 'warn'}" title="Same verdict with looser fitting windows?">${S.stable ? 'stable' : 'fragile'}</span>` : ''}</div>`;
  };

  main.innerHTML = `
  <div class="page-h"><div><div class="kicker">${esc(ind.group)}</div><h1>${esc(ind.name)}</h1><p>${esc(ind.desc)}</p></div>
    <div class="right"><button class="btn" data-go="#/ind/${prev}" title="Previous ( [ )">‹</button><button class="btn" data-go="#/ind/${next}" title="Next ( ] )">›</button>
    <button class="btn" data-go="#/overlay/${ind.id}">≋ Overlay</button><button class="btn" data-go="#/clock/${ind.id}">◷ Cycle clock</button><button class="btn" data-go="#/backtest/${ind.id}">✓ Backtest</button></div></div>

  <div class="grid g4">
    <div class="card"><div class="kicker">Now · ${M.G.dates[i]}</div><div class="big" style="margin:6px 0">${fmtVal(ind, v)}</div>${chip(zone, nz ? nz.label : null)}${fr?.stale ? ` <span class="chip warn" title="The source for this indicator has not updated; the value shown is carried forward up to 7 days, then left blank.">stale since ${fr.last || '—'}</span>` : ''}</div>
    <div class="card"><div class="kicker">4-year percentile</div><div class="big" style="margin:6px 0;color:${heatColor(h)}">${fin(h) ? h.toFixed(0) : '—'}</div>
      <div style="margin:8px 0 6px">${heatbar(h)}</div><div class="note">${heatLabel(h)} · adaptive zone: ${adaptiveZone(h) || '—'}</div>
      ${D4?.now ? `<div class="note" style="margin-top:4px" title="Standard deviations from the 4-year mean${D4.log ? ' (of ln value)' : ''}. See the Distribution card below.">z-score <b class="num">${sig(D4.now.z)}σ</b> from the 4-year mean</div>` : ''}</div>
    <div class="card"><div class="kicker" style="margin-bottom:8px">Conventional lines</div>${lineBlock('bottom')}${lineBlock('top')}</div>
    <div class="card"><div class="kicker" style="margin-bottom:8px">Backtest verdict</div>${verdictBlock('bottom')}${verdictBlock('top')}
      <div class="note">${esc(B.bottom.verdict !== 'na' ? B.bottom.why : B.top.why)}</div></div>
  </div>

  <div class="card mt"><div class="card-h"><h3>History</h3><span class="sub">price · ${esc(ind.short)} · 4-year percentile — hover to read all three</span>
    <div class="right"><div class="seg" id="rng">${['All', '8Y', '4Y', '1Y'].map((r, k) => `<button data-r="${r}" aria-pressed="${k === 0}">${r}</button>`).join('')}</div></div></div>
    <div class="chart" style="height:170px"><canvas id="c-p"></canvas></div>
    <div class="chart" style="height:300px;margin-top:4px"><canvas id="c-i"></canvas></div>
    <div class="chart" style="height:110px;margin-top:4px"><canvas id="c-h"></canvas></div>
    <div class="legend" style="margin-top:8px">
      ${ind.bottom != null ? `<span><i class="dash" style="color:var(--cold)"></i>conventional bottom ${fmtVal(ind, ind.bottom)}</span>` : ''}
      ${ind.top != null ? `<span><i class="dash" style="color:var(--hot)"></i>conventional top ${fmtVal(ind, ind.top)}</span>` : ''}
      ${fin(fitted('bottom')) && ind.only !== 'top' ? `<span><i style="background:var(--cold);opacity:.5"></i>fitted on all past bottoms ${fmtVal(ind, fitted('bottom'))}</span>` : ''}
      ${fin(fitted('top')) && ind.only !== 'bottom' ? `<span><i style="background:var(--hot);opacity:.5"></i>fitted on all past tops ${fmtVal(ind, fitted('top'))}</span>` : ''}
      ${refs ? `<span class="muted">CoinTH refs: ${esc(Object.entries(refs).map(([k, x]) => k + ' ' + x).join(', '))}</span>` : ''}
      <span><i style="background:var(--hot)"></i>price top</span><span><i style="background:var(--cold)"></i>price bottom</span>
    </div>
  </div>

  <div class="card mt"><div class="card-h"><h3>Distribution</h3><span class="sub">how often each ${esc(ind.short)} reading happened · bell curve fitted to the same days${ind.log ? ' · log scale' : ''}</span>
    <div class="right"><div class="seg" id="dwin"><button data-w="4Y" aria-pressed="true">4Y</button><button data-w="All" aria-pressed="false">All</button></div></div></div>
    <div id="dist"></div></div>

  <div class="card mt"><div class="card-h"><h3>Relationship with price</h3><span class="sub">weekly samples · correlation of weekly changes · unit-root test${ind.pe ? ` · cointegration of price with ${esc(ind.anchor || 'its anchor')}` : ''}</span></div>
    <div id="rel"></div></div>

  <div class="card mt"><div class="card-h"><h3>Cycle overlay vs price</h3><span class="sub">every cycle on one axis · ▲ peaks ▼ bottoms for ${esc(ind.short)} and price</span></div><div id="ov"></div></div>

  <div class="card mt"><div class="card-h"><h3>Cycle extremes & regression</h3><span class="sub">▲ peak and ▼ bottom per cycle, fitted across cycles and projected to the next — each fit checked against earlier cycles only</span></div><div id="rg"></div></div>

  <div class="grid g-wide mt">
    <div class="card"><div class="card-h"><h3>Zone days</h3><span class="sub">how long ${esc(ind.short)} spent in each zone, per cycle</span></div><div id="zd"></div></div>
    <div class="card"><div class="card-h"><h3>Cycle clock</h3><span class="sub">one turn per cycle, 12 o'clock = halving</span></div><div id="clock"></div><div style="margin-top:6px">${clockLegend(M)}</div></div>
  </div>

  <div class="card mt"><div class="card-h"><h3>Backtest by method</h3><span class="sub">score 0–3 per cycle, averaged · <a href="#/backtest/${ind.id}">full detail →</a></span></div>${methodTable(B)}</div>

  <div class="card mt"><div class="card-h"><h3>Each cycle</h3><span class="sub">value at the price extreme and when the indicator made its own extreme</span></div>${cycleTable(M, ind)}</div>
`;

  bindTips(main);
  const draw = r => { const n = i, span = { All: n, '8Y': 2922, '4Y': 1461, '1Y': 365 }[r]; drawHistory(M, ind, Math.max(firstValid(M.series[ind.id]), M.G.index('2012-01-01'), n - span), n, fitted); };
  main.querySelectorAll('#rng button').forEach(b => b.onclick = () => { main.querySelectorAll('#rng button').forEach(x => x.setAttribute('aria-pressed', x === b)); draw(b.dataset.r); });
  draw('All');
  const drawD = w => renderDistribution(main.querySelector('#dist'), M, ind, w);
  main.querySelectorAll('#dwin button').forEach(b => b.onclick = () => { main.querySelectorAll('#dwin button').forEach(x => x.setAttribute('aria-pressed', x === b)); drawD(b.dataset.w); });
  drawD('4Y');
  renderRelation(main.querySelector('#rel'), M, ind);
  renderOverlay(main.querySelector('#ov'), M, ind, { idPrefix: 'iov' });
  renderRegression(main.querySelector('#rg'), M, ind);
  renderZoneDays(main.querySelector('#zd'), M, ind, { stacked: true });
  const cm = clockModel(M, ind, 'value'), ck = renderClock(M, cm, { size: 400 });
  const el = main.querySelector('#clock'); el.innerHTML = ck.svg; ck.bind(el);
}

const sig = z => (z > 0 ? '+' : z < 0 ? '−' : '') + Math.abs(z).toFixed(2);
const ord = p => { const r = Math.round(p), t = r % 100; return r + (t >= 11 && t <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][r % 10] || 'th'); };
const pc1 = v => (v * 100).toFixed(v < 0.1 ? 1 : 0) + '%';

// Distribution card: histogram of readings with a fitted bell curve, σ lines and today.
function renderDistribution(el, M, ind, win) {
  const old = el.querySelector('canvas'); if (old) Chart.getChart(old)?.destroy();
  const D = distribution(M.series[ind.id], M.lastIdx, { log: ind.log, win: win === 'All' ? Infinity : undefined });
  if (!D) { el.innerHTML = `<div class="note">Not enough history (needs 2 years of readings).</div>`; return; }
  const C = themeColors(), N = D.now, val = k => fmtVal(ind, D.sigmaValue(k));
  const span = win === 'All' ? 'all history' : '4 years';
  const heatOf = p => (ind.dir > 0 ? p : 100 - p);
  const row = (k, v, note) => `<tr><td>${k}</td><td class="n"><b>${v}</b></td><td class="n muted">${note ?? ''}</td></tr>`;
  const gap = N ? N.actualPct - N.normalPct : 0;
  const read = [`Over ${span} ${esc(ind.short)} has been <b>${describeShape(D)}</b>.`];
  if (N) {
    read.push(`Today is <b>${sig(N.z)}σ</b> ${N.z >= 0 ? 'above' : 'below'} the ${D.log ? 'geometric ' : ''}mean. A bell curve would rank that at the <b>${ord(N.normalPct)}</b> percentile; its actual rank is the <b>${ord(N.actualPct)}</b>.`);
    if (Math.abs(gap) >= 5) read.push(`Here the bell curve makes today look ${(N.z >= 0) === (gap > 0) ? 'less' : 'more'} unusual than it really is.`);
  }
  if (ind.dir < 0) read.push(`High ${esc(ind.short)} means bottom zone, so the 4-year percentile tile above is flipped (100 − rank).`);

  el.innerHTML = `<div class="grid" style="grid-template-columns:minmax(0,1.7fr) minmax(400px,1fr)">
    <div><div class="chart" style="height:400px"><canvas id="c-dist"></canvas></div>
      <div class="legend" style="margin-top:8px"><span><i style="background:linear-gradient(90deg,var(--cold),var(--mid),var(--hot));height:8px"></i>share of days (coloured by rank, cheap → hot)</span>
        <span><i style="background:var(--text-2)"></i>bell curve with the same mean and σ</span><span><i class="dash" style="color:var(--muted)"></i>mean, ±1σ, ±2σ, ±3σ</span>${N ? `<span><i style="background:var(--accent)"></i>today</span>` : ''}</div></div>
    <div><div class="tbl-wrap compact"><table><thead><tr><th></th><th class="n">Actual</th><th class="n">Bell curve</th></tr></thead><tbody>
      ${row('Days', int(D.n), `<span style="font-size:11px">${M.G.dates[D.from].slice(0, 4)}–${M.G.dates[D.end].slice(0, 4)}</span>`)}
      ${row(D.log ? 'Mean (geometric)' : 'Mean', fmtVal(ind, D.meanValue))}
      ${row('±1σ range', `${val(-1)} – ${val(1)}`)}
      ${row('±2σ range', `${val(-2)} – ${val(2)}`)}
      ${N ? row('Today', `${fmtVal(ind, N.value)} · ${sig(N.z)}σ`) : ''}
      ${N ? row('Percentile today', ord(N.actualPct), ord(N.normalPct)) : ''}
      ${[1, 2, 3].map(k => row(`Days within ±${k}σ`, pc1(D.within[k]), pc1(SIGMA_NORMAL[k]))).join('')}
      ${row('Days above +2σ', pc1(D.tails.above2), '2.3%')}
      ${row('Days below −2σ', pc1(D.tails.below2), '2.3%')}
      ${row('Skew', D.skew.toFixed(2), '0')}
      ${row('Excess kurtosis', D.exKurt.toFixed(2), '0')}
    </tbody></table></div>
    <div class="note" style="margin-top:8px;line-height:1.5">${read.join(' ')}</div>
    <div class="note" style="margin-top:6px;line-height:1.5"><b>Why the zones don't use σ:</b> σ only means "68% of days within ±1σ" if the data is bell-shaped. The zones on this site use the actual percentile rank, which works for any shape. Skew ≠ 0 or kurtosis ≠ 0 is the gap between the two.${D.log ? ` Fitted on ln(${esc(ind.short)}), because ratios like this multiply rather than add.` : ''}</div></div>
  </div>`;

  const bars = D.bins.map(b => ({ x: b.mid, y: b.share * 100 }));
  const x0 = Math.min(D.bins[0].lo, D.mean - 3.5 * D.sd), x1 = Math.max(D.bins.at(-1).hi, D.mean + 3.5 * D.sd);
  const curve = [];
  for (let k = 0; k <= 200; k++) { const x = x0 + (x1 - x0) * k / 200; curve.push({ x, y: Math.exp(-0.5 * ((x - D.mean) / D.sd) ** 2) / (D.sd * Math.sqrt(2 * Math.PI)) * D.binWidth * 100 }); }
  const ann = {};
  for (const k of [-3, -2, -1, 0, 1, 2, 3]) {
    const x = D.mean + k * D.sd;
    ann['s' + k] = { type: 'line', xMin: x, xMax: x, borderColor: C.muted, borderWidth: k ? 1 : 1.4, borderDash: k ? [3, 4] : [], drawTime: 'beforeDatasetsDraw',
      label: { display: true, content: k ? (k > 0 ? '+' : '−') + Math.abs(k) + 'σ' : 'mean', position: 'end', backgroundColor: 'transparent', color: C.muted, font: { size: 10 }, yAdjust: -14 } };
  }
  if (N) ann.now = { type: 'line', xMin: N.x, xMax: N.x, borderColor: C.accent, borderWidth: 2,
    label: { display: true, content: `today ${sig(N.z)}σ`, position: 'center', backgroundColor: C.accent, color: '#fff', font: { size: 10.5, weight: '600' }, padding: 4 } };

  const canvas = el.querySelector('#c-dist');
  plainChart(canvas, {
    type: 'bar',
    data: { datasets: [
      { type: 'line', data: curve, borderColor: C.text2, borderWidth: 1.6, pointRadius: 0, tension: 0, order: 0 },
      { type: 'bar', data: bars, backgroundColor: D.bins.map(b => heatColor(heatOf(b.pctMid), 0.8)), borderWidth: 0, barPercentage: 1, categoryPercentage: 1, order: 1 },
    ] },
    options: {
      responsive: true, maintainAspectRatio: false, animation: false, parsing: false,
      layout: { padding: { top: 18, right: 6 } },
      scales: {
        x: { type: 'linear', min: x0, max: x1, offset: false, grid: { display: false }, border: { color: C.grid },
          afterBuildTicks: s => { s.ticks = [-3, -2, -1, 0, 1, 2, 3].map(k => ({ value: D.mean + k * D.sd })); },
          ticks: { color: C.muted, maxRotation: 0, autoSkip: false, callback: v => fmtVal(ind, D.toValue(v), true) } },
        y: { beginAtZero: true, grid: { color: C.grid, drawTicks: false }, border: { display: false },
          ticks: { color: C.muted, padding: 8, maxTicksLimit: 6, callback: v => v + '%' }, title: { display: true, text: '% of days', color: C.muted, font: { size: 11 } } },
      },
      plugins: { legend: { display: false }, tooltip: { enabled: false }, annotation: { annotations: ann } },
      onHover: (e, _els, chart) => {
        const a = chart.chartArea;
        if (e.x < a.left || e.x > a.right || e.y < a.top || e.y > a.bottom) { hideTip(); return; }
        const x = chart.scales.x.getValueForPixel(e.x), b = D.bins.find(q => x >= q.lo && x < q.hi);
        if (!b) { hideTip(); return; }
        const z = q => sig((q - D.mean) / D.sd) + 'σ';
        showTip(e.native.clientX, e.native.clientY, `<div class="th">${esc(ind.short)} ${fmtVal(ind, D.toValue(b.lo))} – ${fmtVal(ind, D.toValue(b.hi))}</div>` +
          tipRow('Days', `${int(b.count)} (${pc1(b.share)})`, heatColor(heatOf(b.pctMid))) + tipRow('Bell curve expects', pc1(b.expected), C.text2) +
          tipRow('Range in σ', `${z(b.lo)} to ${z(b.hi)}`) + tipRow('Percentile', ord(b.pctMid)));
      },
    },
  });
  canvas.addEventListener('mouseleave', hideTip);
}

const firstValid = a => { for (let i = 0; i < a.length; i++) if (fin(a[i])) return i; return 0; };

function drawHistory(M, ind, from, to, fitted) {
  const C = themeColors();
  for (const id of ['c-p', 'c-i', 'c-h']) { const c = Chart.getChart(document.getElementById(id)); if (c) c.destroy(); }
  const s = M.series[ind.id], hz = M.heat[ind.id];
  const g = group('ind', x => {
    if (x < 0 || x >= M.G.n) return '';
    return `<div class="th">${M.G.dates[x]}</div>` + tipRow('Price', usd(M.G.price[x])) + tipRow(ind.short, fmtVal(ind, s[x]), C.accent) +
      tipRow('4y percentile', fin(hz[x]) ? hz[x].toFixed(0) : '—', heatColor(hz[x]));
  });
  const step = to - from > 3000 ? 2 : 1;
  timePanel(document.getElementById('c-p'), {
    M, group: g, xMin: from, xMax: to, log: true, showX: false, annotations: cycleMarkers(M, from, to, { labels: false }),
    datasets: [{ data: pts(M.G.price, from, to, step), borderColor: C.text, borderWidth: 1.3 }],
    yTick: v => (/^[15]/.test(String(v)) ? usd(v, true) : ''),
  });
  const ann = { ...cycleMarkers(M, from, to) };
  if (ind.zones) {
    let lo = -Infinity;
    ind.zones.forEach((z, k) => { ann['z' + k] = { type: 'box', yMin: Number.isFinite(lo) ? lo : undefined, yMax: Number.isFinite(z.to) ? z.to : undefined, backgroundColor: z.color + '14', borderWidth: 0, drawTime: 'beforeDatasetsDraw',
      label: { display: true, content: z.label, position: { x: 'start', y: 'end' }, color: z.color, font: { size: 10 }, padding: 3 } }; lo = z.to; });
  }
  if (ind.bottom != null) ann.cb = hLine(ind.bottom, C.cold, 'bottom ' + fmtVal(ind, ind.bottom));
  if (ind.top != null) ann.ct = hLine(ind.top, C.hot, 'top ' + fmtVal(ind, ind.top));
  const fb = fitted('bottom'), ft = fitted('top');
  if (fin(fb) && ind.only !== 'top') ann.fb = { ...hLine(fb, C.cold, null, [1, 3]), borderWidth: 1.6, borderColor: C.cold + '99' };
  if (fin(ft) && ind.only !== 'bottom') ann.ft = { ...hLine(ft, C.hot, null, [1, 3]), borderWidth: 1.6, borderColor: C.hot + '99' };
  const vals = []; for (let k = from; k <= to; k++) if (fin(s[k])) vals.push(s[k]);
  const lo = Math.min(...vals), hi = Math.max(...vals);
  timePanel(document.getElementById('c-i'), {
    M, group: g, xMin: from, xMax: to, log: ind.log && lo > 0, showX: false, annotations: ann,
    yMin: ind.log ? undefined : lo - (hi - lo) * 0.04, yMax: ind.log ? undefined : hi + (hi - lo) * 0.04,
    datasets: [{ data: pts(s, from, to, step), borderColor: C.accent, borderWidth: 1.6 }],
    yTick: ind.log ? (v => (/^[125]/.test(String(v)) ? fmtTick(ind, v) : '')) : (v => fmtTick(ind, v)),
  });
  timePanel(document.getElementById('c-h'), {
    M, group: g, xMin: from, xMax: to, yMin: 0, yMax: 100, yTicksAt: [0, 10, 50, 90, 100], yTick: v => v,
    annotations: { lo: { type: 'box', yMin: 0, yMax: 10, backgroundColor: 'rgba(57,135,229,.14)', borderWidth: 0 }, hi: { type: 'box', yMin: 90, yMax: 100, backgroundColor: 'rgba(208,59,59,.14)', borderWidth: 0 } },
    datasets: [{ data: pts(hz, from, to, step), borderWidth: 1.4, borderColor: C.muted, segment: { borderColor: q => heatColor((q.p0.parsed.y + q.p1.parsed.y) / 2) } }],
  });
}
const fmtTick = (ind, v) => (ind.fmt === 'pct01' ? Math.round(v * 100) + '%' : ind.fmt === 'pct' ? v + '%' : Math.abs(v) < 10 && v % 1 ? +v.toFixed(2) : v);

function cycleTable(M, ind) {
  const T = M.backtest[ind.id].sides.top.rows, Bt = M.backtest[ind.id].sides.bottom.rows;
  const rows = M.cycles.filter(c => c.k >= 1).map(c => {
    const t = T.find(r => r.k === c.k), b = Bt.find(r => r.k === c.k);
    const at = e => (e && fin(M.series[ind.id][e.i]) ? fmtVal(ind, M.series[ind.id][e.i]) : '—');
    return `<tr><td><b style="color:${cycleColor(c.k)}">${cyc(c.k)}</b></td>
      <td>${c.top.date}${c.top.final ? '' : ' *'}</td><td class="n">${usd(c.top.price, true)}</td><td class="n"><b>${at(c.top)}</b></td>
      <td class="n">${t?.own ? fmtVal(ind, t.own.value) : '—'}</td><td>${t?.own ? signedDays(-t.own.lagDays) : '—'}</td>
      <td>${c.bottom ? c.bottom.date + (c.bottom.final ? '' : ' *') : '—'}</td><td class="n">${c.bottom ? usd(c.bottom.price, true) : '—'}</td><td class="n"><b>${at(c.bottom)}</b></td>
      <td class="n">${b?.own ? fmtVal(ind, b.own.value) : '—'}</td><td>${b?.own ? signedDays(-b.own.lagDays) : '—'}</td></tr>`;
  }).join('');
  return `<div class="tbl-wrap compact"><table><thead><tr><th>Cycle</th><th>Price top</th><th class="n">Price</th><th class="n">${esc(ind.short)} at top</th><th class="n">Own peak</th><th>Own peak vs top</th>
    <th>Price bottom</th><th class="n">Price</th><th class="n">${esc(ind.short)} at bottom</th><th class="n">Own trough</th><th>Own trough vs bottom</th></tr></thead><tbody>${rows}</tbody></table></div>
    <div class="note" style="margin-top:6px">* provisional (cycle not finished). "Own peak" is the indicator's most extreme value between the previous bottom and this bottom (and vice versa); "before" means the indicator turned first.</div>`;
}

function methodTable(B) {
  const name = { classic: 'Conventional lines', adaptive: '4y percentile 90/10', walk: 'Walk-forward fit', insample: 'In-sample fit (hindsight)' };
  const cell = m => m.n ? `${m.score.toFixed(1)}<span class="muted">/3</span>` : '—';
  const lead = m => (fin(m.medLead) ? int(m.medLead) + 'd' : '—');
  return `<div class="tbl-wrap compact"><table><thead><tr><th>Method</th><th class="n">Bottoms score</th><th class="n">hit</th><th class="n">false alarms</th><th class="n">median lead</th><th class="bt-group n">Tops score</th><th class="n">hit</th><th class="n">false alarms</th><th class="n">median lead</th></tr></thead><tbody>
    ${['classic', 'adaptive', 'walk', 'insample'].map(k => { const b = B.bottom.methods[k], t = B.top.methods[k]; return `<tr><td>${name[k]}</td>
      <td class="n">${cell(b)}</td><td class="n">${b.n ? b.hits + '/' + b.n : '—'}</td><td class="n">${b.n ? b.falseAlarms : '—'}</td><td class="n">${lead(b)}</td>
      <td class="n bt-group">${cell(t)}</td><td class="n">${t.n ? t.hits + '/' + t.n : '—'}</td><td class="n">${t.n ? t.falseAlarms : '—'}</td><td class="n">${lead(t)}</td></tr>`; }).join('')}
  </tbody></table></div>`;
}
