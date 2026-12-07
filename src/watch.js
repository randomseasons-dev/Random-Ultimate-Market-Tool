// watch.js - Tab 1: Symbol Watch (chart, timeframes, search over every source, recent + bookmarks).
'use strict';


const DEFAULT_RECENT = [
  mkSym('tv', 'OANDA:XAUUSD', 'Gold spot / U.S. Dollar', 'OANDA'),
  mkSym('binancef', 'XAUUSDT', 'XAU/USDT perpetual', 'Binance Futures'),
  mkSym('binance', 'BTCUSDT', 'BTC/USDT', 'Binance'),
  mkSym('tv', 'FX:EURUSD', 'Euro / U.S. Dollar', 'FX'),
  mkSym('vnd', 'VNINDEX', 'VN-Index (HOSE)', 'Vietnam'),
  mkSym('tv', 'NASDAQ:AAPL', 'Apple Inc.', 'NASDAQ'),
];

const Watch = (() => {
  const $ = id => document.getElementById(id);
  const el = {
    wrap: $('chartWrap'), chart: $('chart'), legend: $('legend'), msg: $('chartMsg'), status: $('status'),
    input: $('symInput'), drop: $('symDrop'), star: $('starBtn'), tfBar: $('tfBar'), tfGear: $('tfGear'), tfPop: $('tfPop'),
    type: $('chartType'), vol: $('volChk'), log: $('logChk'), fit: $('fitBtn'),
    bmList: $('bmList'), recentList: $('recentList'),
  };

  let recent = store.get('recent', DEFAULT_RECENT);
  let bookmarks = store.get('bookmarks', []);
  let sym = store.get('lastSym', recent[0] || DEFAULT_RECENT[0]);
  let tf = store.get('lastTf', '1h');
  if (!TFS.some(t => t.k === tf)) tf = '1h';
  let tfShown = store.get('tfShown', DEFAULT_TF_BAR).filter(k => TFS.some(t => t.k === k));
  let ctype = store.get('chartType', 'candles');
  let showVol = store.get('showVol', true);
  let logScale = store.get('logScale', false);

  let bars = [];        // intraday: UTC seconds; daily+: trading date 00:00 UTC
  let shift = 0;        // seconds added for display (intraday = your local time)
  let session = null, loadingOlder = false, gen = 0;
  let dec = 2;
  const quotes = {};    // id -> {price, chg}

  // ---------- chart ----------
  const chart = LightweightCharts.createChart(el.chart, {
    autoSize: true,
    layout: { background: { type: 'solid', color: '#0f1419' }, textColor: '#9aa7b6', fontFamily: 'Segoe UI, system-ui, sans-serif' },
    grid: { vertLines: { color: '#1b232d' }, horzLines: { color: '#1b232d' } },
    crosshair: { mode: LightweightCharts.CrosshairMode.Normal },
    rightPriceScale: { borderColor: '#2a3442' },
    timeScale: { borderColor: '#2a3442', rightOffset: 8, barSpacing: 8 },
    localization: { locale: 'en-US' },
  });
  let main = null;
  const volSeries = chart.addHistogramSeries({ priceScaleId: 'vol', priceFormat: { type: 'volume' }, lastValueVisible: false, priceLineVisible: false });
  chart.priceScale('vol').applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });

  const UP = '#26a69a', DOWN = '#ef5350';
  function makeMain() {
    if (main) chart.removeSeries(main);
    const pf = { type: 'price', precision: dec, minMove: Math.pow(10, -dec) };
    if (ctype === 'line') main = chart.addLineSeries({ color: '#5b8cff', lineWidth: 2, priceFormat: pf });
    else if (ctype === 'area') main = chart.addAreaSeries({ lineColor: '#5b8cff', topColor: 'rgba(91,140,255,.35)', bottomColor: 'rgba(91,140,255,0)', lineWidth: 2, priceFormat: pf });
    else if (ctype === 'bars') main = chart.addBarSeries({ upColor: UP, downColor: DOWN, thinBars: false, priceFormat: pf });
    else if (ctype === 'hollow') main = chart.addCandlestickSeries({ upColor: 'rgba(0,0,0,0)', downColor: DOWN, borderUpColor: UP, borderDownColor: DOWN, wickUpColor: UP, wickDownColor: DOWN, priceFormat: pf });
    else main = chart.addCandlestickSeries({ upColor: UP, downColor: DOWN, borderUpColor: UP, borderDownColor: DOWN, wickUpColor: UP, wickDownColor: DOWN, priceFormat: pf });
    Draw.refresh();
  }

  const shown = b => b.time + shift;
  function heikin(list) {
    const out = [];
    let p = null;
    for (const b of list) {
      const c = (b.open + b.high + b.low + b.close) / 4;
      const o = p ? (p.open + p.close) / 2 : (b.open + b.close) / 2;
      const h = { time: b.time, open: o, high: Math.max(b.high, o, c), low: Math.min(b.low, o, c), close: c };
      out.push(h); p = h;
    }
    return out;
  }
  function seriesData() {
    if (ctype === 'line' || ctype === 'area') return bars.map(b => ({ time: shown(b), value: b.close }));
    const src = ctype === 'heikin' ? heikin(bars) : bars;
    return src.map(b => ({ time: shown(b), open: b.open, high: b.high, low: b.low, close: b.close }));
  }
  const volPoint = b => ({ time: shown(b), value: b.volume || 0, color: b.close >= b.open ? 'rgba(38,166,154,.45)' : 'rgba(239,83,80,.45)' });
  function render(keepShift) {
    const range = keepShift ? chart.timeScale().getVisibleLogicalRange() : null;
    main.setData(seriesData());
    volSeries.setData(showVol ? bars.map(volPoint) : []);
    if (range) chart.timeScale().setVisibleLogicalRange({ from: range.from + keepShift, to: range.to + keepShift });
    updateLegend(null);
    Draw.refresh();
  }

  // ---------- legend ----------
  function updateLegend(idx) {
    const head = `<div class="t">${esc(sym.code)}<small>${esc(sym.name)} · ${esc(tf)} · ${esc(srcLabel(sym.src))}${sym.ex && sym.ex !== srcLabel(sym.src) ? ' · ' + esc(sym.ex) : ''}</small></div>`;
    if (!bars.length) { el.legend.innerHTML = head; return; }
    const i = idx == null ? bars.length - 1 : idx;
    const b = bars[i], prev = i > 0 ? bars[i - 1].close : b.open;
    const ch = b.close - prev, pc = prev ? ch / prev * 100 : 0;
    const cls = ch >= 0 ? 'up' : 'down';
    el.legend.innerHTML = head +
      `<div class="o"><span>O <b class="${cls}">${fmtPrice(b.open, dec)}</b></span><span>H <b class="${cls}">${fmtPrice(b.high, dec)}</b></span>` +
      `<span>L <b class="${cls}">${fmtPrice(b.low, dec)}</b></span><span>C <b class="${cls}">${fmtPrice(b.close, dec)}</b></span>` +
      `<span class="${cls}">${ch >= 0 ? '+' : ''}${fmtPrice(ch, dec)} (${fmtPct(pc)})</span>` +
      (b.volume ? `<span>Vol <b>${fmtBig(b.volume)}</b></span>` : '') + `</div>`;
  }
  chart.subscribeCrosshairMove(p => {
    if (!p || !p.time || !bars.length) return updateLegend(null);
    const t = p.time - shift;
    let lo = 0, hi = bars.length - 1;
    while (lo < hi) { const m = (lo + hi + 1) >> 1; if (bars[m].time <= t) lo = m; else hi = m - 1; }
    updateLegend(lo);
  });

  // ---------- load ----------
  function setMsg(t) { el.msg.textContent = t || ''; el.msg.classList.toggle('hidden', !t); }
  let liveState = ['', ''];
  function setStatus(kind, text) {
    if (kind != null) liveState = [kind, text];
    const [k, t] = liveState;
    const built = session && session.baseTf && session.baseTf !== tf ? ` · ${tf} built from ${session.baseTf}` : '';
    el.status.innerHTML = `<span>${esc(srcLabel(sym.src))} · ${esc(sym.code)}${built}</span><span>${bars.length} bars</span>` +
      `<span class="${k === 'live' ? 'live' : k === 'err' ? 'err' : ''}">${k === 'live' ? '● ' : ''}${esc(t || '')}</span>` +
      `<span>${isIntraday(tf) ? 'Times: your local time' : 'Dates: trading day'}</span>`;
  }

  async function load() {
    const my = ++gen;
    if (session) { session.stop(); session = null; }
    bars = [];
    setMsg('Loading ' + sym.code + ' ' + tf + ' from ' + srcLabel(sym.src) + '...');
    updateLegend(null);
    Draw.setSymbol(sym.id);
    let s = null;
    try {
      let out;
      try { s = ChartSession(sym, tf); out = await s.initial(); }
      catch (e) {
        if (!sym.fallback || my !== gen) throw e;
        // TradingView failed: use the free fallback source
        const fb = sym.fallback;
        setMsg(`${srcLabel(sym.src)} failed (${e.message}); loading ${fb.code} from ${srcLabel(fb.src)}...`);
        sym = Object.assign({}, fb); saveLast(); refreshStar(); renderSide(); Draw.setSymbol(sym.id);
        s = ChartSession(sym, tf); out = await s.initial();
      }
      if (my !== gen) { s.stop(); return; }
      session = s;
      bars = out;
      shift = isIntraday(tf) ? -new Date().getTimezoneOffset() * 60 : 0;
      const ps = s.info && s.info.pricescale;
      dec = ps ? Math.max(0, Math.round(Math.log10(ps))) : decimalsFor(bars[bars.length - 1].close);
      makeMain();
      chart.applyOptions({ timeScale: { timeVisible: isIntraday(tf), secondsVisible: false } });
      render(0);
      chart.timeScale().setVisibleLogicalRange({ from: bars.length - 150, to: bars.length + 8 });
      setMsg('');
      setStatus('', 'Loaded');
      s.start(onLiveBar, (k, t) => { if (my === gen) setStatus(k, t); });
    } catch (e) {
      if (s) s.stop();
      if (my !== gen) return;
      if (!main) makeMain();
      main.setData([]); volSeries.setData([]);
      setMsg('Could not load ' + sym.code + ' ' + tf + ': ' + e.message);
      setStatus('err', e.message);
    }
  }

  function onLiveBar(b) {
    if (!bars.length) return;
    const last = bars[bars.length - 1];
    if (b.time < last.time) {
      // a correction to a recent bar
      const i = bars.findIndex(x => x.time === b.time);
      if (i < 0) return;
      bars[i] = b;
      render(0);
      return;
    }
    if (b.time === last.time) bars[bars.length - 1] = b; else bars.push(b);
    if (ctype === 'heikin') {
      const ha = heikin(bars.slice(-300));
      const h = ha[ha.length - 1];
      main.update({ time: shown(h), open: h.open, high: h.high, low: h.low, close: h.close });
    } else if (ctype === 'line' || ctype === 'area') main.update({ time: shown(b), value: b.close });
    else main.update({ time: shown(b), open: b.open, high: b.high, low: b.low, close: b.close });
    if (showVol) volSeries.update(volPoint(b));
    updateLegend(null);
    quotes[sym.id] = Object.assign(quotes[sym.id] || {}, { price: b.close });
  }

  // older history on scroll-left
  chart.timeScale().subscribeVisibleLogicalRangeChange(async r => {
    Draw.refresh();
    if (!r || !session || !session.more || loadingOlder || !bars.length || r.from > 30) return;
    loadingOlder = true;
    const my = gen, s = session;
    try {
      const out = await s.older();
      if (my !== gen || !out) return;
      const added = out.length - bars.length;
      if (added <= 0) return;
      bars = out;
      render(added);
      setStatus(null);
    } catch (e) { /* keep what we have */ }
    finally { loadingOlder = false; }
  });

  // ---------- recent / bookmarks ----------
  const isBm = s => bookmarks.some(b => b.id === s.id);
  function pushRecent(s) {
    recent = [s].concat(recent.filter(r => r.id !== s.id)).slice(0, 30);
    store.set('recent', recent);
  }
  function saveLast() { store.set('lastSym', sym); store.set('lastTf', tf); }
  function toggleBookmark(s) {
    if (isBm(s)) bookmarks = bookmarks.filter(b => b.id !== s.id);
    else bookmarks = bookmarks.concat([s]);
    store.set('bookmarks', bookmarks);
    renderSide(); refreshStar();
  }
  function refreshStar() {
    el.star.classList.toggle('on', isBm(sym));
    el.star.textContent = isBm(sym) ? '★' : '☆';
    el.star.title = isBm(sym) ? 'Remove bookmark' : 'Bookmark this symbol';
  }
  function rowHtml(s, listName) {
    const q = quotes[s.id];
    const cls = q && q.chg != null ? (q.chg >= 0 ? 'up' : 'down') : '';
    return `<div class="row ${s.id === sym.id ? 'cur' : ''}" data-list="${listName}" data-id="${esc(s.id)}" title="${esc(s.name)} · ${esc(srcLabel(s.src))}">` +
      `<span class="c">${esc(s.code)}</span><span class="p">${q && q.price != null ? fmtPrice(q.price) : ''}</span>` +
      `<span class="n">${esc(srcLabel(s.src))} · ${esc(s.name)}</span><span class="x ${cls}">${q && q.chg != null ? fmtPct(q.chg) : ''}</span></div>`;
  }
  function renderSide() {
    el.bmList.innerHTML = bookmarks.length ? bookmarks.map(s => rowHtml(s, 'bm')).join('') : '<div class="empty">Click ☆ to bookmark a symbol</div>';
    el.recentList.innerHTML = recent.map(s => rowHtml(s, 'recent')).join('');
  }
  function sideClick(e) {
    const r = e.target.closest('.row');
    if (!r) return;
    const list = r.dataset.list === 'bm' ? bookmarks : recent;
    const s = list.find(x => x.id === r.dataset.id);
    if (s) open(s);
  }
  el.bmList.addEventListener('click', sideClick);
  el.recentList.addEventListener('click', sideClick);

  let quoting = false;
  async function refreshQuotes() {
    if (quoting) return;
    quoting = true;
    const all = [];
    const seen = new Set();
    for (const s of bookmarks.concat(recent.slice(0, 15))) if (!seen.has(s.id)) { seen.add(s.id); all.push(s); }
    let i = 0;
    const worker = async () => {
      while (i < all.length) {
        const s = all[i++];
        try { quotes[s.id] = await withTimeout(quoteOf(s), 10000); } catch (e) { }
      }
    };
    await Promise.all([worker(), worker(), worker()]);
    quoting = false;
    renderSide();
  }

  // ---------- search dropdown ----------
  const GROUP_ORDER = ['Bookmarks & recent', 'TradingView · live broker & exchange feeds', ...CRYPTO_SOURCES.map(s => s.label), 'Yahoo Finance', 'Vietnam · VNDirect'];
  let items = [], selIdx = -1, searchTimer = null, searchGen = 0, groups = {}, searching = false;
  function showDrop() {
    items = [];
    let html = '';
    for (const title of GROUP_ORDER) {
      const list = groups[title];
      if (!list || !list.length) continue;
      html += `<div class="grp">${esc(title)} <span>${list.length}</span></div>`;
      for (const s of list) {
        html += `<div class="it" data-i="${items.length}"><span class="code">${esc(s.code)}</span><span class="nm">${esc(s.name)}</span>` +
          `<span class="src">${esc(s.ex || srcLabel(s.src))}</span><span class="bm">${isBm(s) ? '★' : ''}</span></div>`;
        items.push(s);
      }
    }
    if (searching) html += '<div class="grp">Searching all sources...</div>';
    else if (!items.length) html += '<div class="grp">No matches</div>';
    el.drop.innerHTML = html;
    el.drop.classList.remove('hidden');
    selIdx = -1;
  }
  function hideDrop() { el.drop.classList.add('hidden'); }
  function defaultDrop() { groups = { 'Bookmarks & recent': bookmarks.concat(recent.filter(r => !isBm(r))) }; searching = false; showDrop(); }
  el.input.addEventListener('focus', () => { el.input.select(); if (!el.input.value.trim()) defaultDrop(); });
  el.input.addEventListener('input', () => {
    clearTimeout(searchTimer);
    const q = el.input.value.trim();
    if (!q) return defaultDrop();
    const ql = q.toLowerCase();
    const local = bookmarks.concat(recent).filter((s, i, a) => a.findIndex(x => x.id === s.id) === i &&
      (s.code.toLowerCase().includes(ql) || s.name.toLowerCase().includes(ql)));
    groups = { 'Bookmarks & recent': local };
    searching = true;
    showDrop();
    searchTimer = setTimeout(async () => {
      const my = ++searchGen;
      await searchAll(q, (title, list) => {
        if (my !== searchGen) return;
        groups[title] = list.filter(r => !local.some(l => l.id === r.id));
        const keepScroll = el.drop.scrollTop;
        showDrop(); el.drop.scrollTop = keepScroll;
      }).catch(() => { });
      if (my !== searchGen) return;
      searching = false; showDrop();
    }, 300);
  });
  el.input.addEventListener('keydown', e => {
    const its = el.drop.querySelectorAll('.it');
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      e.preventDefault();
      if (!its.length) return;
      selIdx = (selIdx + (e.key === 'ArrowDown' ? 1 : -1) + its.length) % its.length;
      its.forEach((n, i) => n.classList.toggle('sel', i === selIdx));
      its[selIdx].scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter') {
      const s = items[selIdx >= 0 ? selIdx : 0];
      if (s) { open(s); el.input.blur(); }
    } else if (e.key === 'Escape') { hideDrop(); el.input.blur(); }
  });
  el.drop.addEventListener('mousedown', e => {
    const it = e.target.closest('.it');
    e.preventDefault();
    if (!it) return;
    open(items[+it.dataset.i]);
    el.input.blur();
  });
  el.input.addEventListener('blur', () => setTimeout(hideDrop, 120));

  // ---------- timeframe bar + settings ----------
  function renderTfBar() {
    const keys = TFS.map(t => t.k).filter(k => tfShown.includes(k) || k === tf);
    el.tfBar.innerHTML = keys.map(k => `<button data-tf="${k}" class="${k === tf ? 'active' : ''}">${k}</button>`).join('');
  }
  el.tfBar.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b || b.dataset.tf === tf) return;
    tf = b.dataset.tf; saveLast(); renderTfBar(); load();
  });
  function renderTfPop() {
    el.tfPop.innerHTML = '<div class="pop-head">Timeframes in the bar</div><div class="pop-grid">' +
      TFS.map(t => `<label><input type="checkbox" data-k="${t.k}" ${tfShown.includes(t.k) ? 'checked' : ''}> ${t.k}</label>`).join('') +
      '</div><div class="pop-foot"><button class="lnk" data-act="all">All</button><button class="lnk" data-act="def">Default</button></div>';
  }
  el.tfGear.addEventListener('click', e => {
    e.stopPropagation();
    if (el.tfPop.classList.contains('hidden')) { renderTfPop(); el.tfPop.classList.remove('hidden'); }
    else el.tfPop.classList.add('hidden');
  });
  el.tfPop.addEventListener('click', e => e.stopPropagation());
  el.tfPop.addEventListener('change', e => {
    const k = e.target.dataset.k;
    if (!k) return;
    tfShown = e.target.checked ? [...new Set(tfShown.concat(k))] : tfShown.filter(x => x !== k);
    if (!tfShown.length) tfShown = [tf];
    store.set('tfShown', tfShown); renderTfBar();
  });
  el.tfPop.addEventListener('click', e => {
    const a = e.target.dataset.act;
    if (!a) return;
    tfShown = a === 'all' ? TFS.map(t => t.k) : DEFAULT_TF_BAR.slice();
    store.set('tfShown', tfShown); renderTfBar(); renderTfPop();
  });
  document.addEventListener('click', () => el.tfPop.classList.add('hidden'));

  // ---------- toolbar ----------
  el.type.value = ctype;
  el.type.addEventListener('change', () => { ctype = el.type.value; store.set('chartType', ctype); makeMain(); render(0); });
  el.vol.checked = showVol;
  el.vol.addEventListener('change', () => { showVol = el.vol.checked; store.set('showVol', showVol); volSeries.setData(showVol ? bars.map(volPoint) : []); });
  el.log.checked = logScale;
  const applyLog = () => { chart.priceScale('right').applyOptions({ mode: logScale ? LightweightCharts.PriceScaleMode.Logarithmic : LightweightCharts.PriceScaleMode.Normal }); Draw.refresh(); };
  applyLog();
  el.log.addEventListener('change', () => { logScale = el.log.checked; store.set('logScale', logScale); applyLog(); });
  el.fit.addEventListener('click', () => { if (bars.length) chart.timeScale().setVisibleLogicalRange({ from: bars.length - 150, to: bars.length + 8 }); chart.priceScale('right').applyOptions({ autoScale: true }); });
  el.star.addEventListener('click', () => toggleBookmark(sym));

  // typing a letter anywhere on the chart page jumps to the search box
  document.addEventListener('keydown', e => {
    if (!document.getElementById('page-watch').classList.contains('active')) return;
    if (document.activeElement && /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) return;
    if (e.key.length === 1 && /[a-z0-9^]/i.test(e.key) && !e.ctrlKey && !e.altKey && !e.metaKey) { el.input.value = ''; el.input.focus(); }
  });

  // ---------- public ----------
  function open(s) {
    sym = Object.assign({}, s);
    el.input.value = '';
    el.input.placeholder = s.code + ' — ' + s.name + ' · ' + srcLabel(s.src);
    pushRecent(sym); saveLast(); refreshStar(); renderSide();
    load();
    withTimeout(quoteOf(sym), 10000).then(q => { quotes[sym.id] = q; renderSide(); }).catch(() => { });
  }

  function init() {
    Draw.init({ chart, getMain: () => main, getBars: () => bars, getTfSec: () => tfSec(tf), wrap: el.wrap, bar: $('drawBar'), props: $('drawProps') });
    makeMain(); renderTfBar();
    open(sym);
    preloadLists();
    refreshQuotes();
    setInterval(refreshQuotes, 30000);
  }
  return { init, open };
})();

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
