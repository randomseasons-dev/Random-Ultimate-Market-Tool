// market.js - Tab 2: Market Analysis (filter columns left -> right, sorted table, View).
'use strict';

const Market = (() => {
  const $ = id => document.getElementById(id);

  // ---------- criteria ----------
  // c: TradingView scanner column(s); v: value from a row; f: formatter; d: description
  const col = k => r => r[k];
  const pct = v => fmtPct(v);
  const C = {
    volume:   { l: 'Volume', d: 'Shares traded today', c: ['volume'], f: fmtBig },
    value:    { l: 'Value traded', d: 'Price × volume today', c: ['Value.Traded'], f: fmtBig },
    vol24:    { l: '24h volume', d: 'USD traded in 24 h', c: ['24h_vol_cmc'], f: fmtBig },
    volat:    { l: 'Volatility', d: 'Daily range, %', c: ['Volatility.D'], f: v => fmtNum(v) + '%' },
    price:    { l: 'Price', d: 'Last price', c: ['close'], f: v => fmtPrice(v) },
    change:   { l: 'Change %', d: 'Today vs. previous close', c: ['change'], f: pct },
    changeAbs:{ l: 'Change', d: 'Today, price units', c: ['change_abs'], f: v => fmtPrice(v) },
    relvol:   { l: 'Relative volume', d: 'Today vs. 10-day average', c: ['relative_volume_10d_calc'], f: v => fmtNum(v) + 'x' },
    mcap:     { l: 'Market cap', d: 'Company value', c: ['market_cap_basic'], f: fmtBig },
    mcapC:    { l: 'Market cap', d: 'Coin value in USD', c: ['market_cap_calc'], f: fmtBig },
    perfW:    { l: 'Perf week', d: '1-week change', c: ['Perf.W'], f: pct },
    atr:      { l: 'ATR (14)', d: 'Average true range, price units', c: ['ATR'], f: v => fmtPrice(v) },

    pe:       { l: 'P/E', d: 'Price / earnings (TTM)', c: ['price_earnings_ttm'], f: v => fmtNum(v) },
    pb:       { l: 'P/B', d: 'Price / book value', c: ['price_book_fq'], f: v => fmtNum(v) },
    roe:      { l: 'ROE', d: 'Return on equity, %', c: ['return_on_equity'], f: pct },
    margin:   { l: 'Net margin', d: 'Profit / revenue, %', c: ['net_margin'], f: pct },
    revg:     { l: 'Revenue growth', d: 'Revenue YoY (TTM), %', c: ['total_revenue_yoy_growth_ttm'], f: pct },
    div:      { l: 'Dividend yield', d: 'Current yield, %', c: ['dividends_yield_current'], f: v => fmtNum(v) + '%' },
    eps:      { l: 'EPS', d: 'Earnings per share (TTM)', c: ['earnings_per_share_diluted_ttm'], f: v => fmtNum(v) },
    beta:     { l: 'Beta 1Y', d: 'Moves vs. the market', c: ['beta_1_year'], f: v => fmtNum(v) },
    premkt:   { l: 'Pre-market %', d: 'Pre-market change today', c: ['premarket_change'], f: pct },
    rating:   { l: 'Tech rating', d: 'TradingView technicals, -1 sell .. +1 buy', c: ['Recommend.All'], f: v => fmtNum(v) },

    turnover: { l: 'Turnover', d: '24h volume / market cap, %', c: ['24h_vol_cmc', 'market_cap_calc'], v: r => r['market_cap_calc'] ? r['24h_vol_cmc'] / r['market_cap_calc'] * 100 : null, f: v => fmtNum(v) + '%' },
    volchg:   { l: '24h volume chg', d: 'Volume vs. the day before, %', c: ['24h_vol_change_cmc'], f: pct },
    nearAth:  { l: '% of ATH', d: 'Price / all-time high', c: ['all_time_high', 'close'], v: r => r.all_time_high ? r.close / r.all_time_high * 100 : null, f: v => fmtNum(v) + '%' },
    circ:     { l: 'Circulating', d: 'Circulating / total supply, %', c: ['circulating_supply', 'total_supply'], v: r => r.total_supply ? Math.min(100, r.circulating_supply / r.total_supply * 100) : null, f: v => fmtNum(v) + '%' },
    perfM:    { l: 'Perf month', d: '1-month change', c: ['Perf.1M'], f: pct },
    perfY:    { l: 'Perf year', d: '1-year change', c: ['Perf.Y'], f: pct },
    atrPct:   { l: 'ATR %', d: 'ATR / price — pip movement', c: ['ATR', 'close'], v: r => r.close ? r.ATR / r.close * 100 : null, f: v => fmtNum(v, 3) + '%' },
    adx:      { l: 'ADX', d: 'Trend strength (14)', c: ['ADX'], f: v => fmtNum(v) },
    rsi:      { l: 'RSI (14)', d: 'Overbought (high) .. oversold', c: ['RSI'], f: v => fmtNum(v) },
    pos52:    { l: '52-week position', d: '0% = year low, 100% = year high', c: ['price_52_week_high', 'price_52_week_low', 'close'], v: r => r.price_52_week_high > r.price_52_week_low ? (r.close - r.price_52_week_low) / (r.price_52_week_high - r.price_52_week_low) * 100 : null, f: v => fmtNum(v) + '%' },
  };

  const STOCK_COMMON = ['volume', 'value', 'volat', 'price', 'change', 'relvol', 'mcap', 'perfW'];
  const STOCK_UNIQUE = ['pe', 'pb', 'roe', 'margin', 'revg', 'div', 'rating'];
  const stock = (label, market, exchanges, extra = {}) => Object.assign({
    label, market, group: 'stock', common: STOCK_COMMON, unique: STOCK_UNIQUE, universe: 'market_cap_basic',
    filter: [{ left: 'exchange', operation: 'in_range', right: exchanges }, { left: 'type', operation: 'in_range', right: ['stock', 'dr'] }, { left: 'is_primary', operation: 'equal', right: true }],
  }, extra);

  const GROUPS = {
    crypto: { label: 'Crypto', sub: 'Top 1000 coins', market: 'coin', group: 'crypto', universe: 'market_cap_calc', filter: [],
      common: ['vol24', 'volat', 'price', 'change', 'mcapC', 'perfW'], unique: ['turnover', 'volchg', 'nearAth', 'circ', 'perfM', 'perfY', 'rating'] },
    forex: { label: 'Forex', sub: 'FX pairs + gold', market: 'forex', group: 'forex', universe: 'Volatility.D',
      filter: [{ left: 'exchange', operation: 'equal', right: 'FX' }], extraTickers: { market: 'cfd', tickers: ['OANDA:XAUUSD', 'OANDA:XAGUSD'] },
      common: ['volat', 'price', 'change', 'changeAbs', 'atr', 'perfW'], unique: ['atrPct', 'adx', 'rsi', 'pos52', 'perfM', 'perfY', 'rating'] },
    us: stock('US stocks', 'america', ['NASDAQ', 'NYSE', 'AMEX'], { sub: 'NYSE · NASDAQ · AMEX', unique: ['premkt', 'revg', 'roe', 'margin', 'div', 'beta', 'pe'] }),
    japan: stock('Tokyo', 'japan', ['TSE'], { sub: 'Tokyo Stock Exchange' }),
    china: stock('China', 'china', ['SSE', 'SZSE'], { sub: 'Shanghai · Shenzhen' }),
    hk: stock('Hong Kong', 'hongkong', ['HKEX'], { sub: 'HKEX' }),
    vietnam: stock('Vietnam · VNINDEX', 'vietnam', ['HOSE', 'HNX', 'UPCOM'], { sub: 'HOSE · HNX · UPCOM', unique: ['pe', 'pb', 'roe', 'eps', 'revg', 'div', 'rating'] }),
    korea: stock('Korea', 'korea', ['KRX'], { sub: 'KOSPI · KOSDAQ' }),
    india: stock('India', 'india', ['NSE'], { sub: 'NSE' }),
    uk: stock('London', 'uk', ['LSE'], { sub: 'LSE' }),
    germany: stock('Germany', 'germany', ['XETR'], { sub: 'Xetra' }),
  };

  let gKey = store.get('mkGroup', 'crypto');
  if (!GROUPS[gKey]) gKey = 'crypto';
  let sortKey = null, rows = [], selected = null, loadGen = 0, lastLoad = 0, textFilter = '';

  const G = () => GROUPS[gKey];
  const val = (k, r) => (C[k].v ? C[k].v(r) : r[C[k].c[0]]);

  // ---------- filter columns ----------
  function renderFilters() {
    const g = G();
    let h = `<div class="fcol wide"><h4><b>1</b> Market</h4><div class="opts">` +
      Object.entries(GROUPS).map(([k, x]) => `<div class="fopt ${k === gKey ? 'on' : ''}" data-g="${k}">${esc(x.label)}<span class="d">${esc(x.sub || '')}</span></div>`).join('') +
      `</div></div>`;
    h += `<div class="fcol"><h4><b>2</b> Sort by</h4><div class="opts">` +
      g.common.map(k => `<div class="fopt ${k === sortKey ? 'on' : ''}" data-s="${k}" title="${esc(C[k].d)}">${esc(C[k].l)}</div>`).join('') + `</div></div>`;
    g.unique.forEach((k, i) => {
      const top = topOf(k, 3);
      h += `<div class="fcol crit"><h4><b>${i + 3}</b> ${esc(C[k].l)}</h4><div class="opts">` +
        `<div class="fopt ${k === sortKey ? 'on' : ''}" data-s="${k}">Sort by ${esc(C[k].l)}<span class="d">${esc(C[k].d)}</span></div>` +
        top.map(r => `<div class="fopt" data-pick="${esc(r.s)}"><b>${esc(r.name)}</b> <span style="float:right">${esc(C[k].f(val(k, r)))}</span></div>`).join('') +
        `</div></div>`;
    });
    h += `<div class="fcol wide"><h4><b>10</b> Selected</h4><div class="opts" id="selBox">${selHtml()}</div></div>`;
    $('filters').innerHTML = h;
  }
  function selHtml() {
    if (!selected) return '<div class="fopt" style="cursor:default">Click a row to select it, then <b>View</b>.<span class="d">Double-click a row = View</span></div>';
    const r = selected;
    return `<div style="padding:6px 8px"><div style="font-size:16px;font-weight:700">${esc(r.name)}</div>` +
      `<div class="muted" style="font-size:12px;margin-bottom:6px">${esc(r.description || '')}</div>` +
      `<div>${fmtPrice(r.close)} <span class="${r.change >= 0 ? 'up' : 'down'}">${fmtPct(r.change)}</span></div>` +
      (sortKey ? `<div class="muted" style="margin:4px 0 8px">${esc(C[sortKey].l)}: <b style="color:var(--text)">${esc(C[sortKey].f(val(sortKey, r)))}</b></div>` : '') +
      `<button class="btn" id="selView">View</button></div>`;
  }
  function topOf(k, n) {
    return rows.filter(r => isFinite(val(k, r)) && val(k, r) != null).sort((a, b) => val(k, b) - val(k, a)).slice(0, n);
  }

  $('filters').addEventListener('click', e => {
    if (e.target.id === 'selView' && selected) return view(selected);
    const o = e.target.closest('.fopt');
    if (!o) return;
    if (o.dataset.g && o.dataset.g !== gKey) {
      gKey = o.dataset.g; store.set('mkGroup', gKey);
      sortKey = G().common[0]; selected = null; rows = [];
      renderFilters(); renderTable(); load();
    } else if (o.dataset.s) {
      sortKey = o.dataset.s; renderFilters(); renderTable();
    } else if (o.dataset.pick) {
      const r = rows.find(x => x.s === o.dataset.pick);
      if (r) { selected = r; renderFilters(); renderTable(); }
    }
  });

  // ---------- data ----------
  function columnsFor(g) {
    const set = new Set(['name', 'description', 'close', 'change', 'exchange', 'currency']);
    for (const k of g.common.concat(g.unique)) for (const c of C[k].c) set.add(c);
    return [...set];
  }
  function parse(j, cols) {
    return (j.data || []).map(x => { const r = { s: x.s }; cols.forEach((c, i) => (r[c] = x.d[i])); return r; });
  }
  async function load() {
    const my = ++loadGen;
    const g = G();
    const cols = columnsFor(g);
    $('resultsInfo').textContent = 'Loading...';
    if (!rows.length) $('resultsTable').querySelector('tbody').innerHTML = `<tr><td class="loading" colspan="30">Loading ${esc(g.label)}...</td></tr>`;
    try {
      const payload = { filter: g.filter, columns: cols, sort: { sortBy: g.universe, sortOrder: 'desc' }, range: [0, 1000], options: { lang: 'en' } };
      const jobs = [tvScan(g.market, payload)];
      if (g.extraTickers) jobs.push(tvScan(g.extraTickers.market, { symbols: { tickers: g.extraTickers.tickers }, columns: cols }).catch(() => ({ data: [] })));
      const res = await Promise.all(jobs);
      if (my !== loadGen) return;
      let list = [];
      res.forEach(j => (list = list.concat(parse(j, cols))));
      const seen = new Set();
      rows = list.filter(r => !seen.has(r.s) && seen.add(r.s));
      if (selected) selected = rows.find(r => r.s === selected.s) || null;
      lastLoad = Date.now();
      $('resultsInfo').textContent = `${rows.length} symbols · updated ${new Date().toLocaleTimeString()}${IS_PHONE ? '' : ' · source: TradingView scanner'}`;
      renderFilters(); renderTable();
    } catch (e) {
      if (my !== loadGen) return;
      $('resultsInfo').textContent = 'Load failed: ' + e.message;
      $('resultsTable').querySelector('tbody').innerHTML = `<tr><td class="loading" colspan="30">Could not load ${esc(g.label)}: ${esc(e.message)}</td></tr>`;
    }
  }

  // ---------- table ----------
  function renderTable() {
    const g = G();
    // sorted column first, then the other common values, then the unique criteria (price + change are fixed columns)
    const uniqKeys = [...new Set([sortKey].concat(g.common, g.unique))].filter(k => k !== 'price' && k !== 'change');
    $('resultsTitle').textContent = `${g.label} — sorted by ${C[sortKey].l} (high → low)`;
    const head = `<tr><th>#</th><th class="l sym">Symbol</th>${IS_PHONE ? '<th></th>' : ''}<th class="l">Name</th>` +
      `<th class="${sortKey === 'price' ? 'sorted' : ''}" data-k="price">Price</th><th class="${sortKey === 'change' ? 'sorted' : ''}" data-k="change">Change %</th>` +
      uniqKeys.map(k => `<th class="${k === sortKey ? 'sorted' : ''}" data-k="${k}" title="${esc(C[k].d)}">${esc(C[k].l)}</th>`).join('') +
      (IS_PHONE ? '' : `<th></th>`) + `</tr>`;
    $('resultsTable').querySelector('thead').innerHTML = head;
    if (!rows.length) return;
    const tf = textFilter.toLowerCase();
    const list = rows.filter(r => !tf || (r.name + ' ' + (r.description || '')).toLowerCase().includes(tf));
    list.sort((a, b) => {
      const va = val(sortKey, a), vb = val(sortKey, b);
      const na = va == null || !isFinite(va), nb = vb == null || !isFinite(vb);
      if (na !== nb) return na ? 1 : -1;
      return na ? 0 : vb - va;
    });
    const shown = list.slice(0, IS_PHONE ? 200 : 500);
    const viewCell = r => `<td><button class="btn small" data-view="${esc(r.s)}">View</button></td>`;
    const td = (k, r) => {
      const v = val(k, r);
      const signed = ['change', 'perfW', 'perfM', 'perfY', 'premkt', 'revg', 'volchg', 'changeAbs', 'rating'].includes(k);
      const cls = (k === sortKey ? 'sorted ' : '') + (signed && v != null ? (v >= 0 ? 'up' : 'down') : '');
      return `<td class="${cls}">${esc(C[k].f(v))}</td>`;
    };
    $('resultsTable').querySelector('tbody').innerHTML = shown.map((r, i) =>
      `<tr data-s="${esc(r.s)}" ${selected && selected.s === r.s ? 'style="outline:1px solid var(--accent)"' : ''}><td class="muted">${i + 1}</td>` +
      `<td class="l sym">${esc(r.name)}</td>${IS_PHONE ? viewCell(r) : ''}<td class="l nm" title="${esc(r.description || '')}">${esc(r.description || '')}</td>` +
      td('price', r) + td('change', r) +
      uniqKeys.map(k => td(k, r)).join('') +
      (IS_PHONE ? '' : viewCell(r)) + `</tr>`).join('') +
      (list.length > shown.length ? `<tr><td class="loading" colspan="30">Showing top ${shown.length} of ${list.length}</td></tr>` : '');
  }

  const tbl = $('resultsTable');
  tbl.addEventListener('click', e => {
    const th = e.target.closest('th[data-k]');
    if (th) { sortKey = th.dataset.k; renderFilters(); renderTable(); return; }
    const vb = e.target.closest('button[data-view]');
    if (vb) { const r = rows.find(x => x.s === vb.dataset.view); if (r) view(r); return; }
    const tr = e.target.closest('tr[data-s]');
    if (tr) { selected = rows.find(x => x.s === tr.dataset.s) || null; renderFilters(); renderTable(); }
  });
  tbl.addEventListener('dblclick', e => {
    const tr = e.target.closest('tr[data-s]');
    if (tr) { const r = rows.find(x => x.s === tr.dataset.s); if (r) view(r); }
  });
  $('refreshBtn').addEventListener('click', load);
  // the symbol list can take the whole page (filters hidden); click again to go back
  $('mkExpand').addEventListener('click', () => {
    const on = document.getElementById('page-market').classList.toggle('expanded');
    $('mkExpand').textContent = on ? '▼' : '▲';
    $('mkExpand').title = on ? 'Back to the normal view' : 'Show the symbol list full size';
  });
  // phone: the filter columns slide up as a sheet
  const sheet = on => { document.body.classList.toggle('sheet', on); };
  $('mkSheet').addEventListener('click', () => sheet(true));
  $('sheetDone').addEventListener('click', () => sheet(false));
  $('sheetBack').addEventListener('click', () => sheet(false));
  const closeSheet = () => { const was = document.body.classList.contains('sheet'); sheet(false); return was; };
  let ft = null;
  $('resultFilter').addEventListener('input', e => { clearTimeout(ft); ft = setTimeout(() => { textFilter = e.target.value.trim(); renderTable(); }, 150); });

  async function view(r) {
    const s = await chartSymFromScanner(r.s, r.name, r.description || r.name, G().group);
    closeSheet();
    App.showTab('watch');
    Watch.open(s);
  }

  function init() {
    sortKey = G().common[0];
    renderFilters(); renderTable();
  }
  function onShow() {
    if (!rows.length || Date.now() - lastLoad > 60000) load();
  }
  // auto-refresh every 60 s while this tab is open
  setInterval(() => { if (!document.hidden && document.getElementById('page-market').classList.contains('active')) load(); }, 60000);
  return { init, onShow, closeSheet };
})();
