// watch.js - Tab 1: Symbol Watch. 1-4 chart windows (resizable), one toolbar that works on the
// highlighted window, shared bookmarks / recent list, search over every source.
'use strict';

const DEFAULT_RECENT = [
  mkSym('tv', 'OANDA:XAUUSD', 'Gold spot / U.S. Dollar', 'OANDA'),
  mkSym('binancef', 'XAUUSDT', 'XAU/USDT perpetual', 'Binance Futures'),
  mkSym('binance', 'BTCUSDT', 'BTC/USDT', 'Binance'),
  mkSym('tv', 'FX:EURUSD', 'Euro / U.S. Dollar', 'FX'),
  mkSym('vnd', 'VNINDEX', 'VN-Index (HOSE)', 'Vietnam'),
  mkSym('tv', 'NASDAQ:AAPL', 'Apple Inc.', 'NASDAQ'),
];

// window layouts: a leaf is a window number, a node splits into a row or a column
const LAYOUTS = [
  { k: '1', n: 'One window', t: 0 },
  { k: '2h', n: 'Two side by side', t: { d: 'row', c: [0, 1] } },
  { k: '2v', n: 'Two stacked', t: { d: 'col', c: [0, 1] } },
  { k: '3c', n: 'Three columns', t: { d: 'row', c: [0, 1, 2] } },
  { k: '3l', n: 'One left, two right', t: { d: 'row', c: [0, { d: 'col', c: [1, 2] }] } },
  { k: '3t', n: 'One top, two below', t: { d: 'col', c: [0, { d: 'row', c: [1, 2] }] } },
  { k: '4', n: 'Four (2 × 2)', t: { d: 'col', c: [{ d: 'row', c: [0, 1] }, { d: 'row', c: [2, 3] }] } },
];
const leaves = t => (typeof t === 'number' ? 1 : t.c.reduce((a, c) => a + leaves(c), 0));
function layoutIcon(t) {
  // small picture of the layout (20 x 14)
  const out = [];
  const walk = (n, x, y, w, h) => {
    if (typeof n === 'number') { out.push(`<rect x="${x + 0.6}" y="${y + 0.6}" width="${w - 1.2}" height="${h - 1.2}" rx="1"/>`); return; }
    const k = n.c.length;
    n.c.forEach((c, i) => (n.d === 'row' ? walk(c, x + w * i / k, y, w / k, h) : walk(c, x, y + h * i / k, w, h / k)));
  };
  walk(t, 0, 0, 20, 14);
  return `<svg viewBox="0 0 20 14" class="lic">${out.join('')}</svg>`;
}

const Watch = (() => {
  const $ = id => document.getElementById(id);
  const el = {
    root: $('panes'), input: $('symInput'), drop: $('symDrop'), star: $('starBtn'), tfBar: $('tfBar'), tfGear: $('tfGear'), tfPop: $('tfPop'),
    chartBtn: $('chartBtn'), chartPop: $('chartPop'), fit: $('fitBtn'),
    bmList: $('bmList'), recentList: $('recentList'),
    winBtn: $('winBtn'), winPop: $('winPop'), eqBtn: $('eqBtn'), status: $('statusText'),
  };

  let recent = store.get('recent', DEFAULT_RECENT);
  let bookmarks = store.get('bookmarks', []);
  let tfShown = store.get('tfShown', DEFAULT_TF_BAR).filter(k => TFS.some(t => t.k === k));
  let schemeKey = store.get('chartScheme', 'midnight');
  let layoutKey = store.get('layout', '1');
  if (!LAYOUTS.some(l => l.k === layoutKey)) layoutKey = '1';
  let layoutSizes = store.get('layoutSizes', {});
  const quotes = {};    // id -> {price, chg}

  // saved window states (4); window 1 takes over the 1.1 settings
  const defState = i => ({ sym: [DEFAULT_RECENT[0], DEFAULT_RECENT[1], DEFAULT_RECENT[2], DEFAULT_RECENT[3]][i], tf: ['1h', '15m', '1h', '1h'][i], ctype: 'candles', vol: true, log: false });
  let states = store.get('panes', null);
  if (!Array.isArray(states) || states.length !== 4) {
    states = [0, 1, 2, 3].map(defState);
    states[0] = { sym: store.get('lastSym', DEFAULT_RECENT[0]), tf: store.get('lastTf', '1h'), ctype: store.get('chartType', 'candles'), vol: store.get('showVol', true), log: store.get('logScale', false) };
  }
  states.forEach((s, i) => { if (!s || !s.sym || !TFS.some(t => t.k === s.tf)) states[i] = defState(i); });
  const saveStates = () => store.set('panes', states);

  const panes = [];          // live windows (index = window number)
  let active = null;
  let activeIdx = Math.max(0, store.get('activePane', 0));

  // ================= one chart window =================
  function Pane(idx) {
    const st = states[idx];
    const node = document.createElement('div');
    node.className = 'pane';
    node.innerHTML = `<div class="chart-wrap"><div class="legend"></div><div class="chart"></div><div class="chart-msg hidden"></div></div>`;
    const wrap = node.querySelector('.chart-wrap'), legend = node.querySelector('.legend'), chartEl = node.querySelector('.chart'), msgEl = node.querySelector('.chart-msg');

    let bars = [], shift = 0, handle = null, gen = 0, dec = 2, loadingOlder = false, liveState = ['', ''];
    let pendFrom = null, lastDrawn = 0, timer = null, rafPending = false, lastFlush = 0, hoverIdx = null;
    let main = null;

    const chart = LightweightCharts.createChart(chartEl, {
      autoSize: true,
      layout: { background: { type: 'solid', color: '#0f1419' }, textColor: '#9aa7b6', fontFamily: 'Segoe UI, system-ui, sans-serif' },
      crosshair: { mode: LightweightCharts.CrosshairMode.Normal },
      timeScale: { rightOffset: 8, barSpacing: 8 },
      localization: { locale: 'en-US' },
    });
    const volSeries = chart.addHistogramSeries({ priceScaleId: 'vol', priceFormat: { type: 'volume' }, lastValueVisible: false, priceLineVisible: false });
    chart.priceScale('vol').applyOptions({ scaleMargins: { top: 0.82, bottom: 0 } });

    const S = () => chartScheme(schemeKey);
    const isActive = () => active === P;
    const layer = Draw.layer({
      chart, wrap, getMain: () => main, getBars: () => bars, getTfSec: () => tfSec(st.tf), getDec: () => dec,
      getBg: () => (S().bg === 'transparent' ? '#111' : S().bg),
    });

    // ----- series -----
    function makeMain() {
      if (main) chart.removeSeries(main);
      const s = S(), pf = { type: 'price', precision: dec, minMove: Math.pow(10, -dec) };
      const c = st.ctype;
      if (c === 'line') main = chart.addLineSeries({ color: s.line, lineWidth: 2, priceFormat: pf });
      else if (c === 'area') main = chart.addAreaSeries({ lineColor: s.line, topColor: hexA(s.line, 0.35), bottomColor: hexA(s.line, 0), lineWidth: 2, priceFormat: pf });
      else if (c === 'bars') main = chart.addBarSeries({ upColor: s.upBorder, downColor: s.downBorder, thinBars: false, priceFormat: pf });
      else if (c === 'hollow') main = chart.addCandlestickSeries({ upColor: 'rgba(0,0,0,0)', downColor: s.downBody, borderUpColor: s.upBorder, borderDownColor: s.downBorder, wickUpColor: s.upWick, wickDownColor: s.downWick, priceFormat: pf });
      else main = chart.addCandlestickSeries({ upColor: s.upBody, downColor: s.downBody, borderUpColor: s.upBorder, borderDownColor: s.downBorder, wickUpColor: s.upWick, wickDownColor: s.downWick, priceFormat: pf });
      layer.refresh();
    }
    function applyScheme() {
      const s = S(), text = s.text || Theme.textColor();
      chart.applyOptions({
        layout: { background: { type: 'solid', color: s.bg }, textColor: text },
        grid: { vertLines: { color: s.grid }, horzLines: { color: s.grid } },
        rightPriceScale: { borderColor: s.border }, timeScale: { borderColor: s.border },
      });
      node.style.setProperty('--up', s.up); node.style.setProperty('--down', s.down);
      wrap.style.color = text;
      wrap.classList.toggle('clear', s.bg === 'transparent');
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
    const point = b => (st.ctype === 'line' || st.ctype === 'area' ? { time: shown(b), value: b.close } : { time: shown(b), open: b.open, high: b.high, low: b.low, close: b.close });
    function seriesData() { return (st.ctype === 'heikin' ? heikin(bars) : bars).map(point); }
    const volPoint = b => ({ time: shown(b), value: b.volume || 0, color: b.close >= b.open ? hexA(S().up, 0.45) : hexA(S().down, 0.45) });
    function render(keepShift) {
      const range = keepShift ? chart.timeScale().getVisibleLogicalRange() : null;
      main.setData(seriesData());
      volSeries.setData(st.vol ? bars.map(volPoint) : []);
      if (range) chart.timeScale().setVisibleLogicalRange({ from: range.from + keepShift, to: range.to + keepShift });
      lastDrawn = bars.length ? bars[bars.length - 1].time : 0;
      pendFrom = null;
      updateLegend(null);
      layer.refresh();
    }

    // ----- legend -----
    function updateLegend(idx) {
      const sym = st.sym;
      const head = `<div class="t">${esc(sym.code)}<small>${esc(sym.name)} · ${esc(st.tf)} · ${esc(srcLabel(sym.src))}${sym.ex && sym.ex !== srcLabel(sym.src) ? ' · ' + esc(sym.ex) : ''}</small></div>`;
      if (!bars.length) { legend.innerHTML = head; return; }
      const i = idx == null ? bars.length - 1 : idx;
      const b = bars[i], prev = i > 0 ? bars[i - 1].close : b.open;
      const ch = b.close - prev, pc = prev ? ch / prev * 100 : 0;
      const cls = ch >= 0 ? 'up' : 'down';
      legend.innerHTML = head +
        `<div class="o"><span>O <b class="${cls}">${fmtPrice(b.open, dec)}</b></span><span>H <b class="${cls}">${fmtPrice(b.high, dec)}</b></span>` +
        `<span>L <b class="${cls}">${fmtPrice(b.low, dec)}</b></span><span>C <b class="${cls}">${fmtPrice(b.close, dec)}</b></span>` +
        `<span class="${cls}">${ch >= 0 ? '+' : ''}${fmtPrice(ch, dec)} (${fmtPct(pc)})</span>` +
        (b.volume ? `<span>Vol <b>${fmtBig(b.volume)}</b></span>` : '') + `</div>`;
    }
    chart.subscribeCrosshairMove(p => {
      if (!p || !p.time || !bars.length) { hoverIdx = null; return updateLegend(null); }
      const t = p.time - shift;
      let lo = 0, hi = bars.length - 1;
      while (lo < hi) { const m = (lo + hi + 1) >> 1; if (bars[m].time <= t) lo = m; else hi = m - 1; }
      hoverIdx = lo; updateLegend(lo);
    });

    // ----- status -----
    function setMsg(t) { msgEl.textContent = t || ''; msgEl.classList.toggle('hidden', !t); }
    function setStatus(kind, text) {
      if (kind != null) liveState = [kind, text];
      if (isActive()) renderStatus();
    }
    function statusHtml() {
      const [k, t] = liveState, sym = st.sym;
      const built = handle && handle.baseTf && handle.baseTf !== st.tf ? ` · ${st.tf} built from ${handle.baseTf}` : '';
      const pace = Perf.saver ? ` · redraw every ${Perf.drawMs(st.tf, true) / 1000}s` : '';
      return `<span>${esc(srcLabel(sym.src))} · ${esc(sym.code)}${built}</span><span>${bars.length} bars</span>` +
        `<span class="${k === 'live' ? 'live' : k === 'err' ? 'err' : ''}">${k === 'live' ? '● ' : ''}${esc(t || '')}${k === 'live' ? pace : ''}</span>` +
        `<span>${isIntraday(st.tf) ? 'Times: your local time' : 'Dates: trading day'}</span>`;
    }

    // ----- CPU saver: changes are collected and drawn at the timeframe's pace -----
    function schedule() {
      if (document.hidden) return;           // drawn when the app is shown again
      const ms = Perf.drawMs(st.tf, isActive());
      if (!ms) {
        if (!rafPending) { rafPending = true; requestAnimationFrame(() => { rafPending = false; flush(); }); }
        return;
      }
      if (timer) return;
      timer = setTimeout(() => { timer = null; flush(); }, Math.max(0, lastFlush + ms - Date.now()));
    }
    function flush() {
      if (pendFrom == null || !main || !bars.length || document.hidden) return;
      lastFlush = Date.now();
      const from = pendFrom;
      pendFrom = null;
      if (from < lastDrawn) { render(0); return; }       // an older bar changed: redraw all
      const n = bars.length;
      let i = n - 1;
      while (i > 0 && bars[i - 1].time >= from) i--;
      if (st.ctype === 'heikin') {
        const s0 = Math.max(0, i - 300), ha = heikin(bars.slice(s0));
        for (let j = i; j < n; j++) main.update(point(ha[j - s0]));
      } else for (let j = i; j < n; j++) main.update(point(bars[j]));
      if (st.vol) for (let j = i; j < n; j++) volSeries.update(volPoint(bars[j]));
      lastDrawn = bars[n - 1].time;
      if (hoverIdx == null) updateLegend(null);
      layer.refresh();
      const q = quotes[st.sym.id] || (quotes[st.sym.id] = {});
      q.price = bars[n - 1].close;
    }
    function flushNow() { clearTimeout(timer); timer = null; flush(); }
    function onLiveBar(b) {
      if (!bars.length) return;
      const last = bars[bars.length - 1];
      if (b.time < last.time) {
        let i = bars.length - 1;
        while (i >= 0 && bars[i].time > b.time) i--;
        if (i < 0 || bars[i].time !== b.time) return;
        bars[i] = b;
      } else if (b.time === last.time) bars[bars.length - 1] = b;
      else bars.push(b);
      pendFrom = pendFrom == null ? b.time : Math.min(pendFrom, b.time);
      schedule();
    }

    // ----- load -----
    async function load() {
      const my = ++gen;
      if (handle) { handle.stop(); handle = null; }
      clearTimeout(timer); timer = null; pendFrom = null;
      bars = [];
      setMsg('Loading ' + st.sym.code + ' ' + st.tf + ' from ' + srcLabel(st.sym.src) + '...');
      liveState = ['', 'Loading...']; setStatus(null);
      updateLegend(null);
      layer.setSymbol(st.sym.id);
      let h = null;
      try {
        let out;
        try { h = SessionPool.get(st.sym, st.tf, isActive); out = await h.initial(); }
        catch (e) {
          if (h) { h.stop(); h = null; }
          if (!st.sym.fallback || my !== gen) throw e;
          // TradingView failed: use the free fallback source
          const fb = st.sym.fallback;
          setMsg(`${srcLabel(st.sym.src)} failed (${e.message}); loading ${fb.code} from ${srcLabel(fb.src)}...`);
          st.sym = Object.assign({}, fb); saveStates(); if (isActive()) syncToolbar();
          layer.setSymbol(st.sym.id);
          h = SessionPool.get(st.sym, st.tf, isActive); out = await h.initial();
        }
        if (my !== gen) { h.stop(); return; }
        handle = h;
        bars = out;
        shift = isIntraday(st.tf) ? -new Date().getTimezoneOffset() * 60 : 0;
        const ps = h.info && h.info.pricescale;
        dec = ps ? Math.max(0, Math.round(Math.log10(ps))) : decimalsFor(bars[bars.length - 1].close);
        makeMain();
        chart.applyOptions({ timeScale: { timeVisible: isIntraday(st.tf), secondsVisible: false } });
        render(0);
        chart.timeScale().setVisibleLogicalRange({ from: bars.length - 150, to: bars.length + 8 });
        setMsg('');
        setStatus('', 'Loaded');
        h.start(b => { if (my === gen) onLiveBar(b); }, (k, t) => { if (my === gen) setStatus(k, t); });
      } catch (e) {
        if (h) h.stop();
        if (my !== gen) return;
        if (!main) makeMain();
        main.setData([]); volSeries.setData([]);
        setMsg('Could not load ' + st.sym.code + ' ' + st.tf + ': ' + e.message);
        setStatus('err', e.message);
      }
    }

    // older history on scroll-left
    chart.timeScale().subscribeVisibleLogicalRangeChange(async r => {
      layer.refresh();
      if (!r || !handle || !handle.more || loadingOlder || !bars.length || r.from > 30) return;
      loadingOlder = true;
      const my = gen, h = handle;
      try {
        const res = await h.older();
        if (my !== gen || !res) return;
        const out = res.slice();
        // keep live bars newer than the shared copy
        const lastT = out.length ? out[out.length - 1].time : 0;
        for (const b of bars) if (b.time > lastT) out.push(b);
        const added = out.length - bars.length;
        if (added <= 0) return;
        bars = out;
        render(added);
        setStatus(null);
      } catch (e) { /* keep what we have */ }
      finally { loadingOlder = false; }
    });

    // clicking a window makes it the one the toolbar works on
    node.addEventListener('pointerdown', () => setActive(P), true);

    const P = {
      node, idx,
      get st() { return st; },
      load, flushNow, statusHtml,
      setSym(s) { st.sym = Object.assign({}, s); saveStates(); load(); },
      setTf(k) { st.tf = k; saveStates(); load(); },
      setType(c) { st.ctype = c; saveStates(); if (bars.length) { makeMain(); render(0); } else makeMain(); },
      setVol(v) { st.vol = v; saveStates(); volSeries.setData(v ? bars.map(volPoint) : []); },
      setLog(v) {
        st.log = v; saveStates();
        chart.priceScale('right').applyOptions({ mode: v ? LightweightCharts.PriceScaleMode.Logarithmic : LightweightCharts.PriceScaleMode.Normal });
        layer.refresh();
      },
      scheme() { applyScheme(); makeMain(); if (bars.length) render(0); },
      fit() {
        if (bars.length) chart.timeScale().setVisibleLogicalRange({ from: bars.length - 150, to: bars.length + 8 });
        chart.priceScale('right').applyOptions({ autoScale: true });
      },
      onActive(on) { node.classList.toggle('active', on); if (on) { Draw.setActive(layer); flushNow(); } },
      destroy() {
        gen++;
        if (handle) handle.stop();
        clearTimeout(timer);
        layer.destroy();
        chart.remove();
        node.remove();
      },
    };
    applyScheme();
    makeMain();
    P.setLog(st.log);
    return P;
  }
  function hexA(hex, a) {
    if (!/^#[0-9a-f]{6}$/i.test(hex)) return hex;
    const n = parseInt(hex.slice(1), 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
  }

  // ================= windows / layout =================
  const curLayout = () => LAYOUTS.find(l => l.k === layoutKey);
  function sizesFor(path, n) {
    const s = (layoutSizes[layoutKey] || {})[path];
    return Array.isArray(s) && s.length === n ? s : Array(n).fill(1);
  }
  function buildNode(n, path) {
    if (typeof n === 'number') return panes[n].node;
    const box = document.createElement('div');
    box.className = 'split ' + n.d;
    const sz = sizesFor(path, n.c.length);
    n.c.forEach((c, i) => {
      if (i) {
        const sp = document.createElement('div');
        sp.className = 'splitter'; sp.dataset.path = path; sp.dataset.i = i;
        box.appendChild(sp);
      }
      const cell = document.createElement('div');
      cell.className = 'cell'; cell.style.flex = `${sz[i]} 1 0px`;
      cell.appendChild(buildNode(c, path + '.' + i));
      box.appendChild(cell);
    });
    return box;
  }
  function renderLayout() {
    const L = curLayout(), n = leaves(L.t);
    // open / close windows
    while (panes.length > n) panes.pop().destroy();
    for (let i = panes.length; i < n; i++) { const p = Pane(i); panes.push(p); p.load(); }
    el.root.innerHTML = '';
    el.root.appendChild(buildNode(L.t, 'r'));
    el.root.classList.toggle('multi', n > 1);
    if (activeIdx >= n) activeIdx = 0;
    setActive(panes[activeIdx], true);
    el.winBtn.innerHTML = `${layoutIcon(L.t)} <span>${n === 1 ? '1 window' : n + ' windows'}</span> ▾`;
    el.eqBtn.classList.toggle('hidden', n === 1);
  }
  // splitter drag
  el.root.addEventListener('pointerdown', e => {
    const sp = e.target.closest('.splitter');
    if (!sp) return;
    e.preventDefault(); e.stopPropagation();
    const box = sp.parentNode, row = box.classList.contains('row');
    const cells = [...box.children].filter(c => c.classList.contains('cell'));
    const i = +sp.dataset.i, path = sp.dataset.path;
    const sizes = cells.map(c => parseFloat(c.style.flex) || 1);
    const sum = sizes.reduce((a, b) => a + b, 0);
    const total = (row ? box.clientWidth : box.clientHeight) - (cells.length - 1) * 5;
    const start = row ? e.clientX : e.clientY, a0 = sizes[i - 1], b0 = sizes[i];
    sp.setPointerCapture(e.pointerId); sp.classList.add('on');
    const move = ev => {
      const d = ((row ? ev.clientX : ev.clientY) - start) / total * sum;
      const min = sum * 0.08;
      const a = Math.max(min, Math.min(a0 + b0 - min, a0 + d));
      sizes[i - 1] = a; sizes[i] = a0 + b0 - a;
      cells[i - 1].style.flex = `${sizes[i - 1]} 1 0px`; cells[i].style.flex = `${sizes[i]} 1 0px`;
    };
    const up = () => {
      sp.removeEventListener('pointermove', move); sp.removeEventListener('pointerup', up); sp.classList.remove('on');
      (layoutSizes[layoutKey] = layoutSizes[layoutKey] || {})[path] = sizes;
      store.set('layoutSizes', layoutSizes);
    };
    sp.addEventListener('pointermove', move); sp.addEventListener('pointerup', up);
  }, true);
  el.eqBtn.addEventListener('click', () => { delete layoutSizes[layoutKey]; store.set('layoutSizes', layoutSizes); renderLayout(); });
  el.winBtn.addEventListener('click', e => {
    e.stopPropagation();
    if (!el.winPop.classList.contains('hidden')) return el.winPop.classList.add('hidden');
    el.winPop.innerHTML = '<div class="pop-head">Chart windows</div>' + LAYOUTS.map(l =>
      `<button class="mi ${l.k === layoutKey ? 'on' : ''}" data-l="${l.k}">${layoutIcon(l.t)}<span>${l.n}</span></button>`).join('') +
      `<div class="note">More windows = more CPU. Windows you are not using refresh at half speed.</div>`;
    el.winPop.classList.remove('hidden');
  });
  el.winPop.addEventListener('pointerdown', e => e.stopPropagation());
  el.winPop.addEventListener('click', e => {
    const b = e.target.closest('[data-l]');
    if (!b) return;
    layoutKey = b.dataset.l; store.set('layout', layoutKey);
    el.winPop.classList.add('hidden');
    renderLayout();
  });

  function setActive(p, force) {
    if (!p || (p === active && !force)) return;
    const prev = active;
    active = p; activeIdx = p.idx; store.set('activePane', activeIdx);
    if (prev && prev !== p) prev.onActive(false);
    p.onActive(true);
    syncToolbar();
  }
  function renderStatus() { el.status.innerHTML = active ? active.statusHtml() : ''; }

  // ================= toolbar (works on the highlighted window) =================
  const A = () => active;
  function syncToolbar() {
    if (!active) return;
    const s = active.st.sym;
    el.input.value = '';
    el.input.placeholder = s.code + ' — ' + s.name + ' · ' + srcLabel(s.src);
    refreshStar(); renderTfBar(); renderSide(); renderStatus(); renderChartBtn();
  }

  // ----- recent / bookmarks -----
  const isBm = s => bookmarks.some(b => b.id === s.id);
  function pushRecent(s) {
    recent = [s].concat(recent.filter(r => r.id !== s.id)).slice(0, 30);
    store.set('recent', recent);
  }
  function toggleBookmark(s) {
    if (isBm(s)) bookmarks = bookmarks.filter(b => b.id !== s.id);
    else bookmarks = bookmarks.concat([s]);
    store.set('bookmarks', bookmarks);
    renderSide(); refreshStar();
  }
  function refreshStar() {
    const s = A().st.sym;
    el.star.classList.toggle('on', isBm(s));
    el.star.textContent = isBm(s) ? '★' : '☆';
    el.star.title = isBm(s) ? 'Remove bookmark' : 'Bookmark this symbol';
  }
  function rowHtml(s, listName) {
    const q = quotes[s.id];
    const cls = q && q.chg != null ? (q.chg >= 0 ? 'up' : 'down') : '';
    const cur = active && s.id === active.st.sym.id;
    const other = panes.some(p => p !== active && p.st.sym.id === s.id);
    return `<div class="row ${cur ? 'cur' : other ? 'other' : ''}" data-list="${listName}" data-id="${esc(s.id)}" title="${esc(s.name)} · ${esc(srcLabel(s.src))}">` +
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
    if (quoting || document.hidden) return;
    quoting = true;
    const all = [];
    const seen = new Set();
    for (const s of bookmarks.concat(recent.slice(0, 15))) if (!seen.has(s.id)) { seen.add(s.id); all.push(s); }
    let i = 0;
    const worker = async () => {
      while (i < all.length) {
        const s = all[i++];
        try { quotes[s.id] = Object.assign(quotes[s.id] || {}, await withTimeout(quoteOf(s), 10000)); } catch (e) { }
      }
    };
    await Promise.all([worker(), worker(), worker()]);
    quoting = false;
    renderSide();
  }

  // ----- search dropdown -----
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

  // ----- timeframe bar + settings -----
  function renderTfBar() {
    const tf = A().st.tf;
    const keys = TFS.map(t => t.k).filter(k => tfShown.includes(k) || k === tf);
    el.tfBar.innerHTML = keys.map(k => `<button data-tf="${k}" class="${k === tf ? 'active' : ''}">${k}</button>`).join('');
  }
  el.tfBar.addEventListener('click', e => {
    const b = e.target.closest('button');
    if (!b || b.dataset.tf === A().st.tf) return;
    A().setTf(b.dataset.tf); renderTfBar(); renderStatus();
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
  el.tfPop.addEventListener('pointerdown', e => e.stopPropagation());
  el.tfPop.addEventListener('change', e => {
    const k = e.target.dataset.k;
    if (!k) return;
    tfShown = e.target.checked ? [...new Set(tfShown.concat(k))] : tfShown.filter(x => x !== k);
    if (!tfShown.length) tfShown = [A().st.tf];
    store.set('tfShown', tfShown); renderTfBar();
  });
  el.tfPop.addEventListener('click', e => {
    const a = e.target.dataset.act;
    if (!a) return;
    tfShown = a === 'all' ? TFS.map(t => t.k) : DEFAULT_TF_BAR.slice();
    store.set('tfShown', tfShown); renderTfBar(); renderTfPop();
  });

  // ----- chart settings menu -----
  const CTYPES = [['candles', 'Candles'], ['bars', 'Bars'], ['hollow', 'Hollow candles'], ['heikin', 'Heikin Ashi'], ['line', 'Line'], ['area', 'Area']];
  function schemeIcon(s) {
    const bg = s.bg === 'transparent' ? 'url(#chk)' : s.bg;
    return `<svg viewBox="0 0 34 22" class="sic"><defs><pattern id="chk" width="6" height="6" patternUnits="userSpaceOnUse"><rect width="6" height="6" fill="#888"/><rect width="3" height="3" fill="#bbb"/><rect x="3" y="3" width="3" height="3" fill="#bbb"/></pattern></defs>` +
      `<rect width="34" height="22" rx="3" fill="${bg}" stroke="rgba(128,128,128,.4)"/>` +
      `<line x1="9" y1="4" x2="9" y2="18" stroke="${s.upWick}"/><rect x="6" y="7" width="6" height="8" fill="${s.upBody}" stroke="${s.upBorder}"/>` +
      `<line x1="19" y1="3" x2="19" y2="17" stroke="${s.downWick}"/><rect x="16" y="5" width="6" height="9" fill="${s.downBody}" stroke="${s.downBorder}"/>` +
      `<polyline points="24,15 27,10 30,12 33,6" fill="none" stroke="${s.line}" stroke-width="1.5"/></svg>`;
  }
  function renderChartBtn() {
    const c = CTYPES.find(x => x[0] === A().st.ctype) || CTYPES[0];
    el.chartBtn.innerHTML = `${schemeIcon(chartScheme(schemeKey))}<span>${c[1]}</span> ▾`;
  }
  function fillChartPop() {
    const st = A().st;
    el.chartPop.innerHTML = `<div class="pop-head">Chart type <span class="muted">(this window)</span></div>` +
      `<div class="types">${CTYPES.map(([k, n]) => `<button class="mi ${k === st.ctype ? 'on' : ''}" data-ct="${k}">${n}</button>`).join('')}</div>` +
      `<label class="row chkrow"><input type="checkbox" data-f="vol" ${st.vol ? 'checked' : ''}> Volume</label>` +
      `<label class="row chkrow"><input type="checkbox" data-f="log" ${st.log ? 'checked' : ''}> Log scale</label>` +
      `<div class="pop-head">Colour scheme <span class="muted">(all charts)</span></div>` +
      `<div class="schemes">${CHART_SCHEMES.map(s => `<button class="scb ${s.k === schemeKey ? 'on' : ''}" data-sc="${s.k}">${schemeIcon(s)}<span>${s.n}</span></button>`).join('')}</div>`;
  }
  el.chartBtn.addEventListener('click', e => {
    e.stopPropagation();
    if (el.chartPop.classList.contains('hidden')) { fillChartPop(); el.chartPop.classList.remove('hidden'); }
    else el.chartPop.classList.add('hidden');
  });
  el.chartPop.addEventListener('pointerdown', e => e.stopPropagation());
  el.chartPop.addEventListener('click', e => {
    e.stopPropagation();
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.ct) { A().setType(b.dataset.ct); }
    else if (b.dataset.sc) { schemeKey = b.dataset.sc; store.set('chartScheme', schemeKey); panes.forEach(p => p.scheme()); }
    fillChartPop(); renderChartBtn();
  });
  el.chartPop.addEventListener('change', e => {
    const f = e.target.dataset.f;
    if (f === 'vol') A().setVol(e.target.checked);
    else if (f === 'log') A().setLog(e.target.checked);
  });

  document.addEventListener('pointerdown', () => { el.tfPop.classList.add('hidden'); el.chartPop.classList.add('hidden'); el.winPop.classList.add('hidden'); });
  el.fit.addEventListener('click', () => A().fit());
  el.star.addEventListener('click', () => toggleBookmark(A().st.sym));

  // typing a letter anywhere on the chart page jumps to the search box
  document.addEventListener('keydown', e => {
    if (!document.getElementById('page-watch').classList.contains('active')) return;
    if (document.activeElement && /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) return;
    if (e.key.length === 1 && /[a-z0-9^]/i.test(e.key) && !e.ctrlKey && !e.altKey && !e.metaKey) { el.input.value = ''; el.input.focus(); }
  });

  // app shown again: draw what came in meanwhile
  document.addEventListener('visibilitychange', () => { if (!document.hidden) panes.forEach(p => p.flushNow()); });

  // ---------- public ----------
  function open(s) {
    const p = A();
    pushRecent(Object.assign({}, s));
    p.setSym(s);
    syncToolbar();
    withTimeout(quoteOf(s), 10000).then(q => { quotes[s.id] = Object.assign(quotes[s.id] || {}, q); renderSide(); }).catch(() => { });
  }

  function init() {
    Draw.init({ bar: $('drawBar') });
    renderLayout();
    preloadLists();
    refreshQuotes();
    setInterval(refreshQuotes, 30000);
  }
  return {
    init, open,
    onTheme() { if (schemeKey === 'clear') panes.forEach(p => p.scheme()); },
    onPerf() { panes.forEach(p => p.flushNow()); renderStatus(); },
  };
})();

function esc(s) {
  return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
