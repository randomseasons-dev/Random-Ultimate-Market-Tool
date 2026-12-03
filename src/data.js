// data.js - market data sources: Binance (crypto), Yahoo Finance (forex / world stocks),
// VNDirect (Vietnam: VNINDEX, HOSE / HNX / UPCOM), TradingView scanner (market analysis).
'use strict';

const TAURI = window.__TAURI__;

async function httpText(url, opts = {}) {
  if (TAURI) {
    return TAURI.core.invoke('http', {
      url,
      method: opts.method || 'GET',
      body: opts.body == null ? null : (typeof opts.body === 'string' ? opts.body : JSON.stringify(opts.body)),
      headers: opts.headers || null,
    });
  }
  const r = await fetch(url, { method: opts.method || 'GET', body: opts.body ? JSON.stringify(opts.body) : undefined,
    headers: opts.body ? { 'Content-Type': 'application/json' } : undefined });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.text();
}
async function httpJson(url, opts) { return JSON.parse(await httpText(url, opts)); }

// ---------- formatting ----------
function decimalsFor(p) {
  const a = Math.abs(p);
  if (!isFinite(a) || a === 0) return 2;
  if (a >= 1000) return 2;
  if (a >= 10) return 2;
  if (a >= 1) return 4;
  if (a >= 0.01) return 5;
  if (a >= 0.0001) return 7;
  return 9;
}
function fmtPrice(p, dec) {
  if (p == null || !isFinite(p)) return '-';
  const d = dec != null ? dec : decimalsFor(p);
  return Number(p).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
}
function fmtBig(v) {
  if (v == null || !isFinite(v)) return '-';
  const a = Math.abs(v);
  if (a >= 1e12) return (v / 1e12).toFixed(2) + 'T';
  if (a >= 1e9) return (v / 1e9).toFixed(2) + 'B';
  if (a >= 1e6) return (v / 1e6).toFixed(2) + 'M';
  if (a >= 1e3) return (v / 1e3).toFixed(2) + 'K';
  return Number(v).toFixed(a < 10 ? 2 : 0);
}
function fmtPct(v, plus = true) {
  if (v == null || !isFinite(v)) return '-';
  return (plus && v > 0 ? '+' : '') + v.toFixed(2) + '%';
}
function fmtNum(v, d = 2) {
  if (v == null || !isFinite(v)) return '-';
  return Number(v).toLocaleString('en-US', { minimumFractionDigits: d, maximumFractionDigits: d });
}

// ---------- timeframes ----------
const TFS = [
  { k: '1m', s: 60 }, { k: '5m', s: 300 }, { k: '15m', s: 900 }, { k: '30m', s: 1800 },
  { k: '1h', s: 3600 }, { k: '4h', s: 14400 }, { k: '1D', s: 86400 }, { k: '1W', s: 604800 }, { k: '1M', s: 2592000 },
];
const tfSec = k => (TFS.find(t => t.k === k) || TFS[0]).s;
const isIntraday = k => tfSec(k) < 86400;

// Merge 1h bars into 4h buckets (bucket by exchange-local time).
function aggregate(bars, sec, offset) {
  const out = [];
  let cur = null;
  for (const b of bars) {
    const key = Math.floor((b.time + offset) / sec) * sec - offset;
    if (!cur || cur.time !== key) {
      cur = { time: key, open: b.open, high: b.high, low: b.low, close: b.close, volume: b.volume || 0 };
      out.push(cur);
    } else {
      cur.high = Math.max(cur.high, b.high); cur.low = Math.min(cur.low, b.low);
      cur.close = b.close; cur.volume += b.volume || 0;
    }
  }
  return out;
}

// ---------- symbol model ----------
// { id: 'binance:BTCUSDT', src: 'binance'|'yahoo'|'vnd', code, name, ex }
function mkSym(src, code, name, ex) { return { id: src + ':' + code, src, code, name: name || code, ex: ex || '' }; }
const SRC_LABEL = { binance: 'Binance', yahoo: 'Yahoo', vnd: 'Vietnam' };

const VN_INDICES = [
  ['VNINDEX', 'VN-Index (HOSE)'], ['VN30', 'VN30 Index'], ['HNX', 'HNX-Index'], ['HNX30', 'HNX30 Index'], ['UPCOM', 'UPCoM Index'],
];

// ---------- Binance ----------
const BN = 'https://api.binance.com';
const BN_INT = { '1m': '1m', '5m': '5m', '15m': '15m', '30m': '30m', '1h': '1h', '4h': '4h', '1D': '1d', '1W': '1w', '1M': '1M' };
const BN_QUOTES = ['FDUSD', 'USDT', 'USDC', 'TUSD', 'BUSD', 'BTC', 'ETH', 'BNB', 'EUR', 'TRY', 'BRL', 'JPY', 'DAI', 'XRP', 'SOL'];
let bnSymbols = null;
async function binanceSymbols() {
  if (bnSymbols) return bnSymbols;
  try {
    const list = await httpJson(BN + '/api/v3/ticker/price');
    bnSymbols = new Set(list.map(x => x.symbol));
  } catch (e) { bnSymbols = new Set(); }
  return bnSymbols;
}
function bnPairName(code) {
  for (const q of BN_QUOTES) if (code.endsWith(q) && code.length > q.length) return code.slice(0, -q.length) + '/' + q;
  return code;
}
function parseBn(k) {
  return { time: Math.floor(k[0] / 1000), open: +k[1], high: +k[2], low: +k[3], close: +k[4], volume: +k[5] };
}

// ---------- Yahoo ----------
const YH = 'https://query1.finance.yahoo.com';
const YH_INT = {
  '1m': ['1m', '7d', '1d'], '5m': ['5m', '60d', '1d'], '15m': ['15m', '60d', '5d'], '30m': ['30m', '60d', '5d'],
  '1h': ['60m', '730d', '5d'], '4h': ['60m', '730d', '5d'], '1D': ['1d', '10y', '1mo'], '1W': ['1wk', 'max', '1y'], '1M': ['1mo', 'max', '5y'],
};
// Yahoo stamps the running D/W/M bar with the current time; snap it to its period start.
function snapTime(t, tf, off) {
  if (tf !== '1D' && tf !== '1W' && tf !== '1M') return t;
  const d = new Date((t + off) * 1000);
  let u;
  if (tf === '1M') u = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1);
  else {
    u = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());
    if (tf === '1W') u -= ((d.getUTCDay() + 6) % 7) * 86400000;
  }
  return u / 1000 - off;
}
function parseYahoo(j, tf) {
  const r = j && j.chart && j.chart.result && j.chart.result[0];
  if (!r) {
    const e = j && j.chart && j.chart.error;
    throw new Error(e ? (e.description || e.code) : 'no data');
  }
  const t = r.timestamp || [], q = (r.indicators.quote || [])[0] || {};
  const bars = [];
  for (let i = 0; i < t.length; i++) {
    const o = q.open[i], h = q.high[i], l = q.low[i], c = q.close[i];
    if (o == null || h == null || l == null || c == null) continue;
    const time = snapTime(t[i], tf, r.meta.gmtoffset || 0);
    if (bars.length && bars[bars.length - 1].time >= time) { bars[bars.length - 1] = { time, open: o, high: h, low: l, close: c, volume: q.volume[i] || 0 }; continue; }
    bars.push({ time, open: o, high: h, low: l, close: c, volume: q.volume[i] || 0 });
  }
  return { bars, meta: r.meta };
}
async function yahooChart(code, interval, range, tf) {
  return parseYahoo(await httpJson(`${YH}/v8/finance/chart/${encodeURIComponent(code)}?interval=${interval}&range=${range}&includePrePost=false`), tf);
}

// ---------- VNDirect ----------
const VND = 'https://dchart-api.vndirect.com.vn/dchart/history';
const VND_RES = { '1m': ['1', 7], '5m': ['5', 40], '15m': ['15', 120], '30m': ['30', 240], '1h': ['60', 540], '4h': ['60', 540], '1D': ['D', 5500], '1W': ['W', 9000], '1M': ['M', 9000] };
async function vndHistory(code, res, from, to) {
  const j = await httpJson(`${VND}?resolution=${res}&symbol=${encodeURIComponent(code)}&from=${from}&to=${to}`);
  if (j.s && j.s !== 'ok' && j.s !== 'no_data') throw new Error(j.errmsg || j.s);
  const bars = [];
  const t = j.t || [];
  for (let i = 0; i < t.length; i++) {
    if (bars.length && bars[bars.length - 1].time >= t[i]) continue;
    bars.push({ time: t[i], open: +j.o[i], high: +j.h[i], low: +j.l[i], close: +j.c[i], volume: +(j.v ? j.v[i] : 0) || 0 });
  }
  return bars;
}

// ---------- unified: history ----------
// returns { bars, offset (seconds to add for exchange-local display), more (can load older) }
async function loadBars(sym, tf, before) {
  if (sym.src === 'binance') {
    let url = `${BN}/api/v3/klines?symbol=${sym.code}&interval=${BN_INT[tf]}&limit=1000`;
    if (before) url += `&endTime=${before * 1000 - 1}`;
    const k = await httpJson(url);
    return { bars: k.map(parseBn), offset: -new Date().getTimezoneOffset() * 60, more: k.length >= 1000 };
  }
  if (sym.src === 'yahoo') {
    if (before) return { bars: [], offset: 0, more: false };
    const [iv, range] = YH_INT[tf];
    const { bars, meta } = await yahooChart(sym.code, iv, range, tf);
    const offset = meta.gmtoffset || 0;
    return { bars: tf === '4h' ? aggregate(bars, 14400, offset) : bars, offset, more: false, meta };
  }
  if (sym.src === 'vnd') {
    const [res, days] = VND_RES[tf];
    const to = before ? before - 1 : Math.floor(Date.now() / 1000) + 3600;
    const from = to - days * 86400;
    let bars = await vndHistory(sym.code, res, from, to);
    if (tf === '4h') bars = aggregate(bars, 14400, 25200);
    return { bars, offset: 25200, more: bars.length > 0 && res !== 'M' };
  }
  throw new Error('unknown source');
}

// ---------- unified: live updates ----------
// onBar(bar) for each new / changed bar (UTC seconds). Returns a stop() function.
function liveFeed(sym, tf, lastTime, onBar, onState) {
  let stopped = false, ws = null, timer = null;
  if (sym.src === 'binance') {
    const open = () => {
      if (stopped) return;
      ws = new WebSocket(`wss://stream.binance.com:9443/ws/${sym.code.toLowerCase()}@kline_${BN_INT[tf]}`);
      ws.onopen = () => onState('live', 'Live (websocket)');
      ws.onmessage = ev => {
        try {
          const k = JSON.parse(ev.data).k;
          onBar({ time: Math.floor(k.t / 1000), open: +k.o, high: +k.h, low: +k.l, close: +k.c, volume: +k.v });
        } catch (e) { /* ignore */ }
      };
      ws.onclose = () => { if (!stopped) { onState('err', 'Reconnecting...'); setTimeout(open, 3000); } };
      ws.onerror = () => { try { ws.close(); } catch (e) { } };
    };
    open();
    return () => { stopped = true; if (ws) try { ws.close(); } catch (e) { } };
  }
  // Polling (Yahoo / VNDirect): every 5 s intraday, 15 s for D/W/M.
  const every = isIntraday(tf) ? 5000 : 15000;
  const tick = async () => {
    if (stopped) return;
    try {
      let bars;
      if (sym.src === 'yahoo') {
        const [iv, , pr] = YH_INT[tf];
        const r = await yahooChart(sym.code, iv, pr, tf);
        bars = tf === '4h' ? aggregate(r.bars, 14400, r.meta.gmtoffset || 0) : r.bars;
      } else {
        const [res] = VND_RES[tf];
        const now = Math.floor(Date.now() / 1000);
        const span = Math.max(tfSec(tf) * 6, 86400 * 4);
        bars = await vndHistory(sym.code, res, now - span, now + 3600);
        if (tf === '4h') bars = aggregate(bars, 14400, 25200);
      }
      if (stopped) return;
      for (const b of bars) if (b.time >= lastTime()) onBar(b);
      onState('live', `Live (refresh ${every / 1000}s)`);
    } catch (e) {
      if (!stopped) onState('err', 'Update failed: ' + e.message);
    }
    if (!stopped) timer = setTimeout(tick, every);
  };
  timer = setTimeout(tick, every);
  return () => { stopped = true; clearTimeout(timer); };
}

// ---------- quotes (sidebar lists) ----------
async function quoteOf(sym) {
  if (sym.src === 'binance') {
    const j = await httpJson(`${BN}/api/v3/ticker/24hr?symbol=${sym.code}`);
    return { price: +j.lastPrice, chg: +j.priceChangePercent };
  }
  if (sym.src === 'yahoo') {
    const { meta } = await yahooChart(sym.code, '1d', '5d');
    const p = meta.regularMarketPrice, pc = meta.chartPreviousClose || meta.previousClose;
    return { price: p, chg: pc ? (p / pc - 1) * 100 : null };
  }
  const now = Math.floor(Date.now() / 1000);
  const b = await vndHistory(sym.code, 'D', now - 86400 * 12, now + 3600);
  if (!b.length) throw new Error('no data');
  const l = b[b.length - 1], p = b.length > 1 ? b[b.length - 2].close : l.open;
  return { price: l.close, chg: p ? (l.close / p - 1) * 100 : null };
}

// ---------- search ----------
async function searchSymbols(q) {
  q = q.trim();
  if (!q) return [];
  const Q = q.toUpperCase().replace(/[\s\/\-_]/g, '');
  const out = [];
  const seen = new Set();
  const add = s => { if (!seen.has(s.id)) { seen.add(s.id); out.push(s); } };

  // Vietnam indices + a direct VN ticker guess
  for (const [c, n] of VN_INDICES) if (c.startsWith(Q) || (Q.length >= 2 && n.toUpperCase().includes(Q))) add(mkSym('vnd', c, n, 'Vietnam'));

  // Binance pairs
  const bn = await binanceSymbols();
  const bnHits = [];
  for (const s of bn) if (s.startsWith(Q)) bnHits.push(s);
  const qi = s => { const q = bnPairName(s).split('/')[1] || ''; const i = ['USDT', 'USDC', 'FDUSD'].indexOf(q); return i < 0 ? 5 : i; };
  const rank = s => (bnPairName(s).split('/')[0] === Q ? 0 : 1) * 1000 + qi(s) * 100 + s.length;
  bnHits.sort((a, b) => rank(a) - rank(b));
  for (const s of bnHits.slice(0, 8)) add(mkSym('binance', s, bnPairName(s), 'Binance'));

  // Yahoo (forex, stocks, indices, futures)
  try {
    const j = await httpJson(`${YH}/v1/finance/search?q=${encodeURIComponent(q)}&quotesCount=14&newsCount=0&listsCount=0`);
    for (const r of (j.quotes || [])) {
      if (!r.symbol) continue;
      const nm = r.shortname || r.longname || r.symbol;
      if (/\.VN$/.test(r.symbol)) {
        const code = r.symbol.replace(/\.VN$/, '').replace(/^\^/, '');
        add(mkSym('vnd', code, nm, 'Vietnam ' + (r.exchDisp || '')));
      } else {
        add(mkSym('yahoo', r.symbol, nm, (r.exchDisp || r.exchange || '') + (r.typeDisp ? ' · ' + r.typeDisp : '')));
      }
    }
  } catch (e) { /* offline yahoo: ignore */ }

  if (/^[A-Z0-9]{3}$/.test(Q)) add(mkSym('vnd', Q, Q + ' (Vietnam stock)', 'Vietnam'));
  return out;
}

// ---------- TradingView scanner symbol -> chart symbol ----------
async function chartSymFromScanner(tvSym, name, desc, group) {
  const [ex, tk] = tvSym.split(':');
  if (group === 'crypto') {
    const base = name.replace(/USD$/, '');
    const bn = await binanceSymbols();
    for (const q of ['USDT', 'FDUSD', 'USDC']) if (bn.has(base + q)) return mkSym('binance', base + q, desc + ' · ' + base + '/' + q, 'Binance');
    return mkSym('yahoo', base + '-USD', desc, 'Yahoo crypto');
  }
  if (group === 'forex') {
    if (tk === 'XAUUSD') return mkSym('yahoo', 'GC=F', 'Gold futures (COMEX) for XAUUSD', 'COMEX');
    if (tk === 'XAGUSD') return mkSym('yahoo', 'SI=F', 'Silver futures (COMEX) for XAGUSD', 'COMEX');
    return mkSym('yahoo', tk + '=X', desc, 'Forex');
  }
  switch (ex) {
    case 'HOSE': case 'HNX': case 'UPCOM': return mkSym('vnd', tk, desc, 'Vietnam ' + ex);
    case 'TSE': return mkSym('yahoo', tk + '.T', desc, 'Tokyo');
    case 'SSE': return mkSym('yahoo', tk + '.SS', desc, 'Shanghai');
    case 'SZSE': return mkSym('yahoo', tk + '.SZ', desc, 'Shenzhen');
    case 'HKEX': return mkSym('yahoo', tk.padStart(4, '0') + '.HK', desc, 'Hong Kong');
    case 'KRX': return Object.assign(mkSym('yahoo', tk + '.KS', desc, 'Korea'), { alt: tk + '.KQ' });
    case 'NSE': return mkSym('yahoo', tk + '.NS', desc, 'India NSE');
    case 'LSE': return mkSym('yahoo', tk.replace(/\.$/, '') + '.L', desc, 'London');
    case 'XETR': return mkSym('yahoo', tk + '.DE', desc, 'Xetra');
    default: return mkSym('yahoo', tk.replace(/\./g, '-'), desc, ex);
  }
}

// ---------- TradingView scanner ----------
async function tvScan(market, payload) {
  return httpJson(`https://scanner.tradingview.com/${market}/scan`, { method: 'POST', body: payload });
}
