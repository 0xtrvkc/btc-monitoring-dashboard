// "Relationship with price" card on every indicator page: correlation of weekly
// changes (full, rolling, lead/lag), a unit-root test on the indicator, and for
// ratio indicators an Engle-Granger cointegration test of price vs its anchor.
import { priceRelation, ROLL_WEEKS, WEEK } from '../coint.js';
import { fin, esc, fmtVal, usd, int, themeColors, timePanel, group, tipRow, plainChart, showTip, hideTip, cycleMarkers, hLine } from '../ui.js';

const cache = new WeakMap();
const rel = (M, ind) => { let m = cache.get(M); if (!m) cache.set(M, m = {}); return (m[ind.id] ??= priceRelation(M, ind)); };

const pv = p => (!fin(p) ? '—' : p < 0.001 ? '< 0.001' : p.toFixed(3));
const f2 = v => (!fin(v) ? '—' : (v < 0 ? '−' : '') + Math.abs(v).toFixed(2));
const sgn = v => (!fin(v) ? '—' : (v > 0 ? '+' : v < 0 ? '−' : '') + Math.abs(v).toFixed(2));
const days = hl => (hl === Infinity ? 'never' : !fin(hl) ? '—' : hl * WEEK >= 365 ? (hl * WEEK / 365).toFixed(1) + ' y' : Math.round(hl * WEEK) + ' d');
const verdict = (p, yes, no) => `<span class="chip ${p < 0.05 ? 'mid' : 'warn'}">${p < 0.05 ? yes : p < 0.10 ? 'borderline' : no}</span>`;
const word = r => { const a = Math.abs(r); return a >= 0.8 ? 'very strong' : a >= 0.6 ? 'strong' : a >= 0.4 ? 'moderate' : a >= 0.2 ? 'weak' : 'negligible'; };

export function renderRelation(el, M, ind) {
  for (const c of el.querySelectorAll('canvas')) Chart.getChart(c)?.destroy();
  const R = rel(M, ind);
  if (!R) { el.innerHTML = `<div class="note">Not enough history (needs 2 years of weekly readings alongside price).</div>`; return; }
  const { corr: K, level: L, coint: E } = R, D = M.G.dates;
  const row = (k, v, note = '') => `<tr><td>${k}</td><td class="n"><b>${v}</b></td><td class="n muted" style="font-size:11px;white-space:normal;max-width:150px">${note}</td></tr>`;
  const head = t => `<tr><th colspan="3" style="padding-top:12px">${t}</th></tr>`;
  const units = R.log ? `ln ${esc(ind.short)}` : esc(ind.short);

  const read = [];
  read.push(`Week to week, changes in ${units} and BTC's log return have a <b>${word(K.pearson)} ${K.pearson >= 0 ? 'positive' : 'negative'}</b> correlation (ρ ${f2(K.pearson)}, ${int(K.n)} weeks).`);
  if (K.mechanical) read.push(`That is largely mechanical: ${esc(ind.short)} is price ÷ ${esc(E?.anchor || 'a slow anchor')}, so most of its weekly change <i>is</i> the price change.${E ? ` The anchor's own weekly change correlates ρ ${f2(E.anchorCorr)} with price.` : ''}`);
  const over = K.lags.filter(l => l.k !== 0 && Math.abs(l.r) > K.band).length, chance = (K.lags.length - 1) * 0.05;
  if (K.peakOff && Math.abs(K.peakOff.r) > K.band) read.push(`The largest off-zero lag is ${Math.abs(K.peakOff.k)} week${Math.abs(K.peakOff.k) === 1 ? '' : 's'} (${K.peakOff.k > 0 ? `${esc(ind.short)} leading price` : `price leading ${esc(ind.short)}`}, ρ ${f2(K.peakOff.r)}). ${over} of ${K.lags.length - 1} lags cross the ±${K.band.toFixed(2)} noise band, against about ${chance.toFixed(1)} expected by chance${over <= chance * 2 ? ', so treat it as noise' : ''}.`);
  else read.push(`No lead or lag beyond the ±${K.band.toFixed(2)} noise band: weekly changes in ${esc(ind.short)} do not forecast next week's price, and vice versa.`);
  if (L) read.push(L.p < 0.05 ? `The level of ${units} <b>mean-reverts</b> (ADF p ${pv(L.p)}); a gap from its average halves in about <b>${days(L.halfLife)}</b>.` : `The ADF test <b>cannot reject a unit root</b> in ${units} (p ${pv(L.p)}): over this history it drifts rather than snapping back to a fixed average.`);
  if (E) {
    read.push(E.p < 0.05
      ? `ln price and ln ${esc(E.anchor)} are <b>cointegrated</b> (Engle-Granger p ${pv(E.p)}, β ${E.beta.toFixed(2)}): price wanders around a fixed multiple of the anchor and returns, with a half-life of about <b>${days(E.halfLife)}</b>.`
      : `ln price and ln ${esc(E.anchor)} are <b>not cointegrated</b> at 5% (p ${pv(E.p)}): the gap between them has not reliably closed over this history.`);
    read.push(`Today price is <b>${sgn(E.zNow)}σ</b> from the fitted relation (${usd(E.fitted, true)} implied, price ${(E.gapNow >= 0 ? '+' : '−') + Math.abs(E.gapNow * 100).toFixed(0)}% vs that).`);
  }

  // Ratio indicators have a third chart, so the read-out sits under the charts; otherwise beside the table.
  const readHtml = `<div class="note" style="margin-top:10px;line-height:1.5">${read.join(' ')}</div>`;
  el.innerHTML = `<div class="grid" style="grid-template-columns:minmax(0,1.6fr) minmax(380px,1fr)">
    <div style="display:flex;flex-direction:column">
      ${E ? `<div class="kicker">Spread: ln price − (α + β · ln ${esc(E.anchor)}), in σ</div><div class="chart" style="height:220px"><canvas id="c-spr"></canvas></div>` : ''}
      <div class="kicker" style="margin-top:${E ? 12 : 0}px">Rolling ${ROLL_WEEKS}-week correlation of weekly changes with BTC</div><div class="chart" style="height:${E ? 150 : 220}px"><canvas id="c-rc"></canvas></div>
      <div class="kicker" style="margin-top:12px">Lead / lag: correlation of ${esc(ind.short)}'s change with BTC's return k weeks later</div><div class="chart" style="flex:1 1 170px;min-height:170px"><canvas id="c-xc"></canvas></div>
      <div class="legend" style="margin-top:8px"><span><i style="background:var(--accent)"></i>correlation</span><span><i style="background:var(--muted);opacity:.35"></i>±1.96/√n noise band</span>${E ? '<span><i class="dash" style="color:var(--muted)"></i>±1σ, ±2σ of the spread</span>' : ''}</div>
      ${E ? readHtml : ''}
    </div>
    <div><div class="tbl-wrap compact"><table><thead><tr><th></th><th class="n">Value</th><th class="n"></th></tr></thead><tbody>
      ${row('Weekly samples', int(R.n), `${D[R.from].slice(0, 4)}–${D[R.to].slice(0, 4)}`)}
      ${head('Correlation of weekly changes')}
      ${row('Pearson ρ', f2(K.pearson), `vs Δ ln price`)}
      ${row('Spearman ρ', f2(K.spearman), 'rank-based')}
      ${row(`Last ${ROLL_WEEKS} weeks`, f2(K.latest))}
      ${K.peakOff ? row('Largest lead / lag', `${K.peakOff.k > 0 ? '+' : '−'}${Math.abs(K.peakOff.k)} w · ${f2(K.peakOff.r)}`, `noise ±${K.band.toFixed(2)}`) : ''}
      ${E ? row(`${esc(E.anchor)} vs price`, f2(E.anchorCorr), 'anchor’s own Δ') : ''}
      ${head(`Stationarity of ${units} (ADF)`)}
      ${L ? row('ADF statistic', f2(L.stat), `5% crit ${f2(L.crit5)}`) + row('p-value', pv(L.p), verdict(L.p, 'mean-reverting', 'unit root')) + row('Half-life', days(L.halfLife), 'AR(1) on the level') : row('ADF', '—')}
      ${E ? head(`Cointegration: ln price ~ ln ${esc(E.anchor)}`) +
        row('β (slope)', `${E.beta.toFixed(3)} ± ${(1.96 * E.betaSe).toFixed(3)}`, 'β = 1 → the plain ratio') +
        row('R²', E.r2.toFixed(3), 'high for any trends') +
        row('Engle-Granger statistic', f2(E.stat), `5% crit ${f2(E.crit5)}`) +
        row('p-value', pv(E.p), verdict(E.p, 'cointegrated', 'not cointegrated')) +
        row('Half-life of the spread', days(E.halfLife)) +
        row('Spread today', `${sgn(E.zNow)}σ`, `implied ${usd(E.fitted, true)}`) +
        row(`ADF on ln ${esc(E.anchor)}`, pv(E.anchorAdf?.p), 'want ≥ 0.05') : ''}
    </tbody></table></div>
    ${E ? '' : readHtml}
    <div class="note" style="margin-top:10px;line-height:1.5"><b>Caveats.</b> Weekly samples, about ${Math.round(R.n / 208)} halving cycles: these tests have little power and the p-values assume the relation stayed the same throughout. Levels of trending series are never correlated here, only changes, because two unrelated trends correlate by accident. ${E ? `Engle-Granger assumes both series are non-stationary; ln price itself scores p ${pv(R.price?.p)} only because its growth has slowed as it rose, not because it mean-reverts.` : ''}</div></div>
  </div>`;

  const C = themeColors(), from = R.from, to = R.to;
  const nearest = (arr, x) => arr[Math.max(0, Math.min(arr.length - 1, Math.round((x - arr[0].i) / WEEK)))];
  const g = group('rel', x => {
    const rc = K.rolling.length ? nearest(K.rolling, x) : null, sp = E ? nearest(E.spread, x) : null;
    const i = sp?.i ?? rc?.i; if (i == null) return '';
    return `<div class="th">week of ${D[i]}</div>` + tipRow('Price', usd(M.G.price[i])) + tipRow(ind.short, fmtVal(ind, M.series[ind.id][i])) +
      (sp ? tipRow('Spread', `${sgn(sp.e / E.sd)}σ (${(sp.e >= 0 ? '+' : '−') + Math.abs((Math.exp(sp.e) - 1) * 100).toFixed(0)}%)`, C.accent) : '') +
      (rc && rc.i <= i + WEEK && rc.i >= i - WEEK ? tipRow(`ρ last ${ROLL_WEEKS}w`, f2(rc.r), C.accent) : '');
  });
  if (E) {
    const ann = { ...cycleMarkers(M, from, to, { labels: false }), z0: hLine(0, C.muted, null, []) };
    for (const k of [-2, -1, 1, 2]) ann['s' + k] = hLine(k, C.muted, (k > 0 ? '+' : '−') + Math.abs(k) + 'σ', [3, 4], 'start');
    timePanel(el.querySelector('#c-spr'), { M, group: g, xMin: from, xMax: to, showX: false, annotations: ann, yTick: v => v + 'σ',
      datasets: [{ data: E.spread.map(s => ({ x: s.i, y: s.e / E.sd })), borderColor: C.accent, borderWidth: 1.4 }] });
  }
  timePanel(el.querySelector('#c-rc'), { M, group: g, xMin: from, xMax: to, yMin: -1, yMax: 1, yTicksAt: [-1, -0.5, 0, 0.5, 1], yTick: v => v,
    annotations: { z: hLine(0, C.muted, null, []), ...cycleMarkers(M, from, to, { labels: false }) },
    datasets: [{ data: K.rolling.filter(r => fin(r.r)).map(r => ({ x: r.i, y: r.r })), borderColor: C.accent, borderWidth: 1.4 }] });

  const xc = el.querySelector('#c-xc');
  plainChart(xc, {
    type: 'bar',
    data: { labels: K.lags.map(l => l.k), datasets: [{ data: K.lags.map(l => l.r), backgroundColor: K.lags.map(l => (Math.abs(l.r) > K.band ? C.accent : C.muted + '88')), borderWidth: 0, barPercentage: 0.8, categoryPercentage: 1 }] },
    options: {
      responsive: true, maintainAspectRatio: false, animation: false,
      scales: {
        x: { grid: { display: false }, ticks: { color: C.muted, autoSkip: false, maxRotation: 0, callback: (_, j) => (K.lags[j].k % 4 === 0 ? (K.lags[j].k > 0 ? '+' : '') + K.lags[j].k + 'w' : '') } },
        y: { suggestedMin: -0.3, suggestedMax: 0.3, grid: { color: C.grid, drawTicks: false }, border: { display: false }, ticks: { color: C.muted, padding: 8, maxTicksLimit: 5 } },
      },
      plugins: { legend: { display: false }, tooltip: { enabled: false },
        annotation: { annotations: { band: { type: 'box', yMin: -K.band, yMax: K.band, backgroundColor: C.muted + '26', borderWidth: 0, drawTime: 'beforeDatasetsDraw' } } } },
      onHover: (e, els) => {
        if (!els.length) { hideTip(); return; }
        const l = K.lags[els[0].index];
        showTip(e.native.clientX, e.native.clientY, `<div class="th">${l.k === 0 ? 'Same week' : l.k > 0 ? `${esc(ind.short)} leads by ${l.k} w` : `Price leads by ${-l.k} w`}</div>` +
          tipRow('Correlation', f2(l.r), C.accent) + tipRow('Weeks', int(l.n)) + tipRow('Noise band', '±' + K.band.toFixed(2)));
      },
    },
  });
  xc.addEventListener('mouseleave', hideTip);
}
