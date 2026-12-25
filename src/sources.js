// sources.js - every chart data source behind one interface.
//   TradingView (live broker / exchange feeds), 15 crypto exchange markets, Yahoo, VNDirect.
// A source gives "base" bars for its native timeframes; ChartSession builds any other timeframe
// (2m, 3h, 3D ...) from the largest native one that fits.
'use strict';

const QUOTES = ['FDUSD', 'USDT', 'USDC', 'TUSD', 'BUSD', 'USD1', 'USD', 'EUR', 'GBP', 'TRY', 'BRL', 'JPY', 'DAI', 'BTC', 'ETH', 'BNB', 'XBT', 'SOL'];
function pairName(code) {
  if (/[\/_\-]/.test(code)) return code.replace(/-SWAP$/, '').replace(/[_\-]/g, '/');
  for (const q of QUOTES) if (code.endsWith(q) && code.length > q.length) return code.slice(0, -q.length) + '/' + q;
  return code;
}
const nowSec = () => Math.floor(Date.now() / 1000);
const num = x => +x;

// ---------- crypto exchanges (REST candles + symbol lists) ----------
// candles(code, k, before, small) -> { bars (UTC s, any order), more }
//   before: only bars older than this time (paging); small: just the last few bars (live polling)
function binanceSrc(key, label, api, ws, listUrl) {
  const iv = { '1m': '1m', '3m': '3m', '5m': '5m', '15m': '15m', '30m': '30m', '1h': '1h', '2h': '2h', '4h': '4h', '6h': '6h', '8h': '8h', '12h': '12h', '1D': '1d', '3D': '3d', '1W': '1w', '1M': '1M' };
  return {
    key, label, crypto: true, tfs: Object.keys(iv),
    async candles(code, k, before, small) {
      const lim = small ? 3 : 1000;
      let u = `${api}/klines?symbol=${code}&interval=${iv[k]}&limit=${lim}`;
      if (before) u += `&endTime=${before * 1000 - 1}`;
      const a = await httpJson(u);
      return { bars: a.map(x => ({ time: x[0] / 1000, open: +x[1], high: +x[2], low: +x[3], close: +x[4], volume: +x[5] })), more: a.length >= lim };
    },
    // real-time websocket
    live(code, k, onBars, onState) {
      let stopped = false, sock = null;
      const open = () => {
        if (stopped) return;
        sock = new WebSocket(`${ws}/${code.toLowerCase()}@kline_${iv[k]}`);
        sock.onopen = () => onState('live', 'Live (websocket)');
        sock.onmessage = ev => {
          try { const x = JSON.parse(ev.data).k; onBars([{ time: x.t / 1000, open: +x.o, high: +x.h, low: +x.l, close: +x.c, volume: +x.v }]); } catch (e) { }
        };
        sock.onclose = () => { if (!stopped) { onState('err', 'Reconnecting...'); setTimeout(open, 3000); } };
        sock.onerror = () => { try { sock.close(); } catch (e) { } };
      };
      open();
      return () => { stopped = true; if (sock) try { sock.close(); } catch (e) { } };
    },
    async list() { return (await httpJson(listUrl)).map(x => x.symbol); },
  };
}

function bybitSrc(key, label, cat) {
  const iv = { '1m': '1', '3m': '3', '5m': '5', '15m': '15', '30m': '30', '1h': '60', '2h': '120', '4h': '240', '6h': '360', '12h': '720', '1D': 'D', '1W': 'W', '1M': 'M' };
  return {
    key, label, crypto: true, tfs: Object.keys(iv),
    async candles(code, k, before, small) {
      const lim = small ? 3 : 1000;
      let u = `https://api.bybit.com/v5/market/kline?category=${cat}&symbol=${code}&interval=${iv[k]}&limit=${lim}`;
      if (before) u += `&end=${before * 1000 - 1}`;
      const j = await httpJson(u);
      if (j.retCode) throw new Error(j.retMsg);
      const a = j.result.list || [];
      return { bars: a.map(x => ({ time: x[0] / 1000, open: +x[1], high: +x[2], low: +x[3], close: +x[4], volume: +x[5] })), more: a.length >= lim };
    },
    async list() { const j = await httpJson(`https://api.bybit.com/v5/market/tickers?category=${cat}`); return j.result.list.map(x => x.symbol); },
  };
}

function okxSrc(key, label, instType) {
  const iv = { '1m': '1m', '3m': '3m', '5m': '5m', '15m': '15m', '30m': '30m', '1h': '1H', '2h': '2H', '4h': '4H', '6h': '6Hutc', '12h': '12Hutc', '1D': '1Dutc', '3D': '3Dutc', '1W': '1Wutc', '1M': '1Mutc' };
  return {
    key, label, crypto: true, tfs: Object.keys(iv),
    async candles(code, k, before, small) {
      const u = before
        ? `https://www.okx.com/api/v5/market/history-candles?instId=${code}&bar=${iv[k]}&limit=100&after=${before * 1000}`
        : `https://www.okx.com/api/v5/market/candles?instId=${code}&bar=${iv[k]}&limit=${small ? 3 : 300}`;
      const j = await httpJson(u);
      if (j.code !== '0') throw new Error(j.msg || 'OKX error');
      return { bars: j.data.map(x => ({ time: x[0] / 1000, open: +x[1], high: +x[2], low: +x[3], close: +x[4], volume: +x[5] })), more: j.data.length > 0 };
    },
    async list() { const j = await httpJson(`https://www.okx.com/api/v5/market/tickers?instType=${instType}`); return j.data.map(x => x.instId); },
  };
}

function bitgetSrc(key, label, futures) {
  const iv = futures
    ? { '1m': '1m', '3m': '3m', '5m': '5m', '15m': '15m', '30m': '30m', '1h': '1H', '4h': '4H', '6h': '6H', '12h': '12H', '1D': '1D', '1W': '1W', '1M': '1M' }
    : { '1m': '1min', '3m': '3min', '5m': '5min', '15m': '15min', '30m': '30min', '1h': '1h', '4h': '4h', '6h': '6h', '12h': '12h', '1D': '1day', '1W': '1week', '1M': '1M' };
  return {
    key, label, crypto: true, tfs: Object.keys(iv),
    async candles(code, k, before, small) {
      const lim = small ? 3 : 1000;
      const base = futures ? 'https://api.bitget.com/api/v2/mix/market/' : 'https://api.bitget.com/api/v2/spot/market/';
      let u = `${base}${before ? 'history-candles' : 'candles'}?symbol=${code}&granularity=${iv[k]}&limit=${before ? 200 : lim}` + (futures ? '&productType=USDT-FUTURES' : '');
      if (before) u += `&endTime=${before * 1000 - 1}`;
      const j = await httpJson(u);
      if (j.code !== '00000') throw new Error(j.msg || 'Bitget error');
      return { bars: j.data.map(x => ({ time: x[0] / 1000, open: +x[1], high: +x[2], low: +x[3], close: +x[4], volume: +x[5] })), more: j.data.length > 0 };
    },
    async list() {
      const j = await httpJson(futures ? 'https://api.bitget.com/api/v2/mix/market/tickers?productType=USDT-FUTURES' : 'https://api.bitget.com/api/v2/spot/market/tickers');
      return j.data.map(x => x.symbol);
    },
  };
}

function gateSrc(key, label, futures) {
  const iv = { '1m': '1m', '5m': '5m', '15m': '15m', '30m': '30m', '1h': '1h', '4h': '4h', '8h': '8h', '1D': '1d', '1W': '7d' };
  if (!futures) iv['1M'] = '30d';
  return {
    key, label, crypto: true, tfs: Object.keys(iv),
    async candles(code, k, before, small) {
      const lim = small ? 3 : 1000;
      let u = futures
        ? `https://api.gateio.ws/api/v4/futures/usdt/candlesticks?contract=${code}&interval=${iv[k]}`
        : `https://api.gateio.ws/api/v4/spot/candlesticks?currency_pair=${code}&interval=${iv[k]}`;
      if (before) { const to = before - 1; u += `&from=${to - (lim - 1) * tfSec(k)}&to=${to}`; } else u += `&limit=${lim}`;
      const a = await httpJson(u);
      const bars = futures
        ? a.map(x => ({ time: +x.t, open: +x.o, high: +x.h, low: +x.l, close: +x.c, volume: +x.v }))
        : a.map(x => ({ time: +x[0], open: +x[5], high: +x[3], low: +x[4], close: +x[2], volume: +x[6] }));
      return { bars, more: a.length > 0 };
    },
    async list() {
      if (futures) return (await httpJson('https://api.gateio.ws/api/v4/futures/usdt/tickers')).map(x => x.contract);
      return (await httpJson('https://api.gateio.ws/api/v4/spot/tickers')).map(x => x.currency_pair);
    },
  };
}

function mexcSrc() {
  const iv = { '1m': 'Min1', '5m': 'Min5', '15m': 'Min15', '30m': 'Min30', '1h': 'Min60', '4h': 'Hour4', '8h': 'Hour8', '1D': 'Day1', '1W': 'Week1', '1M': 'Month1' };
  return {
    key: 'mexcf', label: 'MEXC Futures', crypto: true, tfs: Object.keys(iv),
    async candles(code, k, before, small) {
      const end = before ? before - 1 : nowSec() + 60;
      const start = end - (small ? 3 : 1000) * tfSec(k);
      const j = await httpJson(`https://contract.mexc.com/api/v1/contract/kline/${code}?interval=${iv[k]}&start=${start}&end=${end}`);
      if (!j.success) throw new Error(j.message || 'MEXC error');
      const d = j.data, bars = [];
      for (let i = 0; i < (d.time || []).length; i++) bars.push({ time: d.time[i], open: d.open[i], high: d.high[i], low: d.low[i], close: d.close[i], volume: d.vol[i] });
      return { bars, more: bars.length > 0 };
    },
    async list() { return (await httpJson('https://contract.mexc.com/api/v1/contract/ticker')).data.map(x => x.symbol); },
  };
}

function kucoinSrc() {
  const iv = { '1m': 1, '5m': 5, '15m': 15, '30m': 30, '1h': 60, '2h': 120, '4h': 240, '8h': 480, '12h': 720, '1D': 1440, '1W': 10080 };
  return {
    key: 'kucoinf', label: 'KuCoin Futures', crypto: true, tfs: Object.keys(iv),
    async candles(code, k, before, small) {
      const to = before ? before - 1 : nowSec() + 60;
      const from = to - (small ? 3 : 199) * tfSec(k);
      const j = await httpJson(`https://api-futures.kucoin.com/api/v1/kline/query?symbol=${code}&granularity=${iv[k]}&from=${from * 1000}&to=${to * 1000}`);
      if (j.code !== '200000') throw new Error(j.msg || 'KuCoin error');
      return { bars: j.data.map(x => ({ time: x[0] / 1000, open: +x[1], high: +x[2], low: +x[3], close: +x[4], volume: +x[5] })), more: j.data.length > 0 };
    },
    async list() { return (await httpJson('https://api-futures.kucoin.com/api/v1/contracts/active')).data.map(x => x.symbol); },
  };
}

function krakenSrc() {
  const iv = { '1m': 1, '5m': 5, '15m': 15, '30m': 30, '1h': 60, '4h': 240, '1D': 1440, '1W': 10080 };
  return {
    key: 'kraken', label: 'Kraken', crypto: true, tfs: Object.keys(iv),
    async candles(code, k, before, small) {
      if (before) return { bars: [], more: false };
      let u = `https://api.kraken.com/0/public/OHLC?pair=${code}&interval=${iv[k]}`;
      if (small) u += `&since=${nowSec() - 3 * tfSec(k)}`;
      const j = await httpJson(u);
      if (j.error && j.error.length) throw new Error(j.error.join(', '));
      const key = Object.keys(j.result).find(x => x !== 'last');
      return { bars: j.result[key].map(x => ({ time: +x[0], open: +x[1], high: +x[2], low: +x[3], close: +x[4], volume: +x[6] })), more: false };
    },
    async list() { const j = await httpJson('https://api.kraken.com/0/public/AssetPairs'); return Object.values(j.result).map(x => x.altname); },
  };
}

function coinbaseSrc() {
  const iv = { '1m': 60, '5m': 300, '15m': 900, '1h': 3600, '6h': 21600, '1D': 86400 };
  const iso = t => new Date(t * 1000).toISOString();
  return {
    key: 'coinbase', label: 'Coinbase', crypto: true, tfs: Object.keys(iv),
    async candles(code, k, before, small) {
      const end = before ? before - 1 : nowSec() + 60;
      const start = end - (small ? 3 : 300) * iv[k];
      const a = await httpJson(`https://api.exchange.coinbase.com/products/${code}/candles?granularity=${iv[k]}&start=${iso(start)}&end=${iso(end)}`);
      if (!Array.isArray(a)) throw new Error(a.message || 'Coinbase error');
      return { bars: a.map(x => ({ time: x[0], low: x[1], high: x[2], open: x[3], close: x[4], volume: x[5] })), more: a.length > 0 };
    },
    async list() { return (await httpJson('https://api.exchange.coinbase.com/products')).filter(x => x.status === 'online').map(x => x.id); },
  };
}

function hyperSrc() {
  const iv = { '1m': '1m', '3m': '3m', '5m': '5m', '15m': '15m', '30m': '30m', '1h': '1h', '2h': '2h', '4h': '4h', '8h': '8h', '12h': '12h', '1D': '1d', '3D': '3d', '1W': '1w', '1M': '1M' };
  const post = body => httpJson('https://api.hyperliquid.xyz/info', { method: 'POST', body });
  return {
    key: 'hl', label: 'Hyperliquid', crypto: true, tfs: Object.keys(iv),
    async candles(code, k, before, small) {
      const end = before ? before - 1 : nowSec() + 60;
      const start = end - (small ? 3 : 1000) * tfSec(k);
      const a = await post({ type: 'candleSnapshot', req: { coin: code, interval: iv[k], startTime: start * 1000, endTime: end * 1000 } });
      return { bars: a.map(x => ({ time: x.t / 1000, open: +x.o, high: +x.h, low: +x.l, close: +x.c, volume: +x.v })), more: a.length > 0 };
    },
    async list() {
      const out = [];
      for (const dex of [null, 'xyz']) {
        try { const m = await post(dex ? { type: 'meta', dex } : { type: 'meta' }); for (const u of m.universe) if (!u.isDelisted) out.push(u.name); } catch (e) { }
      }
      return out;
    },
    name: code => code + ' perp (USD)',
  };
}

// ---------- Yahoo ----------
const yahooSrc = {
  key: 'yahoo', label: 'Yahoo Finance', tfs: ['1m', '2m', '5m', '15m', '30m', '1h', '1D', '1W', '1M'],
  iv: { '1m': ['1m', '7d', '1d'], '2m': ['2m', '60d', '1d'], '5m': ['5m', '60d', '1d'], '15m': ['15m', '60d', '5d'], '30m': ['30m', '60d', '5d'],
    '1h': ['60m', '730d', '5d'], '1D': ['1d', '10y', '1mo'], '1W': ['1wk', 'max', '1y'], '1M': ['1mo', 'max', '5y'] },
  async candles(code, k, before, small) {
    if (before) return { bars: [], more: false };
    const [iv, range, short] = this.iv[k];
    const { bars, meta } = await yahooChart(code, iv, small ? short : range);
    return { bars, more: false, off: meta.gmtoffset || 0 };
  },
  poll: 5000,
};

// ---------- VNDirect (Vietnam) ----------
const vndSrc = {
  key: 'vnd', label: 'VNDirect', tfs: ['1m', '5m', '15m', '30m', '1h', '1D', '1W', '1M'],
  res: { '1m': ['1', 7], '5m': ['5', 40], '15m': ['15', 120], '30m': ['30', 240], '1h': ['60', 540], '1D': ['D', 5500], '1W': ['W', 9000], '1M': ['M', 9000] },
  async candles(code, k, before, small) {
    const [res, days] = this.res[k];
    const to = before ? before - 1 : nowSec() + 3600;
    const from = to - (small ? Math.max(tfSec(k) * 6, 86400 * 4) : days * 86400);
    const bars = await vndHistory(code, res, from, to);
    return { bars, more: bars.length > 0 && res !== 'M', off: 25200 };
  },
  poll: 5000,
};

// ---------- TradingView (chart websocket) ----------
const TV_RES = { '1m': '1', '2m': '2', '3m': '3', '5m': '5', '10m': '10', '15m': '15', '30m': '30', '45m': '45', '1h': '60', '2h': '120',
  '3h': '180', '4h': '240', '6h': '360', '8h': '480', '12h': '720', '1D': '1D', '1W': '1W', '1M': '1M' };
const TV_WS = 'wss://data.tradingview.com/socket.io/websocket?type=chart';
const TV_HEAD = { Origin: 'https://www.tradingview.com' };
const tvFrame = o => { const s = typeof o === 'string' ? o : JSON.stringify(o); return `~m~${s.length}~m~${s}`; };
function tvParts(data) { return String(data).split(/~m~\d+~m~/).filter(Boolean); }

// One shared TradingView socket for every chart and the quote list (one connection, many sessions).
const TvMux = (() => {
  let sock = null, opening = null;
  const subs = new Map();      // session id -> { onMsg(j), onClose(reason) }
  function onMsg(data) {
    for (const part of tvParts(data)) {
      if (part.startsWith('~h~')) { if (sock) sock.send(tvFrame(part)); continue; }
      let j; try { j = JSON.parse(part); } catch (e) { continue; }
      const h = j.p && subs.get(j.p[0]);
      if (h) h.onMsg(j);
    }
  }
  async function ensure() {
    if (sock) return;
    if (!opening) opening = (async () => {
      const s = await WsBridge.open(TV_WS, TV_HEAD, onMsg, reason => {
        sock = null; opening = null;
        const all = [...subs.values()];
        subs.clear();
        all.forEach(h => { try { h.onClose(reason); } catch (e) { } });
      });
      s.send(tvFrame({ m: 'set_auth_token', p: ['unauthorized_user_token'] }));
      sock = s;
    })().catch(e => { opening = null; throw e; });
    await opening;
  }
  return {
    async join(id, h) { await ensure(); subs.set(id, h); },
    send(m, p) { if (sock) sock.send(tvFrame({ m, p })); },
    // app left the screen (Android): drop the connection; it is opened again on the next use
    shut() {
      const s = sock, all = [...subs.values()];
      if (!s) return;
      sock = null; opening = null; subs.clear();
      s.close();
      all.forEach(h => { try { h.onClose('paused'); } catch (e) { } });
    },
    leave(id, delMsg) { if (subs.delete(id) && sock && delMsg) sock.send(tvFrame({ m: delMsg, p: [id] })); },
  };
})();

// One chart series (its own chart session on the shared socket).
function tvBase(code, k) {
  let closed = false, onBars = null, onState = null, info = null, cs = null;
  let firstWait = null, moreWait = null, lastBars = [];
  const send = (m, p) => TvMux.send(m, p);
  const toBars = s => (s || []).map(x => ({ time: x.v[0], open: x.v[1], high: x.v[2], low: x.v[3], close: x.v[4], volume: x.v[5] || 0 }));

  function onMsg(j) {
    if (j.m === 'symbol_resolved') info = j.p[2];
    else if (j.m === 'timescale_update') {
      const bars = toBars(j.p[1] && j.p[1].sds_1 && j.p[1].sds_1.s);
      if (firstWait) { const w = firstWait; firstWait = null; w.ok(bars); }
      else if (moreWait) { const w = moreWait; moreWait = null; w.ok(bars); }
      else if (onBars && bars.length) onBars(bars);
    } else if (j.m === 'du') {
      const bars = toBars(j.p[1] && j.p[1].sds_1 && j.p[1].sds_1.s);
      if (bars.length) { lastBars = bars; if (onBars) onBars(bars); }
    } else if (j.m === 'series_completed' && moreWait) {
      setTimeout(() => { if (moreWait) { const w = moreWait; moreWait = null; w.ok([]); } }, 1500);
    } else if (/symbol_error|series_error|critical_error|protocol_error/.test(j.m)) {
      const msg = j.m + ': ' + JSON.stringify(j.p.slice(1)).slice(0, 120);
      if (firstWait) { const w = firstWait; firstWait = null; w.err(new Error(msg)); }
      else if (onState) onState('err', msg);
    }
  }
  function onClose(reason) {
    cs = null;
    if (firstWait) { const w = firstWait; firstWait = null; w.err(new Error('TradingView: ' + reason)); return; }
    if (moreWait) { const w = moreWait; moreWait = null; w.ok([]); }
    if (!closed) { if (onState) onState('err', 'TradingView connection lost, reconnecting...'); setTimeout(reconnect, 3000); }
  }
  async function connect(nBars) {
    const id = 'cs_' + Math.random().toString(36).slice(2, 10);
    await TvMux.join(id, { onMsg, onClose });
    cs = id;
    send('chart_create_session', [cs, '']);
    send('switch_timezone', [cs, 'Etc/UTC']);
    send('resolve_symbol', [cs, 'sds_sym_1', '=' + JSON.stringify({ symbol: code, adjustment: 'splits' })]);
    send('create_series', [cs, 'sds_1', 's1', 'sds_sym_1', TV_RES[k], nBars, '']);
  }
  const leave = () => { if (cs) { TvMux.leave(cs, 'chart_delete_session'); cs = null; } };
  async function reconnect() {
    if (closed) return;
    try {
      const p = new Promise((ok, err) => (firstWait = { ok, err }));
      await connect(300);
      const bars = await withTimeout(p, 15000, 'TradingView');
      if (closed) return;
      if (onBars) onBars(bars);
      if (onState) onState('live', 'Live (TradingView)');
    } catch (e) { firstWait = null; leave(); if (!closed) setTimeout(reconnect, 5000); }
  }
  return {
    async initial() {
      // a dropped connection during the first load is retried (a wrong symbol is not)
      for (let attempt = 1; ; attempt++) {
        const p = new Promise((ok, err) => (firstWait = { ok, err }));
        try {
          await connect(1000);
          const bars = await withTimeout(p, 15000, 'TradingView');
          if (!bars.length) throw new Error('no bars for this timeframe');
          return { bars, more: true, off: info && info.timezone ? tzOffset(info.timezone) : 0, info };
        } catch (e) {
          firstWait = null; leave();
          const dropped = /^TradingView: |timed out/.test(e.message);
          if (!dropped || attempt >= 3 || closed) { this.stop(); throw e; }
          await new Promise(r => setTimeout(r, 1000 * attempt));
        }
      }
    },
    async older() {
      if (!cs) return { bars: [], more: false };
      const p = new Promise(ok => (moreWait = { ok }));
      send('request_more_data', [cs, 'sds_1', 1000]);
      const bars = await withTimeout(p, 15000, 'TradingView').catch(() => []);
      return { bars, more: bars.length > 0 };
    },
    start(cb, st) { onBars = cb; onState = st; st('live', 'Live (TradingView)'); if (lastBars.length) cb(lastBars); },
    stop() { closed = true; leave(); },
  };
}

// Search (public symbol-search endpoint).
async function tvSearch(q) {
  const page = start => httpJson(`https://symbol-search.tradingview.com/symbol_search/v3/?text=${encodeURIComponent(q)}&hl=0&exchange=&lang=en&search_type=&domain=production&start=${start}`,
    { headers: { Origin: 'https://www.tradingview.com', Referer: 'https://www.tradingview.com/' } });
  const res = await Promise.allSettled([page(0), page(50)]);
  const Q = q.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const out = [], seen = new Set();
  for (const r of res) if (r.status === 'fulfilled') for (const x of (r.value.symbols || [])) {
    const ex = x.prefix || x.source_id || x.exchange;
    if (!ex || !x.symbol) continue;
    const tk = ex + ':' + x.symbol;
    if (seen.has(tk)) continue;
    seen.add(tk);
    const s = mkSym('tv', tk, x.description || x.symbol, ex + (x.type ? ' · ' + x.type : ''));
    const sy = x.symbol.toUpperCase().replace(/[^A-Z0-9]/g, '');
    // exact ticker first, then forex / CFD / crypto / index feeds, then the rest
    s._rank = (sy === Q ? 0 : sy.startsWith(Q) ? 1 : 2) * 10 + (/forex|commodity|crypto|index|cfd|futures/.test(x.type || '') ? 0 : 1);
    out.push(s);
  }
  out.sort((a, b) => a._rank - b._rank);
  out.forEach(s => delete s._rank);
  return out;
}

// Live quotes for the side bar (a quote session on the shared socket).
const TvQuotes = (() => {
  let joined = null;
  const qs = 'qs_' + Math.random().toString(36).slice(2, 10);
  const cache = new Map(), added = new Set();
  function onMsg(j) {
    if (j.m === 'qsd' && j.p[1] && j.p[1].v) {
      const o = cache.get(j.p[1].n) || {};
      if (j.p[1].v.lp != null) o.price = j.p[1].v.lp;
      if (j.p[1].v.chp != null) o.chg = j.p[1].v.chp;
      cache.set(j.p[1].n, o);
    }
  }
  async function ensure() {
    if (!joined) joined = (async () => {
      await TvMux.join(qs, { onMsg, onClose: () => { joined = null; added.clear(); } });
      TvMux.send('quote_create_session', [qs]);
      TvMux.send('quote_set_fields', [qs, 'lp', 'chp']);
    })().catch(e => { joined = null; throw e; });
    await joined;
  }
  async function quote(code) {
    await ensure();
    if (!added.has(code)) { added.add(code); TvMux.send('quote_add_symbols', [qs, code]); }
    for (let i = 0; i < 30; i++) {
      const o = cache.get(code);
      if (o && o.price != null) return o;
      await new Promise(r => setTimeout(r, 200));
    }
    throw new Error('no quote');
  }
  return { quote };
})();

const tvSrc = { key: 'tv', label: 'TradingView', tfs: Object.keys(TV_RES) };

// ---------- registry ----------
const CRYPTO_SOURCES = [
  binanceSrc('binance', 'Binance', 'https://api.binance.com/api/v3', 'wss://stream.binance.com:9443/ws', 'https://api.binance.com/api/v3/ticker/price'),
  binanceSrc('binancef', 'Binance Futures', 'https://fapi.binance.com/fapi/v1', 'wss://fstream.binance.com/market/ws', 'https://fapi.binance.com/fapi/v1/ticker/price'),
  bybitSrc('bybit', 'Bybit', 'spot'), bybitSrc('bybitl', 'Bybit Perp', 'linear'),
  okxSrc('okx', 'OKX', 'SPOT'), okxSrc('okxs', 'OKX Perp', 'SWAP'),
  bitgetSrc('bitget', 'Bitget', false), bitgetSrc('bitgetf', 'Bitget Futures', true),
  gateSrc('gate', 'Gate', false), gateSrc('gatef', 'Gate Futures', true),
  mexcSrc(), kucoinSrc(), krakenSrc(), coinbaseSrc(), hyperSrc(),
];
const SOURCES = {};
for (const s of [tvSrc, ...CRYPTO_SOURCES, yahooSrc, vndSrc]) SOURCES[s.key] = s;
const srcLabel = key => (SOURCES[key] ? SOURCES[key].label : key);

// ---------- base sessions ----------
// pace() -> ms between polls (CPU saver: by chart timeframe, slower when the window is not active)
function restBase(src, code, k, pace) {
  let stopLive = null, timer = null, stopped = false;
  return {
    async initial() { return src.candles(code, k, null, false); },
    async older(before) { return src.candles(code, k, before, false); },
    start(onBars, onState) {
      if (src.live) { stopLive = src.live(code, k, onBars, onState); return; }
      const every = () => (pace ? pace() : (src.poll || 2000) * (isIntraday(k) ? 1 : 3));
      const tick = async () => {
        if (stopped) return;
        if (document.hidden) { timer = setTimeout(tick, 1000); return; }   // app hidden: no polling
        const ms = every();
        try { const r = await src.candles(code, k, null, true); if (!stopped) { onBars(r.bars); onState('live', `Live (refresh ${ms >= 1000 ? ms / 1000 + 's' : ms + 'ms'})`); } }
        catch (e) { if (!stopped) onState('err', 'Update failed: ' + e.message); }
        if (!stopped) timer = setTimeout(tick, every());
      };
      timer = setTimeout(tick, every());
    },
    stop() { stopped = true; clearTimeout(timer); if (stopLive) stopLive(); },
  };
}
const openBase = (sym, k, pace) => (sym.src === 'tv' ? tvBase(sym.code, k) : restBase(SOURCES[sym.src], sym.code, k, pace));

// Native timeframes to try for tf k, best first: k itself, then the largest that divides it.
function basePlan(src, k) {
  const s = tfSec(k), out = [];
  if (src.tfs.includes(k)) out.push(k);
  if (s >= 86400 && k !== '1D' && src.tfs.includes('1D')) out.push('1D');
  // intraday bases: must divide the tf (or a day, for daily and longer)
  const span = s >= 86400 ? 86400 : s;
  const cand = src.tfs.filter(b => !out.includes(b) && tfSec(b) < 86400 && tfSec(b) < s && span % tfSec(b) === 0);
  cand.sort((a, b) => tfSec(b) - tfSec(a));
  return out.concat(cand);
}

// ---------- chart session (any tf, any source) ----------
// bars out: intraday = UTC seconds; daily+ = trading date at 00:00 UTC.
function ChartSession(sym, k, pace) {
  const src = SOURCES[sym.src];
  if (!src) throw new Error('unknown source ' + sym.src);
  const daily = !isIntraday(k);
  let base = null, baseK = null, raw = [], off = 0, more = false, info = null;
  const conv = t => (daily ? tradingDate(t, off) : t);
  const native = () => baseK === k && !daily;
  const out = () => {
    if (native()) return raw.slice();
    return aggregate(daily ? raw.map(x => Object.assign({}, x, { time: conv(x.time) })) : raw, k);
  };
  // new bars are nearly always at the end: no full re-sort per tick
  function mergeTail(bars) {
    for (const b of bars) {
      let i = raw.length - 1;
      if (i < 0 || raw[i].time < b.time) { raw.push(b); continue; }
      while (i >= 0 && raw[i].time > b.time) i--;
      if (i >= 0 && raw[i].time === b.time) raw[i] = b; else raw.splice(i + 1, 0, b);
    }
  }
  return {
    get info() { return info; },
    get offset() { return off; },
    get baseTf() { return baseK; },
    get more() { return more; },
    current: out,
    async initial() {
      const plan = basePlan(src, k);
      if (!plan.length) throw new Error(`${src.label} has no data for ${k}`);
      let lastErr = null;
      for (const b of plan) {
        const s = openBase(sym, b, pace);
        try {
          const r = await s.initial();
          base = s; baseK = b; off = r.off || 0; more = !!r.more; info = r.info || null;
          raw = cleanBars(r.bars);
          if (!raw.length) throw new Error('no bars for this timeframe');
          return out();
        } catch (e) { lastErr = e; try { s.stop(); } catch (x) { } }
      }
      throw lastErr;
    },
    async older() {
      if (!more || !raw.length) return null;
      const first = raw[0].time;
      const r = await base.older(first);
      const add = cleanBars(r.bars).filter(b => b.time < first);
      more = r.more && add.length > 0;
      if (!add.length) return null;
      raw = add.concat(raw);
      return out();
    },
    // onBar(bar) for each changed output bar, oldest first
    start(onBar, onState) {
      base.start(bars => {
        if (!bars || !bars.length || !raw.length) return;
        const lastBefore = raw[raw.length - 1].time;
        const add = cleanBars(bars).filter(b => b.time >= lastBefore - tfSec(baseK) * 5);
        if (!add.length) return;
        mergeTail(add);
        if (native()) {
          let i = raw.length - 1;
          while (i > 0 && raw[i - 1].time >= add[0].time) i--;
          for (; i < raw.length; i++) onBar(Object.assign({}, raw[i]));
          return;
        }
        // rebuild only the buckets that changed
        const from = bucketStart(conv(add[0].time), k);
        let i = raw.length - 1;
        while (i > 0 && conv(raw[i - 1].time) >= from) i--;
        const tail = raw.slice(i).map(x => Object.assign({}, x, { time: conv(x.time) }));
        for (const b of aggregate(tail, k)) if (b.time >= from) onBar(b);
      }, onState);
    },
    stop() { if (base) base.stop(); },
  };
}

// Charts showing the same feed + timeframe share one session (one connection).
const SessionPool = (() => {
  const map = new Map();
  function get(sym, k, isActive) {
    const key = sym.id + '|' + k;
    let e = map.get(key);
    if (!e) {
      e = { key, refs: 0, actives: new Set(), bars: new Set(), states: new Set(), last: null, olderP: null };
      const src = SOURCES[sym.src];
      e.session = ChartSession(sym, k, () => Perf.pollMs(k, [...e.actives].some(f => f()), src || {}));
      e.ready = e.session.initial().then(() => {
        e.session.start(b => e.bars.forEach(f => f(b)), (kind, t) => { e.last = [kind, t]; e.states.forEach(f => f(kind, t)); });
      });
      e.ready.catch(() => { if (map.get(key) === e) map.delete(key); });
      map.set(key, e);
    }
    e.refs++;
    e.actives.add(isActive);
    let released = false, onB = null, onS = null;
    return {
      async initial() { await e.ready; return e.session.current(); },
      get info() { return e.session.info; },
      get baseTf() { return e.session.baseTf; },
      get more() { return e.session.more; },
      async older() {
        if (!e.olderP) e.olderP = e.session.older().finally(() => { e.olderP = null; });
        return e.olderP;
      },
      start(onBar, onState) {
        onB = onBar; onS = onState;
        e.bars.add(onB); e.states.add(onS);
        if (e.last) onS(e.last[0], e.last[1]);
      },
      stop() {
        if (released) return;
        released = true;
        e.bars.delete(onB); e.states.delete(onS); e.actives.delete(isActive);
        if (--e.refs <= 0) { e.session.stop(); if (map.get(key) === e) map.delete(key); }
      },
    };
  }
  return { get };
})();

// ---------- quote (side bar) ----------
async function quoteOf(sym) {
  if (sym.src === 'tv') return TvQuotes.quote(sym.code);
  const src = SOURCES[sym.src];
  if (sym.src === 'yahoo') {
    const { meta } = await yahooChart(sym.code, '1d', '5d');
    const p = meta.regularMarketPrice, pc = meta.chartPreviousClose || meta.previousClose;
    return { price: p, chg: pc ? (p / pc - 1) * 100 : null };
  }
  const r = await src.candles(sym.code, '1D', null, true);
  const b = cleanBars(r.bars);
  if (!b.length) throw new Error('no data');
  const l = b[b.length - 1], p = b.length > 1 ? b[b.length - 2].close : l.open;
  return { price: l.close, chg: p ? (l.close / p - 1) * 100 : null };
}

// ---------- search ----------
const listCache = {};
function cryptoList(src) {
  if (!listCache[src.key]) {
    listCache[src.key] = withTimeout(src.list(), 12000, src.label)
      .then(codes => codes.map(c => ({ code: c, norm: c.toUpperCase().replace(/[^A-Z0-9]/g, '') })))
      .catch(() => { delete listCache[src.key]; return []; });
  }
  return listCache[src.key];
}
function preloadLists() { for (const s of CRYPTO_SOURCES) cryptoList(s); }

const ALIASES = { GOLD: ['XAU', 'XAUT', 'PAXG'], XAU: ['XAUT', 'PAXG'], SILVER: ['XAG'], BTC: ['XBT'], XBT: ['BTC'] };
function queryVariants(Q) {
  const v = [Q];
  for (const [a, list] of Object.entries(ALIASES)) if (Q.startsWith(a)) for (const b of list) v.push(b + Q.slice(a.length));
  return v;
}

// onGroup(title, syms) is called as each source answers; returns when all are done.
async function searchAll(q, onGroup) {
  q = q.trim();
  if (!q) return;
  const Q = q.toUpperCase().replace(/[^A-Z0-9]/g, '');
  const variants = queryVariants(Q);
  const jobs = [];

  const vn = VN_INDICES.filter(([c, n]) => c.startsWith(Q) || (Q.length >= 2 && n.toUpperCase().includes(Q))).map(([c, n]) => mkSym('vnd', c, n, 'Vietnam'));
  if (/^[A-Z0-9]{3}$/.test(Q)) vn.push(mkSym('vnd', Q, Q + ' (Vietnam stock)', 'Vietnam'));

  jobs.push(withTimeout(tvSearch(q), 10000, 'TradingView').then(r => onGroup('TradingView · live broker & exchange feeds', r)).catch(() => { }));

  for (const src of CRYPTO_SOURCES) {
    jobs.push(cryptoList(src).then(list => {
      const hits = list.filter(x => variants.some(v => x.norm.startsWith(v)));
      hits.sort((a, b) => {
        const ra = variants.indexOf(variants.find(v => a.norm.startsWith(v))), rb = variants.indexOf(variants.find(v => b.norm.startsWith(v)));
        return ra - rb || /USDT/.test(b.code) - /USDT/.test(a.code) || a.code.length - b.code.length;
      });
      onGroup(src.label, hits.slice(0, 8).map(x => mkSym(src.key, x.code, src.name ? src.name(x.code) : pairName(x.code), src.label)));
    }));
  }

  jobs.push(withTimeout(httpJson(`${YH}/v1/finance/search?q=${encodeURIComponent(q)}&quotesCount=14&newsCount=0&listsCount=0`), 10000).then(j => {
    const ys = [];
    for (const r of (j.quotes || [])) {
      if (!r.symbol) continue;
      const nm = r.shortname || r.longname || r.symbol;
      if (/\.VN$/.test(r.symbol)) vn.push(mkSym('vnd', r.symbol.replace(/\.VN$/, '').replace(/^\^/, ''), nm, 'Vietnam ' + (r.exchDisp || '')));
      else ys.push(mkSym('yahoo', r.symbol, nm, (r.exchDisp || r.exchange || '') + (r.typeDisp ? ' · ' + r.typeDisp : '')));
    }
    onGroup('Yahoo Finance', ys);
  }).catch(() => { }));

  await Promise.all(jobs);
  const seen = new Set();
  onGroup('Vietnam · VNDirect', vn.filter(s => !seen.has(s.id) && seen.add(s.id)));
}

// ---------- Market Analysis row -> chart symbol ----------
// Live TradingView feed first; the old free source is kept as the fallback.
async function chartSymFromScanner(tvSym, name, desc, group) {
  const [ex, tk] = tvSym.split(':');
  let fb;
  if (group === 'crypto') {
    const base = name.replace(/USD$/, '');
    const list = await cryptoList(SOURCES.binance);
    for (const q of ['USDT', 'FDUSD', 'USDC']) if (list.some(x => x.code === base + q)) return mkSym('binance', base + q, desc + ' · ' + base + '/' + q, 'Binance');
    return mkSym('yahoo', base + '-USD', desc, 'Yahoo crypto');
  }
  if (group === 'forex') fb = mkSym('yahoo', tk === 'XAUUSD' ? 'GC=F' : tk === 'XAGUSD' ? 'SI=F' : tk + '=X', desc, 'Yahoo');
  else switch (ex) {
    case 'HOSE': case 'HNX': case 'UPCOM': fb = mkSym('vnd', tk, desc, 'Vietnam ' + ex); break;
    case 'TSE': fb = mkSym('yahoo', tk + '.T', desc, 'Tokyo'); break;
    case 'SSE': fb = mkSym('yahoo', tk + '.SS', desc, 'Shanghai'); break;
    case 'SZSE': fb = mkSym('yahoo', tk + '.SZ', desc, 'Shenzhen'); break;
    case 'HKEX': fb = mkSym('yahoo', tk.padStart(4, '0') + '.HK', desc, 'Hong Kong'); break;
    case 'KRX': fb = mkSym('yahoo', tk + '.KS', desc, 'Korea'); break;
    case 'NSE': fb = mkSym('yahoo', tk + '.NS', desc, 'India NSE'); break;
    case 'LSE': fb = mkSym('yahoo', tk.replace(/\.$/, '') + '.L', desc, 'London'); break;
    case 'XETR': fb = mkSym('yahoo', tk + '.DE', desc, 'Xetra'); break;
    default: fb = mkSym('yahoo', tk.replace(/\./g, '-'), desc, ex);
  }
  return Object.assign(mkSym('tv', tvSym, desc, ex), { fallback: fb });
}
