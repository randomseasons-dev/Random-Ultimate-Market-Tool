// data.js - shared helpers: HTTP / WebSocket bridge, formatting, timeframes, symbol model,
// Yahoo + VNDirect low-level calls, TradingView scanner.
'use strict';

const TAURI = window.__TAURI__;
// Android app: phone layout and touch gestures. Tablets keep the wide layout, with touch.
const IS_ANDROID = /Android/i.test(navigator.userAgent);
const IS_PHONE = IS_ANDROID && Math.min(screen.width, screen.height) < 600;
document.body.classList.toggle('touch', IS_ANDROID);
document.body.classList.toggle('phone', IS_PHONE);

// localStorage with safe fallbacks
const store = {
  get(k, d) { try { const v = localStorage.getItem('rumt.' + k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('rumt.' + k, JSON.stringify(v)); } catch (e) { } },
};

async function httpText(url, opts = {}) {
  if (TAURI) {
    return TAURI.core.invoke('http', {
      url,
      method: opts.method || 'GET',
      body: opts.body == null ? null : (typeof opts.body === 'string' ? opts.body : JSON.stringify(opts.body)),
      headers: opts.headers || null,
    });
  }
  const r = await fetch(url, { method: opts.method || 'GET', body: opts.body ? (typeof opts.body === 'string' ? opts.body : JSON.stringify(opts.body)) : undefined,
    headers: Object.assign(opts.body ? { 'Content-Type': 'application/json' } : {}, opts.headers || {}) });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  return r.text();
}
async function httpJson(url, opts) { return JSON.parse(await httpText(url, opts)); }
function withTimeout(p, ms, what) {
  return Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error((what || 'request') + ' timed out')), ms))]);
}

// WebSocket through the Rust side (lets us send an Origin header).
// Returns { send(text), close() }; onMsg(text), onClose(reason).
const WsBridge = (() => {
  const handlers = new Map();
  let ready = null;
  function init() {
    if (ready) return ready;
    ready = (async () => {
      await TAURI.event.listen('ws-msg', e => { const h = handlers.get(e.payload.id); if (h) h.onMsg(e.payload.data); });
      await TAURI.event.listen('ws-close', e => { const h = handlers.get(e.payload.id); if (h) { handlers.delete(e.payload.id); h.onClose(e.payload.reason); } });
    })();
    return ready;
  }
  async function open(url, headers, onMsg, onClose) {
    if (!TAURI) throw new Error('needs the installed app');
    await init();
    const id = await TAURI.core.invoke('ws_open', { url, headers });
    handlers.set(id, { onMsg, onClose });
    return {
      send: text => TAURI.core.invoke('ws_send', { id, text }).catch(() => { }),
      close: () => { handlers.delete(id); TAURI.core.invoke('ws_close', { id }).catch(() => { }); },
    };
  }
  return { open };
})();

// ---------- formatting ----------
function decimalsFor(p) {
  const a = Math.abs(p);
  if (!isFinite(a) || a === 0) return 2;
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
// Intraday bars keep real UTC times. Daily and longer bars are stamped with their trading
// date at 00:00 UTC (so the chart shows the right date for every exchange).
const TFS = [
  { k: '1m', s: 60 }, { k: '2m', s: 120 }, { k: '3m', s: 180 }, { k: '5m', s: 300 }, { k: '10m', s: 600 },
  { k: '15m', s: 900 }, { k: '30m', s: 1800 }, { k: '45m', s: 2700 },
  { k: '1h', s: 3600 }, { k: '2h', s: 7200 }, { k: '3h', s: 10800 }, { k: '4h', s: 14400 }, { k: '6h', s: 21600 },
  { k: '8h', s: 28800 }, { k: '12h', s: 43200 },
  { k: '1D', s: 86400 }, { k: '3D', s: 259200 }, { k: '1W', s: 604800 }, { k: '1M', s: 2592000 },
];
const DEFAULT_TF_BAR = ['1m', '5m', '15m', '30m', '1h', '4h', '1D', '1W', '1M'];
const tfSec = k => (TFS.find(t => t.k === k) || TFS[0]).s;
const isIntraday = k => tfSec(k) < 86400;

// Trading date of a timestamp, as 00:00 UTC of that date. off = exchange UTC offset (s).
// +12 h moves session starts such as 17:00 New York (forex) or 09:30 to the right day.
function tradingDate(t, off) { return Math.floor((t + off + 43200) / 86400) * 86400; }

function bucketStart(t, k) {
  const s = tfSec(k);
  if (s < 86400) return Math.floor(t / s) * s;
  const day = Math.floor(t / 86400);
  if (k === '1D') return day * 86400;
  if (k === '3D') return Math.floor(day / 3) * 3 * 86400;
  if (k === '1W') return (day - ((day + 3) % 7)) * 86400;           // Monday
  const d = new Date(t * 1000);
  return Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) / 1000;     // 1M
}

// Merge bars into tf buckets (bars sorted by time).
function aggregate(bars, k) {
  const out = [];
  let cur = null;
  for (const b of bars) {
    const key = bucketStart(b.time, k);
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

// Sort, drop bad rows and duplicates (the later row wins).
function cleanBars(bars) {
  bars = bars.filter(b => b && isFinite(b.time) && isFinite(b.open) && isFinite(b.high) && isFinite(b.low) && isFinite(b.close));
  bars.sort((a, b) => a.time - b.time);
  const out = [];
  for (const b of bars) {
    if (out.length && out[out.length - 1].time === b.time) out[out.length - 1] = b; else out.push(b);
  }
  return out;
}

// ---------- CPU saver ----------
// Higher timeframes redraw and poll less often. Hidden / minimised app: no redraws, no polls.
const Perf = {
  saver: store.get('cpuSaver', true),
  setSaver(v) { this.saver = !!v; store.set('cpuSaver', this.saver); },
  // ms between chart redraws (and REST polls) for a timeframe, per the user's rates
  rate(k) {
    const s = tfSec(k);
    return s <= 60 ? 1000 : s <= 900 ? 5000 : s <= 14400 ? 10000 : 60000;
  },
  drawMs(k, active) { return this.saver ? this.rate(k) * (active ? 1 : 2) : 0; },
  pollMs(k, active, src) {
    if (!this.saver) return (src.poll || 2000) * (isIntraday(k) ? 1 : 3);
    return Math.max(this.rate(k) * (active ? 1 : 2), src.poll || 0);
  },
};

// UTC offset (seconds) of an IANA time zone right now.
function tzOffset(tz) {
  try {
    const d = new Date();
    const p = {};
    for (const x of new Intl.DateTimeFormat('en-US', { timeZone: tz, hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric', minute: 'numeric', second: 'numeric' }).formatToParts(d)) p[x.type] = +x.value;
    const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
    return Math.round((asUtc - d.getTime()) / 60000) * 60;
  } catch (e) { return 0; }
}

// ---------- symbol model ----------
// { id: '<src>:<code>', src, code, name, ex, fallback? }
function mkSym(src, code, name, ex) { return { id: src + ':' + code, src, code, name: name || code, ex: ex || '' }; }

const VN_INDICES = [
  ['VNINDEX', 'VN-Index (HOSE)'], ['VN30', 'VN30 Index'], ['HNX', 'HNX-Index'], ['HNX30', 'HNX30 Index'], ['UPCOM', 'UPCoM Index'],
];

// ---------- Yahoo ----------
const YH = 'https://query1.finance.yahoo.com';
function parseYahoo(j) {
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
    bars.push({ time: t[i], open: o, high: h, low: l, close: c, volume: q.volume[i] || 0 });
  }
  return { bars, meta: r.meta };
}
async function yahooChart(code, interval, range) {
  return parseYahoo(await httpJson(`${YH}/v8/finance/chart/${encodeURIComponent(code)}?interval=${interval}&range=${range}&includePrePost=false`));
}

// ---------- VNDirect ----------
const VND = 'https://dchart-api.vndirect.com.vn/dchart/history';
async function vndHistory(code, res, from, to) {
  const j = await httpJson(`${VND}?resolution=${res}&symbol=${encodeURIComponent(code)}&from=${from}&to=${to}`);
  if (j.s && j.s !== 'ok' && j.s !== 'no_data') throw new Error(j.errmsg || j.s);
  const bars = [];
  const t = j.t || [];
  for (let i = 0; i < t.length; i++) bars.push({ time: t[i], open: +j.o[i], high: +j.h[i], low: +j.l[i], close: +j.c[i], volume: +(j.v ? j.v[i] : 0) || 0 });
  return bars;
}

// ---------- TradingView scanner (Market Analysis) ----------
async function tvScan(market, payload) {
  return httpJson(`https://scanner.tradingview.com/${market}/scan`, { method: 'POST', body: payload });
}
