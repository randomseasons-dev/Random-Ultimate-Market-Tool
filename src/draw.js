// draw.js - drawing tools on top of the charts (lightweight-charts has none).
// One tool bar (left) for every chart window; each window has its own drawing layer.
// Points are stored as { t: bar time, p: price }, so drawings follow zoom / scroll and keep
// their place when the timeframe changes. Saved per symbol.
'use strict';

const Draw = (() => {
  const SV = s => `<svg viewBox="0 0 20 20">${s}</svg>`;
  const TOOLS = [
    { k: 'cursor', n: 'Cursor (Esc)', svg: '<path d="M5 3l12 7-5 1.5L9.5 17z" fill="currentColor"/>' },
    { k: 'measure', n: 'Crosshair: press and drag to measure bars and price', svg: '<line x1="10" y1="1" x2="10" y2="19"/><line x1="1" y1="10" x2="19" y2="10"/><circle cx="10" cy="10" r="2.2" fill="none" stroke="currentColor" stroke-width="1.4"/>' },
    { k: 'vline', n: 'Vertical line', pts: 1, svg: '<line x1="10" y1="1" x2="10" y2="19"/>' },
    { k: 'hline', n: 'Horizontal line', pts: 1, svg: '<line x1="1" y1="10" x2="19" y2="10"/><circle cx="10" cy="10" r="1.8"/>' },
    { k: 'trend', n: 'Trend line', pts: 2, svg: '<line x1="3" y1="17" x2="17" y2="3"/><circle cx="3.5" cy="16.5" r="1.6"/><circle cx="16.5" cy="3.5" r="1.6"/>' },
    { k: 'ray', n: 'Ray (infinite line)', pts: 2, svg: '<line x1="3" y1="15" x2="19" y2="4"/><circle cx="3.5" cy="14.7" r="1.6"/>' },
    { k: 'channel', n: 'Equidistant channel', pts: 3, svg: '<line x1="2" y1="12" x2="14" y2="4"/><line x1="6" y1="17" x2="18" y2="9"/>' },
    { k: 'fib', n: 'Fibonacci retracement', pts: 2, svg: '<line x1="2" y1="3" x2="18" y2="3"/><line x1="2" y1="8" x2="18" y2="8"/><line x1="2" y1="12" x2="18" y2="12"/><line x1="2" y1="17" x2="18" y2="17"/>' },
    { k: 'rect', n: 'Rectangle', pts: 2, svg: '<rect x="3" y="5" width="14" height="10" rx="1"/>' },
    { k: 'arrow', n: 'Arrow line', pts: 2, svg: '<line x1="3" y1="17" x2="16" y2="4"/><path d="M9 4h7v7" fill="none"/>' },
    { k: 'text', n: 'Text', pts: 1, svg: '<path d="M4 4h12M10 4v13" />' },
    { k: 'shapes', n: 'Signs and labels', svg: '<circle cx="6" cy="6" r="3" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M14 2.5l3.5 6h-7z" fill="none"/><rect x="3" y="12" width="6" height="6" fill="none"/><path d="M14 12v6M11 15h6"/>' },
  ];
  // MT5-style signs (one click to place)
  const SHAPES = [
    { k: 'thumbup', n: 'Thumbs Up', svg: '<path d="M3 9h3v8H3zM7 9l3-6c1.5 0 2 1 1.7 2.5L11 8h5c1 0 1.6.8 1.4 1.8l-1.3 6c-.2.8-.8 1.2-1.6 1.2H7z" fill="none"/>' },
    { k: 'thumbdown', n: 'Thumbs Down', svg: '<g transform="rotate(180 10 10)"><path d="M3 9h3v8H3zM7 9l3-6c1.5 0 2 1 1.7 2.5L11 8h5c1 0 1.6.8 1.4 1.8l-1.3 6c-.2.8-.8 1.2-1.6 1.2H7z" fill="none"/></g>' },
    { k: 'arrowup', n: 'Arrow Up', svg: '<path d="M10 2l6 7h-4v9H8V9H4z" fill="none"/>' },
    { k: 'arrowdown', n: 'Arrow Down', svg: '<path d="M10 18l6-7h-4V2H8v9H4z" fill="none"/>' },
    { k: 'stop', n: 'Stop Sign', svg: '<path d="M7 2h6l5 5v6l-5 5H7l-5-5V7z" fill="none"/><line x1="6" y1="10" x2="14" y2="10"/>' },
    { k: 'check', n: 'Check Sign', svg: '<circle cx="10" cy="10" r="8" fill="none" stroke="currentColor" stroke-width="1.5"/><path d="M6 10l3 3 5-6" fill="none"/>' },
    { k: 'lplabel', n: 'Left Price Label', svg: '<path d="M2 10l4-4h12v8H6z" fill="none"/>' },
    { k: 'rplabel', n: 'Right Price Label', svg: '<path d="M18 10l-4-4H2v8h12z" fill="none"/>' },
    { k: 'buy', n: 'Buy', svg: '<path d="M10 3l6 8h-4v6H8v-6H4z" fill="currentColor" stroke="none"/>', col: '#26a69a' },
    { k: 'sell', n: 'Sell', svg: '<path d="M10 17l6-8h-4V3H8v6H4z" fill="currentColor" stroke="none"/>', col: '#ef5350' },
    { k: 'mark', n: 'Arrow', svg: '<path d="M4 16L15 5M9 5h6v6" fill="none"/>' },
  ];
  const SHAPE_KEYS = SHAPES.map(s => s.k);
  const isShape = k => SHAPE_KEYS.includes(k);
  const ALL = TOOLS.concat(SHAPES.map(s => Object.assign({ pts: 1 }, s)));
  const tdef = k => ALL.find(t => t.k === k);
  const PALETTE = ['#f5c542', '#ff9800', '#ef5350', '#e91e63', '#ab47bc', '#7e57c2', '#5b8cff', '#2196f3', '#00bcd4', '#26a69a', '#66bb6a', '#cddc39', '#ffffff', '#b0bec5', '#78909c', '#000000'];
  const FIB = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];

  // ---------- shared state (tool bar) ----------
  let bar = null, stylePop = null, shapePop = null, cfgPop = null;
  let tool = 'cursor', shapeTool = store.get('drawShape', 'thumbup'), hidden = false;
  let defColor = store.get('drawColor', '#f5c542'), defWidth = store.get('drawWidth', 2), defStyle = store.get('drawStyle', 'solid');
  let shownTools = store.get('drawTools', TOOLS.map(t => t.k));
  const layers = [];
  let active = null, looping = false, busyLayer = null;

  function kick() { if (!looping) { looping = true; requestAnimationFrame(loop); } }
  function loop() {
    looping = false;
    let again = false;
    for (const L of layers) if (L._tick()) again = true;
    if (again) kick();
  }
  const alpha = (hex, a) => {
    if (!/^#[0-9a-f]{6}$/i.test(hex)) return hex;
    const n = parseInt(hex.slice(1), 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
  };
  const lum = hex => { const n = parseInt((hex || '#000000').slice(1), 16); return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255; };
  const inkOn = hex => (lum(hex) > 0.6 ? '#111' : '#fff');

  // ---------- one drawing layer per chart window ----------
  function layer(o) {
    const { chart, getMain, getBars, getTfSec, wrap } = o;
    const getDec = o.getDec || (() => null);
    const getBg = o.getBg || (() => '#0f1419');
    const canvas = document.createElement('canvas');
    canvas.className = 'draw-canvas';
    wrap.appendChild(canvas);
    const ctx = canvas.getContext('2d');
    const props = document.createElement('div');
    props.className = 'drawprops hidden';
    wrap.appendChild(props);

    let symId = null, list = [], sel = null, creating = null, drag = null, ghost = null, hover = null, measure = null;
    let settle = 0, dirty = true, lastSig = '', over = false, fat = 0, tapped = null, tookLast = false;   // fat: extra reach for fingers

    // ----- coordinates -----
    function timeToLogical(t) {
      const b = getBars(), n = b.length, s = getTfSec();
      if (!n) return null;
      if (t <= b[0].time) return (t - b[0].time) / s;
      if (t >= b[n - 1].time) return n - 1 + (t - b[n - 1].time) / s;
      let lo = 0, hi = n - 1;
      while (hi - lo > 1) { const m = (lo + hi) >> 1; if (b[m].time <= t) lo = m; else hi = m; }
      return lo + (t - b[lo].time) / (b[hi].time - b[lo].time);
    }
    function logicalToTime(l) {
      const b = getBars(), n = b.length, s = getTfSec();
      if (l <= 0) return b[0].time + l * s;
      if (l >= n - 1) return b[n - 1].time + (l - (n - 1)) * s;
      const i = Math.floor(l);
      return b[i].time + (l - i) * (b[i + 1].time - b[i].time);
    }
    function toXY(pt) {
      const l = timeToLogical(pt.t);
      const x = l == null ? null : chart.timeScale().logicalToCoordinate(l);
      const y = getMain().priceToCoordinate(pt.p);
      return x == null || y == null ? null : { x, y };
    }
    function fromXY(x, y) {
      const l = chart.timeScale().coordinateToLogical(x);
      const p = getMain().coordinateToPrice(y);
      if (l == null || p == null || !getBars().length) return null;
      return { t: logicalToTime(l), p };
    }
    const paneW = () => wrap.clientWidth - chart.priceScale('right').width();
    const paneH = () => wrap.clientHeight - chart.timeScale().height();
    const fmtP = p => fmtPrice(p, getDec());

    // ----- render -----
    function resize() {
      const dpr = window.devicePixelRatio || 1;
      canvas.width = wrap.clientWidth * dpr; canvas.height = wrap.clientHeight * dpr;
      canvas.style.width = wrap.clientWidth + 'px'; canvas.style.height = wrap.clientHeight + 'px';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      dirty = true; kick();
    }
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);
    resize();

    function dash(d) { ctx.setLineDash(d.style === 'dash' ? [8, 5] : d.style === 'dot' ? [2, 4] : []); }
    function geom(d) { const P = d.pts.map(toXY); return P.some(p => !p) ? null : P; }
    function extend(a, b, W, H) {
      const dx = b.x - a.x, dy = b.y - a.y;
      if (Math.abs(dx) < 1e-9 && Math.abs(dy) < 1e-9) return b;
      let k = 1e6;
      if (dx > 0) k = Math.min(k, (W - a.x) / dx); else if (dx < 0) k = Math.min(k, -a.x / dx);
      if (dy > 0) k = Math.min(k, (H - a.y) / dy); else if (dy < 0) k = Math.min(k, -a.y / dy);
      return { x: a.x + dx * k, y: a.y + dy * k };
    }
    function chanOffset(P) {
      const [a, b, c] = P;
      const dx = b.x - a.x;
      const yOn = Math.abs(dx) < 1e-9 ? a.y : a.y + (b.y - a.y) * (c.x - a.x) / dx;
      return c.y - yOn;
    }
    const shapeSize = d => 12 + d.width * 4;
    function drawShape(d, p) {
      const S = shapeSize(d), h = S / 2;
      ctx.setLineDash([]); ctx.lineJoin = 'round'; ctx.lineCap = 'round';
      ctx.lineWidth = Math.max(1.5, S / 12);
      const path = pts => { ctx.beginPath(); pts.forEach(([x, y], i) => (i ? ctx.lineTo(p.x + x * h, p.y + y * h) : ctx.moveTo(p.x + x * h, p.y + y * h))); ctx.closePath(); };
      switch (d.type) {
        case 'thumbup': case 'thumbdown': {
          ctx.save(); ctx.translate(p.x, p.y); if (d.type === 'thumbdown') ctx.rotate(Math.PI);
          const k = S / 20; ctx.scale(k, k); ctx.translate(-10, -10);
          ctx.lineWidth = 1.6;
          ctx.beginPath(); ctx.rect(2.5, 9, 3.5, 8.5); ctx.fill();
          ctx.beginPath(); ctx.moveTo(7, 9); ctx.lineTo(10, 2.5); ctx.bezierCurveTo(12, 2.5, 12.4, 4, 12, 5.5); ctx.lineTo(11.4, 8);
          ctx.lineTo(16.2, 8); ctx.bezierCurveTo(17.4, 8, 18, 9, 17.8, 10); ctx.lineTo(16.5, 16.3); ctx.bezierCurveTo(16.3, 17.1, 15.7, 17.5, 14.8, 17.5); ctx.lineTo(7, 17.5); ctx.closePath(); ctx.fill();
          ctx.restore(); break;
        }
        case 'arrowup': path([[0, -1], [0.75, -0.1], [0.3, -0.1], [0.3, 1], [-0.3, 1], [-0.3, -0.1], [-0.75, -0.1]]); ctx.fill(); break;
        case 'arrowdown': path([[0, 1], [0.75, 0.1], [0.3, 0.1], [0.3, -1], [-0.3, -1], [-0.3, 0.1], [-0.75, 0.1]]); ctx.fill(); break;
        case 'buy': path([[0, -1], [0.8, 0], [0.32, 0], [0.32, 1], [-0.32, 1], [-0.32, 0], [-0.8, 0]]); ctx.fill(); break;
        case 'sell': path([[0, 1], [0.8, 0], [0.32, 0], [0.32, -1], [-0.32, -1], [-0.32, 0], [-0.8, 0]]); ctx.fill(); break;
        case 'stop': {
          const a = 0.42;
          path([[-a, -1], [a, -1], [1, -a], [1, a], [a, 1], [-a, 1], [-1, a], [-1, -a]]); ctx.fill();
          ctx.strokeStyle = inkOn(d.color); ctx.lineWidth = Math.max(2, S / 8);
          ctx.beginPath(); ctx.moveTo(p.x - h * 0.55, p.y); ctx.lineTo(p.x + h * 0.55, p.y); ctx.stroke(); break;
        }
        case 'check': {
          ctx.beginPath(); ctx.arc(p.x, p.y, h, 0, Math.PI * 2); ctx.fill();
          ctx.strokeStyle = inkOn(d.color); ctx.lineWidth = Math.max(2, S / 8);
          ctx.beginPath(); ctx.moveTo(p.x - h * 0.45, p.y); ctx.lineTo(p.x - h * 0.1, p.y + h * 0.38); ctx.lineTo(p.x + h * 0.5, p.y - h * 0.35); ctx.stroke(); break;
        }
        case 'mark': {
          ctx.lineWidth = Math.max(2, S / 9);
          ctx.beginPath(); ctx.moveTo(p.x - h * 0.8, p.y + h * 0.8); ctx.lineTo(p.x + h * 0.6, p.y - h * 0.6); ctx.stroke();
          path([[0.95, -0.95], [0.95, -0.1], [0.1, -0.95]]); ctx.fill(); break;
        }
        case 'lplabel': case 'rplabel': {
          const t = fmtP(d.pts[0].p), fs = 10 + d.width;
          ctx.font = `600 ${fs}px Segoe UI, sans-serif`;
          const w = ctx.measureText(t).width + 12, hh = fs + 8, tip = hh / 2;
          ctx.beginPath();
          if (d.type === 'lplabel') { ctx.moveTo(p.x, p.y); ctx.lineTo(p.x + tip, p.y - hh / 2); ctx.lineTo(p.x + tip + w, p.y - hh / 2); ctx.lineTo(p.x + tip + w, p.y + hh / 2); ctx.lineTo(p.x + tip, p.y + hh / 2); }
          else { ctx.moveTo(p.x, p.y); ctx.lineTo(p.x - tip, p.y - hh / 2); ctx.lineTo(p.x - tip - w, p.y - hh / 2); ctx.lineTo(p.x - tip - w, p.y + hh / 2); ctx.lineTo(p.x - tip, p.y + hh / 2); }
          ctx.closePath(); ctx.fill();
          ctx.fillStyle = inkOn(d.color); ctx.textBaseline = 'middle';
          ctx.fillText(t, d.type === 'lplabel' ? p.x + tip + 6 : p.x - tip - w + 6, p.y + 0.5);
          ctx.textBaseline = 'alphabetic'; break;
        }
      }
      ctx.lineCap = 'butt';
    }
    function shapeBox(d, p) {
      if (d.type === 'lplabel' || d.type === 'rplabel') {
        const fs = 10 + d.width; ctx.font = `600 ${fs}px Segoe UI, sans-serif`;
        const w = ctx.measureText(fmtP(d.pts[0].p)).width + 12 + (fs + 8) / 2, hh = fs + 8;
        return d.type === 'lplabel' ? { x0: p.x, x1: p.x + w, y0: p.y - hh / 2, y1: p.y + hh / 2 } : { x0: p.x - w, x1: p.x, y0: p.y - hh / 2, y1: p.y + hh / 2 };
      }
      const h = shapeSize(d) / 2;
      return { x0: p.x - h, x1: p.x + h, y0: p.y - h, y1: p.y + h };
    }
    function drawOne(d, W, H, faint) {
      const P = geom(d);
      if (!P) return;
      ctx.globalAlpha = faint ? 0.55 : 1;
      ctx.strokeStyle = d.color; ctx.fillStyle = d.color; ctx.lineWidth = d.width;
      dash(d);
      ctx.beginPath();
      if (isShape(d.type)) drawShape(d, P[0]);
      else switch (d.type) {
        case 'trend': case 'arrow': ctx.moveTo(P[0].x, P[0].y); ctx.lineTo(P[1].x, P[1].y); ctx.stroke(); break;
        case 'ray': { const e = extend(P[0], P[1], W, H); ctx.moveTo(P[0].x, P[0].y); ctx.lineTo(e.x, e.y); ctx.stroke(); break; }
        case 'hline': ctx.moveTo(0, P[0].y); ctx.lineTo(W, P[0].y); ctx.stroke(); priceTag(d.pts[0].p, P[0].y, d.color, W); break;
        case 'vline': ctx.moveTo(P[0].x, 0); ctx.lineTo(P[0].x, H); ctx.stroke(); timeTag(d.pts[0].t, P[0].x, d.color, H); break;
        case 'rect': {
          const x = Math.min(P[0].x, P[1].x), y = Math.min(P[0].y, P[1].y), w = Math.abs(P[1].x - P[0].x), h = Math.abs(P[1].y - P[0].y);
          ctx.fillStyle = alpha(d.color, 0.14); ctx.fillRect(x, y, w, h); ctx.strokeRect(x, y, w, h); break;
        }
        case 'channel': {
          const off = P.length > 2 ? chanOffset(P) : 0;
          ctx.moveTo(P[0].x, P[0].y); ctx.lineTo(P[1].x, P[1].y);
          ctx.moveTo(P[0].x, P[0].y + off); ctx.lineTo(P[1].x, P[1].y + off); ctx.stroke();
          ctx.setLineDash([4, 4]); ctx.globalAlpha *= 0.6; ctx.beginPath();
          ctx.moveTo(P[0].x, P[0].y + off / 2); ctx.lineTo(P[1].x, P[1].y + off / 2); ctx.stroke(); ctx.globalAlpha = faint ? 0.55 : 1;
          ctx.fillStyle = alpha(d.color, 0.08); ctx.beginPath();
          ctx.moveTo(P[0].x, P[0].y); ctx.lineTo(P[1].x, P[1].y); ctx.lineTo(P[1].x, P[1].y + off); ctx.lineTo(P[0].x, P[0].y + off); ctx.closePath(); ctx.fill();
          break;
        }
        case 'fib': {
          const x0 = Math.min(P[0].x, P[1].x), x1 = Math.max(P[0].x, P[1].x);
          ctx.font = '11px Segoe UI, sans-serif';
          ctx.globalAlpha *= 0.5; ctx.setLineDash([3, 3]); ctx.beginPath(); ctx.moveTo(P[0].x, P[0].y); ctx.lineTo(P[1].x, P[1].y); ctx.stroke(); ctx.globalAlpha = faint ? 0.55 : 1;
          for (const l of FIB) {
            const price = d.pts[1].p - (d.pts[1].p - d.pts[0].p) * l;
            const y = getMain().priceToCoordinate(price);
            if (y == null) continue;
            dash(d); ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x1, y); ctx.stroke();
            ctx.fillStyle = d.color; ctx.fillText(`${l} (${fmtP(price)})`, x0 + 3, y - 3);
          }
          break;
        }
        case 'text': {
          const size = 10 + d.width * 3;
          ctx.font = `600 ${size}px Segoe UI, sans-serif`; ctx.textBaseline = 'middle';
          ctx.fillText(d.text || 'Text', P[0].x, P[0].y); ctx.textBaseline = 'alphabetic';
          break;
        }
      }
      if (d.type === 'arrow') {
        const a = P[0], b = P[1], ang = Math.atan2(b.y - a.y, b.x - a.x), L = 8 + d.width * 2;
        ctx.setLineDash([]); ctx.beginPath(); ctx.moveTo(b.x, b.y);
        ctx.lineTo(b.x - L * Math.cos(ang - 0.45), b.y - L * Math.sin(ang - 0.45));
        ctx.lineTo(b.x - L * Math.cos(ang + 0.45), b.y - L * Math.sin(ang + 0.45)); ctx.closePath(); ctx.fill();
      }
      ctx.setLineDash([]); ctx.globalAlpha = 1;
      if (d === sel || (creating && creating.d === d)) {
        const bg = getBg();
        for (const p of handles(d, P)) {
          ctx.beginPath(); ctx.arc(p.x, p.y, IS_ANDROID ? 8 : 4.5, 0, Math.PI * 2);
          ctx.fillStyle = bg === 'transparent' ? '#111' : bg; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = d.color; ctx.stroke();
        }
      }
    }
    function handles(d, P) {
      if (d.type === 'hline') return [{ x: Math.min(paneW() - 40, Math.max(40, paneW() / 2)), y: P[0].y }];
      if (d.type === 'vline') return [{ x: P[0].x, y: paneH() / 2 }];
      if (isShape(d.type) || d.type === 'text') return [];
      return P;
    }
    function tag(text, x, y, color) {
      ctx.font = '11px Segoe UI, sans-serif';
      const w = ctx.measureText(text).width + 8;
      ctx.fillStyle = color; ctx.fillRect(x, y - 8, w, 16);
      ctx.fillStyle = inkOn(color); ctx.fillText(text, x + 4, y + 4);
      return w;
    }
    function priceTag(p, y, color, W) {
      ctx.font = '11px Segoe UI, sans-serif';
      tag(fmtP(p), W - ctx.measureText(fmtP(p)).width - 10, y, color);
    }
    function fmtT(t, full) {
      const intra = getTfSec() < 86400;
      const d = new Date((t + (intra ? -new Date().getTimezoneOffset() * 60 : 0)) * 1000);
      return intra ? d.toISOString().slice(full ? 0 : 5, 16).replace('T', ' ') : d.toISOString().slice(0, 10);
    }
    function timeTag(t, x, color, H) {
      const s = fmtT(t);
      ctx.font = '11px Segoe UI, sans-serif';
      tag(s, x - (ctx.measureText(s).width + 8) / 2, H - 10, color);
    }
    // bars and price change between two points (hover, measuring)
    function spanText(a, b) {
      const la = timeToLogical(a.t), lb = timeToLogical(b.t);
      const n = la == null || lb == null ? 0 : Math.round(lb - la);
      const dp = b.p - a.p, pc = a.p ? dp / a.p * 100 : 0;
      return `${dp >= 0 ? '▲' : '▼'} ${dp >= 0 ? '+' : ''}${fmtP(dp)} (${fmtPct(pc)}) · ${Math.abs(n)} bar${Math.abs(n) === 1 ? '' : 's'}${n < 0 ? ' back' : ''}`;
    }
    const barsBetween = (a, b) => { const x = timeToLogical(a.t), y = timeToLogical(b.t); return x == null || y == null ? 0 : Math.abs(Math.round(y - x)); };
    const nBars = n => `${n} bar${n === 1 ? '' : 's'}`;
    // what a drawing is about, one line per fact; h = the point under the mouse (-1 = none)
    function infoLines(d, h) {
      const P = d.pts, a = P[0], b = P[1], T = tdef(d.type), out = [];
      const name = T.n.split(':')[0].replace(' (infinite line)', '');
      switch (d.type) {
        case 'trend': case 'ray': case 'arrow': out.push(spanText(a, b)); break;
        case 'rect': {
          const hi = Math.max(a.p, b.p), lo = Math.min(a.p, b.p);
          out.push(`High ${fmtP(hi)}   Low ${fmtP(lo)}`, `Range ${fmtP(hi - lo)} (${fmtPct(lo ? (hi - lo) / lo * 100 : 0, false)}) · ${nBars(barsBetween(a, b))}`);
          break;
        }
        case 'channel': {
          out.push(spanText(a, b));
          if (P.length > 2) {
            // channel width in price: third point against the first line, at the same bar
            const la = timeToLogical(a.t), lb = timeToLogical(b.t), lc = timeToLogical(P[2].t);
            const on = lb === la ? a.p : a.p + (b.p - a.p) * (lc - la) / (lb - la), w = Math.abs(P[2].p - on);
            out.push(`Channel width ${fmtP(w)} (${fmtPct(on ? w / on * 100 : 0, false)})`);
          }
          break;
        }
        case 'fib': {
          const hi = Math.max(a.p, b.p), lo = Math.min(a.p, b.p);
          out.push(`Range ${fmtP(lo)} – ${fmtP(hi)}`, spanText(a, b));
          break;
        }
        case 'hline': out.push(`Price ${fmtP(a.p)}`); break;
        case 'vline': out.push(fmtT(a.t, true)); break;
        default: out.push(name, `${fmtP(a.p)} · ${fmtT(a.t, true)}`);
      }
      if (h >= 0 && P[h] && P.length > 1) out.push(`Point ${h + 1}: ${fmtP(P[h].p)} · ${fmtT(P[h].t, true)}`);
      return out;
    }
    function infoBox(text, x, y, color) {
      const lines = [].concat(text);
      ctx.font = '12px Segoe UI, sans-serif';
      const w = Math.max(...lines.map(l => ctx.measureText(l).width)) + 16, h = lines.length * 16 + 8;
      let bx = x + 14, by = y + 14;
      if (fat) { bx = x - w / 2; by = y - h - 46; if (by < 4) by = y + 40; }      // clear of the finger
      if (bx + w > paneW() - 4) bx = x - w - 14;
      if (by + h > paneH() - 4) by = y - h - 14;
      bx = Math.max(4, Math.min(bx, paneW() - w - 4)); by = Math.max(4, by);
      ctx.fillStyle = 'rgba(20,24,32,.94)'; ctx.strokeStyle = color; ctx.lineWidth = 1; ctx.setLineDash([]);
      ctx.beginPath(); if (ctx.roundRect) ctx.roundRect(bx, by, w, h, 6); else ctx.rect(bx, by, w, h); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#e8edf3'; ctx.textBaseline = 'middle';
      lines.forEach((l, i) => ctx.fillText(l, bx + 8, by + 12.5 + i * 16)); ctx.textBaseline = 'alphabetic';
    }
    function render() {
      const W = paneW(), H = paneH();
      ctx.clearRect(0, 0, canvas.width, canvas.height);
      if (hidden || !getBars().length || !getMain()) return;
      ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.clip();
      for (const d of list) drawOne(d, W, H, false);
      if (creating) drawOne(creating.d, W, H, false);
      if (ghost) {
        if (ghost.dot) { const p = toXY(ghost.pt); if (p) { ctx.fillStyle = defColor; ctx.beginPath(); ctx.arc(p.x, p.y, 3.5, 0, Math.PI * 2); ctx.fill(); } }
        else drawOne(ghost.d, W, H, true);
      }
      // info box: while hovering, dragging or drawing
      const info = creating ? { d: creating.d, h: -1 } : drag ? { d: drag.d, h: drag.h } : hover;
      if (info && (creating || drag || list.includes(info.d))) {
        const at = info.m || toXY(info.d.pts[info.h >= 0 ? info.h : info.d.pts.length - 1]);
        if (at) infoBox(infoLines(info.d, info.h), at.x, at.y, info.d.color);
      }
      if (measure && measure.b) {
        const A = toXY(measure.a), B = toXY(measure.b);
        if (A && B) {
          const up = measure.b.p >= measure.a.p, col = up ? '#26a69a' : '#ef5350';
          ctx.fillStyle = alpha(col, 0.15); ctx.fillRect(Math.min(A.x, B.x), Math.min(A.y, B.y), Math.abs(B.x - A.x), Math.abs(B.y - A.y));
          ctx.strokeStyle = col; ctx.lineWidth = 1; ctx.setLineDash([4, 3]);
          ctx.beginPath(); ctx.moveTo(A.x, A.y); ctx.lineTo(B.x, B.y); ctx.stroke(); ctx.setLineDash([]);
          infoBox(spanText(measure.a, measure.b), B.x, B.y, col);
        }
      }
      ctx.restore();
    }
    // called by the shared animation loop; returns true while it needs more frames
    function tick() {
      // settle: the chart applies range changes on its own next draw, follow it for a few frames
      const live = over || drag || creating || measure || settle > 0;
      if (settle > 0) settle--;
      if (!dirty && !live) return false;
      if (getMain() && getBars().length) {
        const r = chart.timeScale().getVisibleLogicalRange();
        const b = getBars(), ref = b[b.length - 1].close;
        const sig = `${r && r.from.toFixed(3)},${r && r.to.toFixed(3)},${getMain().priceToCoordinate(ref)},${getMain().priceToCoordinate(ref * 1.01)},${wrap.clientWidth},${wrap.clientHeight}`;
        if (dirty || sig !== lastSig) { lastSig = sig; dirty = false; render(); }
      } else if (dirty) { dirty = false; ctx.clearRect(0, 0, canvas.width, canvas.height); }
      return !!live;
    }

    // ----- hit test -----
    function distSeg(p, a, b) {
      const dx = b.x - a.x, dy = b.y - a.y, L = dx * dx + dy * dy;
      let t = L ? ((p.x - a.x) * dx + (p.y - a.y) * dy) / L : 0;
      t = Math.max(0, Math.min(1, t));
      return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
    }
    function hit(x, y) {
      const m = { x, y }, W = paneW(), H = paneH(), HIT = 6 + fat;
      // handles of the selected drawing first, so its points can always be grabbed again
      const order = sel && list.includes(sel) ? [sel].concat(list.slice().reverse().filter(d => d !== sel)) : list.slice().reverse();
      for (const d of order) {
        const P = geom(d);
        if (!P) continue;
        const hs = handles(d, P);
        for (let j = 0; j < hs.length; j++) if (Math.hypot(hs[j].x - x, hs[j].y - y) <= HIT + 3 && (!fat || d === sel)) return { d, h: d.type === 'hline' || d.type === 'vline' ? -1 : j };
      }
      for (const d of order) {
        const P = geom(d);
        if (!P) continue;
        let near = false;
        if (isShape(d.type)) { const b = shapeBox(d, P[0]); near = x >= b.x0 - 3 && x <= b.x1 + 3 && y >= b.y0 - 3 && y <= b.y1 + 3; }
        else switch (d.type) {
          case 'trend': case 'arrow': near = distSeg(m, P[0], P[1]) <= HIT; break;
          case 'ray': near = distSeg(m, P[0], extend(P[0], P[1], W, H)) <= HIT; break;
          case 'hline': near = Math.abs(y - P[0].y) <= HIT; break;
          case 'vline': near = Math.abs(x - P[0].x) <= HIT; break;
          case 'rect': {
            const x0 = Math.min(P[0].x, P[1].x) - HIT, x1 = Math.max(P[0].x, P[1].x) + HIT, y0 = Math.min(P[0].y, P[1].y) - HIT, y1 = Math.max(P[0].y, P[1].y) + HIT;
            near = x >= x0 && x <= x1 && y >= y0 && y <= y1; break;
          }
          case 'channel': {
            const off = chanOffset(P);
            near = distSeg(m, P[0], P[1]) <= HIT || distSeg(m, { x: P[0].x, y: P[0].y + off }, { x: P[1].x, y: P[1].y + off }) <= HIT;
            break;
          }
          case 'fib': {
            const x0 = Math.min(P[0].x, P[1].x), x1 = Math.max(P[0].x, P[1].x), y0 = Math.min(P[0].y, P[1].y), y1 = Math.max(P[0].y, P[1].y);
            near = x >= x0 - HIT && x <= x1 + HIT && y >= y0 - HIT && y <= y1 + HIT; break;
          }
          case 'text': {
            ctx.font = `600 ${10 + d.width * 3}px Segoe UI, sans-serif`;
            const w = ctx.measureText(d.text || 'Text').width, h = 10 + d.width * 3;
            near = x >= P[0].x - 4 && x <= P[0].x + w + 4 && Math.abs(y - P[0].y) <= h / 2 + 4; break;
          }
        }
        if (near) return { d, h: -1 };
      }
      return null;
    }

    // ----- state -----
    const save = () => { if (symId) store.set('draw.' + symId, list); };
    function select(d) {
      if (d) for (const L of layers) if (L !== api) L._deselect();
      if (!d) hover = null;
      sel = d; dirty = true; kick(); showProps();
    }
    function remove(d) {
      list = list.filter(x => x !== d);
      if (sel === d) select(null);
      save(); dirty = true; kick();
    }
    function local(e) { const r = wrap.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
    const inPane = m => m.x >= 0 && m.y >= 0 && m.x < paneW() && m.y < paneH();
    const newDrawing = (type, pt) => {
      const sh = SHAPES.find(s => s.k === type);
      return { id: Date.now() + Math.random(), type, pts: [pt], color: sh && sh.col ? sh.col : defColor, width: type === 'text' ? 4 : isShape(type) ? 3 : defWidth, style: defStyle };
    };

    // ----- properties bar (selected drawing) -----
    props.innerHTML = `<input type="color" class="pc" title="Colour">` +
      `<span class="pwl">Width</span><select class="pw">${[1, 2, 3, 4, 5, 6].map(w => `<option value="${w}">${w}</option>`).join('')}</select>` +
      `<select class="ps" title="Line style"><option value="solid">━ Solid</option><option value="dash">╍ Dashed</option><option value="dot">┈ Dotted</option></select>` +
      `<button class="pt hidden" title="Edit text">Edit text</button>` +
      `<button class="pd" title="Remove (Delete key)">Remove</button>`;
    function showProps() {
      if (!sel) { props.classList.add('hidden'); return; }
      props.classList.remove('hidden');
      props.querySelector('.pc').value = /^#[0-9a-f]{6}$/i.test(sel.color) ? sel.color : '#ffffff';
      props.querySelector('.pw').value = String(sel.width);
      props.querySelector('.ps').value = sel.style || 'solid';
      const lineLess = isShape(sel.type) || sel.type === 'text';
      props.querySelector('.ps').classList.toggle('hidden', lineLess);
      props.querySelector('.pt').classList.toggle('hidden', sel.type !== 'text');
      props.querySelector('.pwl').textContent = lineLess ? 'Size' : 'Width';
    }
    props.addEventListener('pointerdown', e => e.stopPropagation());
    props.querySelector('.pc').addEventListener('input', e => { if (sel) { sel.color = e.target.value; setDefault({ color: sel.color }); save(); dirty = true; kick(); } });
    props.querySelector('.pw').addEventListener('change', e => { if (sel) { sel.width = +e.target.value; if (!isShape(sel.type) && sel.type !== 'text') setDefault({ width: sel.width }); save(); dirty = true; kick(); } });
    props.querySelector('.ps').addEventListener('change', e => { if (sel) { sel.style = e.target.value; setDefault({ style: sel.style }); save(); dirty = true; kick(); } });
    props.querySelector('.pt').addEventListener('click', () => sel && editText(sel));
    props.querySelector('.pd').addEventListener('click', () => sel && remove(sel));

    function editText(d) {
      const P = toXY(d.pts[0]);
      if (!P) return;
      const inp = document.createElement('input');
      inp.className = 'draw-text-input'; inp.value = d.text || '';
      inp.style.left = P.x + 'px'; inp.style.top = (P.y - 14) + 'px'; inp.style.color = d.color;
      wrap.appendChild(inp); inp.focus(); inp.select();
      const done = ok => {
        if (!inp.parentNode) return;
        if (ok) d.text = inp.value.trim() || 'Text';
        inp.remove();
        if (!d.text) d.text = 'Text';
        save(); dirty = true; kick();
      };
      inp.addEventListener('pointerdown', e => e.stopPropagation());
      inp.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') done(true); if (e.key === 'Escape') done(false); });
      inp.addEventListener('blur', () => done(true));
    }

    // ----- pointer -----
    const curTool = () => (tool === 'shapes' ? shapeTool : tool);
    function onDown(e) {
      // returns true when the drawing layer takes the press (the chart must not pan)
      if (e.button !== 0 || hidden) return false;
      const touch = e.pointerType === 'touch';
      fat = touch ? 10 : 0; tapped = null;
      const m = local(e);
      if (!inPane(m) || !getBars().length || !getMain()) return false;
      const t = curTool();
      if (t === 'measure') {
        const pt = fromXY(m.x, m.y);
        if (!pt) return false;
        measure = { a: pt, b: null }; busyLayer = api; kick();
        return true;
      }
      if (t !== 'cursor') {
        const pt = fromXY(m.x, m.y);
        if (!pt) return true;
        const T = tdef(t);
        ghost = null;
        if (!creating) {
          const d = newDrawing(t, pt);
          if (T.pts === 1) {
            if (t === 'text') d.text = 'Text';
            list.push(d); save(); setTool('cursor'); select(d);
            if (t === 'text') { if (touch) tapped = { edit: d, m }; else editText(d); }
            return true;
          }
          d.pts.push(Object.assign({}, pt));
          creating = { d, n: T.pts, start: m, step: 1, touch, fresh: true };
          busyLayer = api;
        } else if (creating.touch) {
          // finger: this press sets the next point, it can still be dragged until it lifts
          creating.start = m; creating.d.pts[creating.d.pts.length - 1] = pt;
        } else {
          creating.step++;
          if (creating.step < creating.n) creating.d.pts.push(Object.assign({}, pt));
          else finishCreate();
        }
        dirty = true; kick();
        return true;
      }
      const h = hit(m.x, m.y);
      // finger: the first tap selects (decided when it lifts, so panning over a drawing still
      // works); a selected drawing can then be moved
      if (touch && (!h || h.d !== sel)) { tapped = { d: h && h.d, m, t: Date.now() }; if (hover) { hover = null; dirty = true; kick(); } return false; }
      if (h) {
        select(h.d);
        drag = { d: h.d, h: h.h, start: m, touch, orig: h.d.pts.map(p => Object.assign({}, p)), origXY: h.d.pts.map(toXY), moved: false };
        busyLayer = api; hover = null;
        try { wrap.setPointerCapture(e.pointerId); } catch (x) { }
        kick();
        return true;
      }
      if (sel) select(null);
      return false;
    }
    function finishCreate() {
      const d = creating.d;
      creating = null; busyLayer = null;
      list.push(d); save(); setTool('cursor'); select(d);
    }
    function onMove(e) {
      const m = local(e);
      if (measure) { const pt = fromXY(m.x, m.y); if (pt) { measure.b = pt; dirty = true; } return; }
      if (creating) {
        const pt = fromXY(m.x, m.y);
        if (pt) { creating.d.pts[creating.d.pts.length - 1] = pt; dirty = true; }
        return;
      }
      if (drag) {
        const dx = m.x - drag.start.x, dy = m.y - drag.start.y;
        if (Math.abs(dx) + Math.abs(dy) > (drag.touch ? 8 : 2)) drag.moved = true;
        if (!drag.moved) return;
        const d = drag.d;
        if (drag.h >= 0) {
          const pt = fromXY(m.x, m.y);
          if (pt) d.pts[drag.h] = pt;
        } else {
          d.pts = drag.origXY.map((p, i) => (p ? fromXY(p.x + dx, p.y + dy) : null) || drag.orig[i]);
        }
        dirty = true;
        return;
      }
      if (e.pointerType === 'touch') return;          // no hovering with a finger
      if (hidden || !inPane(m) || !getBars().length) { if (ghost || hover) { ghost = null; hover = null; dirty = true; } wrap.style.cursor = ''; return; }
      const t = curTool();
      if (t !== 'cursor' && t !== 'measure') {
        // the line follows the mouse before the first click
        const pt = fromXY(m.x, m.y);
        if (pt) {
          const T = tdef(t);
          if (T.pts === 1) { const d = newDrawing(t, pt); if (t === 'text') d.text = 'Text'; ghost = { d }; }
          else ghost = { dot: true, pt };
          dirty = true;
        }
        wrap.style.cursor = 'crosshair';
        return;
      }
      if (t === 'measure') { wrap.style.cursor = 'crosshair'; return; }
      const h = hit(m.x, m.y);
      const nh = h ? { d: h.d, m, h: h.h } : null;
      if (hover || nh) dirty = true;
      hover = nh;
      wrap.style.cursor = h ? (h.h >= 0 ? 'grab' : 'move') : '';
    }
    function onUp(e) {
      if (measure) { measure = null; busyLayer = null; dirty = true; kick(); return; }
      if (creating) {
        // press-drag-release also works for 2-point tools
        const m = local(e);
        if (creating.touch) {
          const far = Math.hypot(m.x - creating.start.x, m.y - creating.start.y) > 10;
          const first = creating.fresh; creating.fresh = false;
          if (first && !far) return;                    // a tap: only the first point is set
          creating.step++;
          if (creating.step < creating.n) creating.d.pts.push(Object.assign({}, creating.d.pts[creating.d.pts.length - 1]));
          else finishCreate();
          dirty = true; kick();
          return;
        }
        if (creating.step === 1 && creating.n === 2 && Math.hypot(m.x - creating.start.x, m.y - creating.start.y) > 8) finishCreate();
        return;
      }
      if (drag) {
        if (drag.moved) save();
        else if (drag.touch && drag.h < 0) select(null);      // tap on the selected drawing: let it go
        if (drag.touch) hover = sel ? { d: drag.d, h: drag.h } : null;
        try { wrap.releasePointerCapture(e.pointerId); } catch (x) { }
        drag = null; busyLayer = null; dirty = true; kick();
      }
    }

    // capture phase: decide before the chart sees the press
    let took = false;
    const ui = e => e.target.closest('button, input, select, .drawprops');     // star, properties bar
    wrap.addEventListener('pointerdown', e => {
      if (ui(e)) { took = false; return; }
      if (!e.isPrimary) { if (took) e.stopPropagation(); tapped = null; return; }
      took = tookLast = onDown(e);
      if (took) { e.stopPropagation(); e.preventDefault(); }
    }, true);
    for (const ev of ['mousedown', 'mouseup', 'click']) wrap.addEventListener(ev, e => { if (took) { e.stopPropagation(); if (ev === 'mousedown') e.preventDefault(); } }, true);
    for (const ev of ['touchstart', 'touchmove', 'touchend', 'touchcancel']) wrap.addEventListener(ev, e => {
      if (took && !ui(e)) { e.stopPropagation(); if (e.cancelable) e.preventDefault(); }
    }, { capture: true, passive: false });
    // finger lifted without moving: select the drawing under it and show its info
    wrap.addEventListener('pointerup', e => {
      const t = tapped; tapped = null;
      if (!t || !e.isPrimary) return;
      const m = local(e);
      if (t.edit) return editText(t.edit);
      if (Math.hypot(m.x - t.m.x, m.y - t.m.y) > 10 || Date.now() - t.t > 300) return;
      if (t.d) { select(t.d); hover = { d: t.d, m, h: -1 }; tookLast = true; dirty = true; kick(); }
      else if (sel || hover) { select(null); hover = null; tookLast = true; }
    });
    wrap.addEventListener('dblclick', e => {
      const m = local(e), h = hit(m.x, m.y);
      if (h && h.d.type === 'text') { e.stopPropagation(); editText(h.d); }
    }, true);
    wrap.addEventListener('pointerenter', () => { over = true; kick(); });
    wrap.addEventListener('pointerleave', e => { over = false; if (e.pointerType === 'touch') return; if (ghost || hover) { ghost = null; hover = null; dirty = true; kick(); } });
    wrap.addEventListener('pointermove', e => { if (!busyLayer) { onMove(e); if (dirty) kick(); } });

    const api = {
      setSymbol(id) {
        symId = id; creating = null; drag = null; ghost = null; hover = null; measure = null;
        list = store.get('draw.' + id, []).filter(d => d && Array.isArray(d.pts) && d.pts.length && tdef(d.type));
        select(null); dirty = true; kick();
      },
      refresh() { dirty = true; settle = 4; kick(); },
      destroy() {
        ro.disconnect(); canvas.remove(); props.remove();
        const i = layers.indexOf(api); if (i >= 0) layers.splice(i, 1);
        if (active === api) active = layers[0] || null;
        if (busyLayer === api) busyLayer = null;
      },
      // used by the tool bar
      busy: () => !!(drag || creating || measure),
      tookTap: () => tookLast,
      _tick: tick,
      _move: onMove, _up: onUp,
      _deselect() { if (sel) { sel = null; showProps(); dirty = true; kick(); } },
      _cancel() { creating = null; ghost = null; measure = null; dirty = true; kick(); },
      _sel: () => sel,
      _apply(p) { if (!sel) return; Object.assign(sel, p); if (isShape(sel.type) && p.style) delete sel.style; save(); showProps(); dirty = true; kick(); },
      _remove() { if (sel) remove(sel); },
      _clear() { if (list.length && confirm(`Remove all ${list.length} drawing(s) on this symbol?`)) { list = []; select(null); save(); dirty = true; kick(); } },
      _hide() { select(null); dirty = true; kick(); },
    };
    layers.push(api);
    if (!active) active = api;
    return api;
  }

  // ---------- tool bar ----------
  function setTool(k) {
    tool = k;
    for (const L of layers) L._cancel();
    if (!bar) return;
    bar.querySelectorAll('[data-tool]').forEach(b => b.classList.toggle('on', b.dataset.tool === tool));
    const sb = bar.querySelector('[data-tool="shapes"]');
    if (sb) sb.innerHTML = SV((tool === 'shapes' ? SHAPES.find(s => s.k === shapeTool) : TOOLS.find(t => t.k === 'shapes')).svg) + '<i class="caret"></i>';
  }
  function setDefault(p) {
    if (p.color) { defColor = p.color; store.set('drawColor', defColor); }
    if (p.width) { defWidth = p.width; store.set('drawWidth', defWidth); }
    if (p.style) { defStyle = p.style; store.set('drawStyle', defStyle); }
    renderStyleBtn();
  }
  function renderStyleBtn() {
    const b = bar && bar.querySelector('#drawStyleBtn');
    if (!b) return;
    const da = defStyle === 'dash' ? '4 3' : defStyle === 'dot' ? '1.2 2.6' : '';
    b.innerHTML = `<span class="sw" style="background:${defColor}"></span>` +
      `<svg viewBox="0 0 20 8" class="lw"><line x1="1" y1="4" x2="19" y2="4" style="stroke:${defColor};stroke-width:${Math.min(defWidth, 5)}px;${da ? `stroke-dasharray:${da};` : ''}stroke-linecap:butt"/></svg>`;
  }
  function closePops(except) {
    let any = false;
    for (const p of [stylePop, shapePop, cfgPop]) if (p && p !== except && !p.classList.contains('hidden')) { p.classList.add('hidden'); any = true; }
    return any;
  }
  function placePop(pop, btn) {
    const r = btn.getBoundingClientRect();
    if (IS_PHONE && !document.body.classList.contains('land')) {                       // the bar lies along the bottom: open above it
      pop.style.left = Math.max(8, Math.min(r.left, window.innerWidth - pop.offsetWidth - 8)) + 'px';
      pop.style.top = Math.max(8, bar.getBoundingClientRect().top - pop.offsetHeight - 6) + 'px';
      return;
    }
    pop.style.left = (r.right + 6) + 'px';
    pop.style.top = Math.max(IS_PHONE ? 6 : 50, Math.min(r.top, window.innerHeight - pop.offsetHeight - 8)) + 'px';
  }
  function toggle(pop, btn, fill) {
    const show = pop.classList.contains('hidden');
    closePops(pop);
    if (!show) { pop.classList.add('hidden'); return; }
    fill(); pop.classList.remove('hidden'); placePop(pop, btn);
  }
  function fillStylePop() {
    const s = active && active._sel();
    const c = s ? s.color : defColor, w = s ? s.width : defWidth, st = s ? s.style || 'solid' : defStyle;
    stylePop.innerHTML = `<div class="pop-head">${s ? 'Selected drawing' : 'New drawings'}</div>` +
      `<div class="swatches">${PALETTE.map(p => `<button class="swb ${p === c ? 'on' : ''}" data-c="${p}" style="background:${p}" title="${p}"></button>`).join('')}</div>` +
      `<label class="row">Custom <input type="color" class="cc" value="${/^#[0-9a-f]{6}$/i.test(c) ? c : '#ffffff'}"></label>` +
      `<div class="pop-head">Thickness</div><div class="opts">${[1, 2, 3, 4, 5].map(x => `<button class="ob ${x === w ? 'on' : ''}" data-w="${x}" title="${x}px"><svg viewBox="0 0 24 10"><line x1="2" y1="5" x2="22" y2="5" stroke="currentColor" stroke-width="${x}"/></svg></button>`).join('')}</div>` +
      `<div class="pop-head">Line type</div><div class="opts">${[['solid', ''], ['dash', '5 3'], ['dot', '1.5 3']].map(([k, d]) => `<button class="ob ${k === st ? 'on' : ''}" data-s="${k}" title="${k === 'solid' ? 'Solid' : k === 'dash' ? 'Dashed' : 'Dotted'}"><svg viewBox="0 0 24 10"><line x1="2" y1="5" x2="22" y2="5" stroke="currentColor" stroke-width="2" ${d ? `stroke-dasharray="${d}"` : ''}/></svg></button>`).join('')}</div>`;
  }
  function applyStyle(p) {
    setDefault(p);
    if (active && active._sel()) active._apply(p);
    fillStylePop();
  }
  function fillShapePop() {
    shapePop.innerHTML = SHAPES.map(s => `<button class="mi ${s.k === shapeTool && tool === 'shapes' ? 'on' : ''}" data-shape="${s.k}">${SV(s.svg).replace('<svg', `<svg style="color:${s.col || 'currentColor'}"`)}<span>${s.n}</span></button>`).join('');
  }
  function fillCfgPop() {
    cfgPop.innerHTML = '<div class="pop-head">Tools in the bar</div>' +
      TOOLS.filter(t => t.k !== 'cursor').map(t => `<label class="row"><input type="checkbox" data-k="${t.k}" ${shownTools.includes(t.k) ? 'checked' : ''}> ${SV(t.svg)} ${t.n.split(':')[0]}</label>`).join('') +
      '<div class="pop-foot"><button class="lnk" data-act="all">All</button></div>';
  }
  function renderBar() {
    bar.innerHTML = TOOLS.filter(t => t.k === 'cursor' || shownTools.includes(t.k)).map(t =>
      `<button data-tool="${t.k}" title="${t.n}">${SV(t.svg)}${t.k === 'shapes' ? '<i class="caret"></i>' : ''}</button>`).join('') +
      `<div class="dsep"></div>` +
      `<button id="drawStyleBtn" class="stylebtn" title="Colour, thickness and line type"></button>` +
      `<button id="drawHide" class="${hidden ? 'on' : ''}" title="Hide / show drawings"><svg viewBox="0 0 20 20"><path d="M1 10s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6z" fill="none"/><circle cx="10" cy="10" r="2.6"/></svg></button>` +
      `<button id="drawClear" title="Remove all drawings on this symbol (active window)"><svg viewBox="0 0 20 20"><path d="M4 6h12M8 6V4h4v2M6 6l1 11h6l1-11" fill="none"/></svg></button>` +
      `<div class="dgrow"></div>` +
      `<button id="drawCfg" title="Choose the tools shown in this bar"><svg viewBox="0 0 20 20"><circle cx="10" cy="10" r="3" fill="none" stroke="currentColor" stroke-width="1.6"/><path d="M10 1.5v3M10 15.5v3M1.5 10h3M15.5 10h3M4 4l2 2M14 14l2 2M4 16l2-2M14 6l2-2"/></svg></button>`;
    renderStyleBtn(); setTool(tool);
  }

  function init(opts) {
    bar = opts.bar;
    const mk = cls => { const d = document.createElement('div'); d.className = 'drawpop hidden ' + cls; document.body.appendChild(d); d.addEventListener('pointerdown', e => e.stopPropagation()); return d; };
    stylePop = mk('style'); shapePop = mk('shapes'); cfgPop = mk('cfg');
    renderBar();
    bar.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b) return;
      e.stopPropagation();
      if (b.dataset.tool === 'shapes') { toggle(shapePop, b, fillShapePop); return; }
      if (b.dataset.tool) { closePops(); setTool(b.dataset.tool === tool && tool !== 'cursor' ? 'cursor' : b.dataset.tool); return; }
      if (b.id === 'drawStyleBtn') toggle(stylePop, b, fillStylePop);
      else if (b.id === 'drawCfg') toggle(cfgPop, b, fillCfgPop);
      else if (b.id === 'drawHide') { hidden = !hidden; b.classList.toggle('on', hidden); for (const L of layers) L._hide(); }
      else if (b.id === 'drawClear') { if (active) active._clear(); }
    });
    shapePop.addEventListener('click', e => {
      const b = e.target.closest('[data-shape]');
      if (!b) return;
      shapeTool = b.dataset.shape; store.set('drawShape', shapeTool);
      shapePop.classList.add('hidden'); setTool('shapes');
    });
    stylePop.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.c) applyStyle({ color: b.dataset.c });
      else if (b.dataset.w) applyStyle({ width: +b.dataset.w });
      else if (b.dataset.s) applyStyle({ style: b.dataset.s });
    });
    stylePop.addEventListener('input', e => { if (e.target.classList.contains('cc')) { setDefault({ color: e.target.value }); if (active && active._sel()) active._apply({ color: e.target.value }); } });
    cfgPop.addEventListener('change', e => {
      const k = e.target.dataset.k;
      if (!k) return;
      shownTools = e.target.checked ? [...new Set(shownTools.concat(k))] : shownTools.filter(x => x !== k);
      store.set('drawTools', shownTools);
      if (!shownTools.includes(tool) && tool !== 'cursor') tool = 'cursor';
      renderBar();
    });
    cfgPop.addEventListener('click', e => {
      if (e.target.dataset.act !== 'all') return;
      shownTools = TOOLS.map(t => t.k); store.set('drawTools', shownTools); renderBar(); fillCfgPop();
    });
    document.addEventListener('pointerdown', () => closePops());
    window.addEventListener('pointermove', e => { if (busyLayer && e.isPrimary) busyLayer._move(e); });
    window.addEventListener('pointerup', e => { if (busyLayer && e.isPrimary) busyLayer._up(e); });
    window.addEventListener('pointercancel', e => { if (busyLayer) busyLayer._up(e); });
    document.addEventListener('keydown', e => {
      if (!document.getElementById('page-watch').classList.contains('active')) return;
      if (document.activeElement && /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) return;
      if ((e.key === 'Delete' || e.key === 'Backspace') && active && active._sel()) { e.preventDefault(); active._remove(); }
      else if (e.key === 'Escape') { closePops(); setTool('cursor'); for (const L of layers) L._deselect(); }
    });
  }
  function setActive(L) { active = L; }
  // Back button (Android): close a popup, else drop the tool, else deselect
  function back() {
    if (closePops()) return true;
    if (tool !== 'cursor') { setTool('cursor'); return true; }
    if (active && active._sel()) { active._deselect(); return true; }
    return false;
  }
  return { init, layer, setActive, back, idle: () => setTool('cursor') };
})();
