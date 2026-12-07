// draw.js - drawing tools on top of the chart (lightweight-charts has none).
// Points are stored as { t: bar time, p: price }, so drawings follow zoom / scroll and keep
// their place when the timeframe changes. Saved per symbol.
'use strict';

const Draw = (() => {
  const TOOLS = [
    { k: 'cursor', n: 'Cursor (Esc)', svg: '<path d="M5 3l12 7-5 1.5L9.5 17z" fill="currentColor"/>' },
    { k: 'trend', n: 'Trend line', pts: 2, svg: '<line x1="3" y1="17" x2="17" y2="3"/><circle cx="3.5" cy="16.5" r="1.6"/><circle cx="16.5" cy="3.5" r="1.6"/>' },
    { k: 'ray', n: 'Ray', pts: 2, svg: '<line x1="3" y1="15" x2="19" y2="4"/><circle cx="3.5" cy="14.7" r="1.6"/>' },
    { k: 'hline', n: 'Horizontal line', pts: 1, svg: '<line x1="1" y1="10" x2="19" y2="10"/>' },
    { k: 'vline', n: 'Vertical line', pts: 1, svg: '<line x1="10" y1="1" x2="10" y2="19"/>' },
    { k: 'rect', n: 'Rectangle', pts: 2, svg: '<rect x="3" y="5" width="14" height="10" rx="1"/>' },
    { k: 'channel', n: 'Parallel channel', pts: 3, svg: '<line x1="2" y1="12" x2="14" y2="4"/><line x1="6" y1="17" x2="18" y2="9"/>' },
    { k: 'fib', n: 'Fibonacci retracement', pts: 2, svg: '<line x1="2" y1="3" x2="18" y2="3"/><line x1="2" y1="8" x2="18" y2="8"/><line x1="2" y1="12" x2="18" y2="12"/><line x1="2" y1="17" x2="18" y2="17"/>' },
    { k: 'arrow', n: 'Arrow', pts: 2, svg: '<line x1="3" y1="17" x2="16" y2="4"/><path d="M9 4h7v7" fill="none"/>' },
    { k: 'text', n: 'Text', pts: 1, svg: '<path d="M4 4h12M10 4v13" />' },
  ];
  const FIB = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1];
  const HIT = 6;

  let chart, getMain, getBars, getTfSec, wrap, canvas, ctx, bar, props;
  let symId = null, list = [], sel = null, tool = 'cursor', creating = null, drag = null, hidden = false;
  let defColor = store.get('drawColor', '#f5c542'), defWidth = store.get('drawWidth', 2);
  let dirty = true, lastSig = '';

  // ---------- coordinates ----------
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
  const paneH = () => wrap.clientHeight - chart.timeScale().height() - 22;

  // ---------- render ----------
  function resize() {
    const dpr = window.devicePixelRatio || 1;
    canvas.width = wrap.clientWidth * dpr; canvas.height = wrap.clientHeight * dpr;
    canvas.style.width = wrap.clientWidth + 'px'; canvas.style.height = wrap.clientHeight + 'px';
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    dirty = true;
  }
  function dash(d) { ctx.setLineDash(d.style === 'dash' ? [8, 5] : d.style === 'dot' ? [2, 4] : []); }
  function alpha(hex, a) {
    const n = parseInt(hex.slice(1), 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
  }
  function geom(d) {
    // pixel points; for a channel the 3rd point becomes the offset of the parallel line
    const P = d.pts.map(toXY);
    if (P.some(p => !p)) return null;
    return P;
  }
  function extend(a, b, W, H) {
    // from a through b to the pane edge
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
  function drawOne(d, W, H) {
    const P = geom(d);
    if (!P) return;
    ctx.strokeStyle = d.color; ctx.fillStyle = d.color; ctx.lineWidth = d.width;
    dash(d);
    ctx.beginPath();
    switch (d.type) {
      case 'trend': case 'arrow': ctx.moveTo(P[0].x, P[0].y); ctx.lineTo(P[1].x, P[1].y); ctx.stroke(); break;
      case 'ray': { const e = extend(P[0], P[1], W, H); ctx.moveTo(P[0].x, P[0].y); ctx.lineTo(e.x, e.y); ctx.stroke(); break; }
      case 'hline': ctx.moveTo(0, P[0].y); ctx.lineTo(W, P[0].y); ctx.stroke(); priceTag(d.pts[0].p, P[0].y, d.color, W); break;
      case 'vline': ctx.moveTo(P[0].x, 0); ctx.lineTo(P[0].x, H); ctx.stroke(); break;
      case 'rect': {
        const x = Math.min(P[0].x, P[1].x), y = Math.min(P[0].y, P[1].y), w = Math.abs(P[1].x - P[0].x), h = Math.abs(P[1].y - P[0].y);
        ctx.fillStyle = alpha(d.color, 0.14); ctx.fillRect(x, y, w, h); ctx.strokeRect(x, y, w, h); break;
      }
      case 'channel': {
        const off = P.length > 2 ? chanOffset(P) : 0;
        ctx.moveTo(P[0].x, P[0].y); ctx.lineTo(P[1].x, P[1].y);
        ctx.moveTo(P[0].x, P[0].y + off); ctx.lineTo(P[1].x, P[1].y + off); ctx.stroke();
        ctx.setLineDash([4, 4]); ctx.globalAlpha = 0.6; ctx.beginPath();
        ctx.moveTo(P[0].x, P[0].y + off / 2); ctx.lineTo(P[1].x, P[1].y + off / 2); ctx.stroke(); ctx.globalAlpha = 1;
        ctx.fillStyle = alpha(d.color, 0.08); ctx.beginPath();
        ctx.moveTo(P[0].x, P[0].y); ctx.lineTo(P[1].x, P[1].y); ctx.lineTo(P[1].x, P[1].y + off); ctx.lineTo(P[0].x, P[0].y + off); ctx.closePath(); ctx.fill();
        break;
      }
      case 'fib': {
        const x0 = Math.min(P[0].x, P[1].x), x1 = Math.max(P[0].x, P[1].x);
        ctx.setLineDash([]); ctx.font = '11px Segoe UI, sans-serif';
        ctx.globalAlpha = 0.5; ctx.beginPath(); ctx.moveTo(P[0].x, P[0].y); ctx.lineTo(P[1].x, P[1].y); dash(d); ctx.stroke(); ctx.globalAlpha = 1;
        for (const l of FIB) {
          const price = d.pts[1].p - (d.pts[1].p - d.pts[0].p) * l;
          const y = getMain().priceToCoordinate(price);
          if (y == null) continue;
          dash(d); ctx.beginPath(); ctx.moveTo(x0, y); ctx.lineTo(x1, y); ctx.stroke();
          ctx.fillStyle = d.color; ctx.fillText(`${l} (${fmtPrice(price)})`, x0 + 3, y - 3);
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
    ctx.setLineDash([]);
    if (d === sel || (creating && creating.d === d)) {
      for (const p of handles(d, P)) {
        ctx.beginPath(); ctx.arc(p.x, p.y, 4.5, 0, Math.PI * 2);
        ctx.fillStyle = '#0f1419'; ctx.fill(); ctx.lineWidth = 2; ctx.strokeStyle = d.color; ctx.stroke();
      }
    }
  }
  function handles(d, P) {
    if (d.type === 'hline') return [{ x: Math.min(paneW() - 40, Math.max(40, paneW() / 2)), y: P[0].y }];
    if (d.type === 'vline') return [{ x: P[0].x, y: paneH() / 2 }];
    return P;
  }
  function priceTag(p, y, color, W) {
    const t = fmtPrice(p);
    ctx.font = '11px Segoe UI, sans-serif';
    const w = ctx.measureText(t).width + 8;
    ctx.fillStyle = color; ctx.fillRect(W - w - 2, y - 8, w, 16);
    ctx.fillStyle = '#0f1419'; ctx.fillText(t, W - w + 2, y + 4);
  }
  function render() {
    const W = paneW(), H = paneH();
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (hidden || !getBars().length || !getMain()) return;
    ctx.save(); ctx.beginPath(); ctx.rect(0, 0, W, H); ctx.clip();
    for (const d of list) drawOne(d, W, H);
    if (creating && !list.includes(creating.d)) drawOne(creating.d, W, H);
    ctx.restore();
  }
  function loop() {
    if (chart && getMain() && getBars().length) {
      const r = chart.timeScale().getVisibleLogicalRange();
      const b = getBars(), ref = b[b.length - 1].close;
      const sig = `${r && r.from.toFixed(3)},${r && r.to.toFixed(3)},${getMain().priceToCoordinate(ref)},${getMain().priceToCoordinate(ref * 1.01)},${wrap.clientWidth},${wrap.clientHeight}`;
      if (dirty || sig !== lastSig) { lastSig = sig; dirty = false; render(); }
    }
    requestAnimationFrame(loop);
  }

  // ---------- hit test ----------
  function distSeg(p, a, b) {
    const dx = b.x - a.x, dy = b.y - a.y, L = dx * dx + dy * dy;
    let t = L ? ((p.x - a.x) * dx + (p.y - a.y) * dy) / L : 0;
    t = Math.max(0, Math.min(1, t));
    return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
  }
  function hit(x, y) {
    const m = { x, y }, W = paneW(), H = paneH();
    for (let i = list.length - 1; i >= 0; i--) {
      const d = list[i], P = geom(d);
      if (!P) continue;
      const hs = handles(d, P);
      for (let j = 0; j < hs.length; j++) if (Math.hypot(hs[j].x - x, hs[j].y - y) <= HIT + 2) return { d, h: d.type === 'hline' || d.type === 'vline' ? -1 : j };
      let near = false;
      switch (d.type) {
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

  // ---------- state ----------
  function save() { if (symId) store.set('draw.' + symId, list); }
  function select(d) { sel = d; dirty = true; showProps(); }
  function remove(d) {
    list = list.filter(x => x !== d);
    if (sel === d) select(null);
    save(); dirty = true;
  }
  function setTool(k) {
    tool = k; creating = null; dirty = true;
    bar.querySelectorAll('[data-tool]').forEach(b => b.classList.toggle('on', b.dataset.tool === tool));
    wrap.style.cursor = tool === 'cursor' ? '' : 'crosshair';
  }
  function local(e) { const r = wrap.getBoundingClientRect(); return { x: e.clientX - r.left, y: e.clientY - r.top }; }
  const inPane = m => m.x >= 0 && m.y >= 0 && m.x < paneW() && m.y < paneH();

  // ---------- properties bar ----------
  function showProps() {
    if (!sel) { props.classList.add('hidden'); return; }
    props.classList.remove('hidden');
    props.querySelector('.pc').value = sel.color;
    props.querySelector('.pw').value = String(sel.width);
    props.querySelector('.ps').value = sel.style || 'solid';
    props.querySelector('.pt').classList.toggle('hidden', sel.type !== 'text');
    props.querySelector('.pwl').textContent = sel.type === 'text' ? 'Size' : 'Width';
  }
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
      save(); dirty = true;
    };
    inp.addEventListener('keydown', e => { e.stopPropagation(); if (e.key === 'Enter') done(true); if (e.key === 'Escape') done(false); });
    inp.addEventListener('blur', () => done(true));
  }

  // ---------- mouse ----------
  function onDown(e) {
    if (e.button !== 0 || hidden) return;
    const m = local(e);
    if (!inPane(m) || !getBars().length) return;
    if (tool !== 'cursor') {
      e.stopPropagation(); e.preventDefault();
      const pt = fromXY(m.x, m.y);
      if (!pt) return;
      const T = TOOLS.find(t => t.k === tool);
      if (!creating) {
        const d = { id: Date.now() + Math.random(), type: tool, pts: [pt], color: defColor, width: tool === 'text' ? 4 : defWidth, style: 'solid' };
        if (T.pts === 1) {
          if (tool === 'text') d.text = 'Text';
          list.push(d); save(); setTool('cursor'); select(d);
          if (tool === 'text' || d.type === 'text') editText(d);
          return;
        }
        d.pts.push(Object.assign({}, pt));
        creating = { d, n: T.pts, start: m, step: 1 };
      } else {
        creating.step++;
        if (creating.step < creating.n) { creating.d.pts.push(Object.assign({}, pt)); }
        else finishCreate();
      }
      dirty = true;
      return;
    }
    const h = hit(m.x, m.y);
    if (h) {
      e.stopPropagation(); e.preventDefault();
      select(h.d);
      drag = { d: h.d, h: h.h, start: m, orig: h.d.pts.map(p => Object.assign({}, p)), origXY: h.d.pts.map(toXY), moved: false };
    } else if (sel) select(null);
  }
  function finishCreate() {
    const d = creating.d;
    creating = null;
    list.push(d); save(); setTool('cursor'); select(d);
  }
  function onMove(e) {
    const m = local(e);
    if (creating) {
      const pt = fromXY(m.x, m.y);
      if (pt) { creating.d.pts[creating.d.pts.length - 1] = pt; dirty = true; }
      return;
    }
    if (drag) {
      const dx = m.x - drag.start.x, dy = m.y - drag.start.y;
      if (Math.abs(dx) + Math.abs(dy) > 2) drag.moved = true;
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
    if (tool === 'cursor' && !hidden && inPane(m)) {
      const h = hit(m.x, m.y);
      wrap.style.cursor = h ? (h.h >= 0 ? 'grab' : 'move') : '';
    }
  }
  function onUp(e) {
    if (creating) {
      // press-drag-release also works for 2-point tools
      const m = local(e);
      if (creating.step === 1 && creating.n === 2 && Math.hypot(m.x - creating.start.x, m.y - creating.start.y) > 8) finishCreate();
      return;
    }
    if (drag) { if (drag.moved) save(); drag = null; }
  }

  // ---------- public ----------
  function init(opts) {
    ({ chart, getMain, getBars, getTfSec } = opts);
    wrap = opts.wrap; bar = opts.bar; props = opts.props;
    canvas = document.createElement('canvas');
    canvas.className = 'draw-canvas';
    wrap.appendChild(canvas);
    ctx = canvas.getContext('2d');
    new ResizeObserver(resize).observe(wrap);
    resize();

    bar.innerHTML = TOOLS.map(t => `<button data-tool="${t.k}" title="${t.n}"><svg viewBox="0 0 20 20">${t.svg}</svg></button>`).join('') +
      `<div class="dsep"></div>` +
      `<label class="dcolor" title="Colour for new drawings"><input type="color" id="drawDefColor" value="${defColor}"></label>` +
      `<button id="drawHide" title="Hide / show drawings"><svg viewBox="0 0 20 20"><path d="M1 10s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6z" fill="none"/><circle cx="10" cy="10" r="2.6"/></svg></button>` +
      `<button id="drawClear" title="Remove all drawings on this symbol"><svg viewBox="0 0 20 20"><path d="M4 6h12M8 6V4h4v2M6 6l1 11h6l1-11" fill="none"/></svg></button>`;
    bar.addEventListener('click', e => {
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.tool) setTool(b.dataset.tool === tool && tool !== 'cursor' ? 'cursor' : b.dataset.tool);
      else if (b.id === 'drawHide') { hidden = !hidden; b.classList.toggle('on', hidden); select(null); dirty = true; }
      else if (b.id === 'drawClear') {
        if (list.length && confirm(`Remove all ${list.length} drawing(s) on this symbol?`)) { list = []; select(null); save(); dirty = true; }
      }
    });
    bar.querySelector('#drawDefColor').addEventListener('input', e => {
      defColor = e.target.value; store.set('drawColor', defColor);
      if (sel) { sel.color = defColor; save(); dirty = true; showProps(); }
    });

    props.innerHTML = `<input type="color" class="pc" title="Colour">` +
      `<span class="pwl">Width</span><select class="pw">${[1, 2, 3, 4, 5, 6].map(w => `<option value="${w}">${w}</option>`).join('')}</select>` +
      `<select class="ps" title="Line style"><option value="solid">Solid</option><option value="dash">Dashed</option><option value="dot">Dotted</option></select>` +
      `<button class="pt hidden" title="Edit text">Edit text</button>` +
      `<button class="pd" title="Remove (Delete key)">Remove</button>`;
    props.querySelector('.pc').addEventListener('input', e => { if (sel) { sel.color = e.target.value; defColor = sel.color; store.set('drawColor', defColor); bar.querySelector('#drawDefColor').value = defColor; save(); dirty = true; } });
    props.querySelector('.pw').addEventListener('change', e => { if (sel) { sel.width = +e.target.value; if (sel.type !== 'text') { defWidth = sel.width; store.set('drawWidth', defWidth); } save(); dirty = true; } });
    props.querySelector('.ps').addEventListener('change', e => { if (sel) { sel.style = e.target.value; save(); dirty = true; } });
    props.querySelector('.pt').addEventListener('click', () => sel && editText(sel));
    props.querySelector('.pd').addEventListener('click', () => sel && remove(sel));

    // capture phase: decide before the chart sees the press
    for (const ev of ['pointerdown', 'mousedown']) wrap.addEventListener(ev, e => {
      if (ev === 'mousedown') { if (wrap._took) { e.stopPropagation(); e.preventDefault(); } return; }
      wrap._took = false;
      const before = !!(drag || creating) || tool !== 'cursor';
      onDown(e);
      wrap._took = before || !!drag || !!creating;
    }, true);
    wrap.addEventListener('dblclick', e => {
      const m = local(e), h = hit(m.x, m.y);
      if (h && h.d.type === 'text') { e.stopPropagation(); editText(h.d); }
    }, true);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    document.addEventListener('keydown', e => {
      if (!document.getElementById('page-watch').classList.contains('active')) return;
      if (document.activeElement && /INPUT|SELECT|TEXTAREA/.test(document.activeElement.tagName)) return;
      if ((e.key === 'Delete' || e.key === 'Backspace') && sel) { e.preventDefault(); remove(sel); }
      else if (e.key === 'Escape') { if (creating) { creating = null; dirty = true; } setTool('cursor'); select(null); }
    });
    setTool('cursor');
    requestAnimationFrame(loop);
  }
  function setSymbol(id) {
    symId = id; creating = null; drag = null;
    list = store.get('draw.' + id, []).filter(d => d && Array.isArray(d.pts) && d.pts.length);
    select(null); dirty = true;
  }
  const refresh = () => { dirty = true; };
  return { init, setSymbol, refresh };
})();
