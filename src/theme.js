// theme.js - chart colour schemes + the app colour theme (backgrounds with gradients / patterns).
'use strict';

// ---------- chart colour schemes ----------
function scheme(k, n, o) {
  const s = Object.assign({ k, n, grid: '#1b232d', text: '#9aa7b6', border: '#2a3442', up: '#26a69a', down: '#ef5350' }, o);
  s.upBody = s.upBody || s.up; s.downBody = s.downBody || s.down;
  s.upBorder = s.upBorder || s.up; s.downBorder = s.downBorder || s.down;
  s.upWick = s.upWick || s.upBorder; s.downWick = s.downWick || s.downBorder;
  s.line = s.line || s.up;
  return s;
}
const CHART_SCHEMES = [
  scheme('midnight', 'Midnight', { bg: '#0f1419', line: '#5b8cff' }),
  scheme('tvdark', 'Trading Dark', { bg: '#131722', grid: '#1e222d', text: '#b2b5be', border: '#2a2e39', up: '#089981', down: '#f23645', line: '#2962ff' }),
  scheme('tvlight', 'Trading Light', { bg: '#ffffff', grid: '#f0f3fa', text: '#131722', border: '#e0e3eb', up: '#089981', down: '#f23645', line: '#2962ff' }),
  scheme('yob', 'Yellow on Black', { bg: '#000000', grid: '#1f1f0a', text: '#ffd600', border: '#3a3a10', up: '#ffd600', down: '#ffd600', upBody: '#000000', line: '#ffd600' }),
  scheme('gob', 'Green on Black', { bg: '#000000', grid: '#0d260d', text: '#00ff00', border: '#0f400f', up: '#00ff00', down: '#ffffff', upBody: '#000000', upBorder: '#00ff00', downBody: '#ffffff', downBorder: '#00ff00', downWick: '#00ff00', line: '#00ff00' }),
  scheme('bow', 'Black on White', { bg: '#ffffff', grid: '#e8e8e8', text: '#000000', border: '#c8c8c8', up: '#000000', down: '#000000', upBody: '#ffffff', line: '#000000' }),
  scheme('cow', 'Color on White', { bg: '#ffffff', grid: '#eceff1', text: '#37474f', border: '#cfd8dc', up: '#26a69a', down: '#ef5350', line: '#1e88e5' }),
  scheme('mono', 'Monochrome', { bg: '#121212', grid: '#1f1f1f', text: '#bdbdbd', border: '#333333', up: '#e0e0e0', down: '#5f5f5f', line: '#e0e0e0' }),
  scheme('ocean', 'Ocean', { bg: '#0a1929', grid: '#132f4c', text: '#8fb3d9', border: '#1e4976', up: '#00bcd4', down: '#ff6e6e', line: '#00bcd4' }),
  scheme('soldark', 'Solarized Dark', { bg: '#002b36', grid: '#073642', text: '#93a1a1', border: '#0b4a5a', up: '#859900', down: '#dc322f', line: '#268bd2' }),
  scheme('sollight', 'Solarized Light', { bg: '#fdf6e3', grid: '#eee8d5', text: '#586e75', border: '#d9d2bf', up: '#859900', down: '#dc322f', line: '#268bd2' }),
  scheme('nord', 'Nord', { bg: '#2e3440', grid: '#3b4252', text: '#d8dee9', border: '#4c566a', up: '#a3be8c', down: '#bf616a', line: '#88c0d0' }),
  scheme('paper', 'Paper', { bg: '#f4ecd8', grid: '#e6dcc3', text: '#5b4636', border: '#d4c7a8', up: '#2e7d32', down: '#b71c1c', line: '#5b4636' }),
  scheme('neon', 'Neon', { bg: '#0d0221', grid: '#1a0b3d', text: '#c0a7ff', border: '#2d1b69', up: '#39ff14', down: '#ff2079', line: '#00f0ff' }),
  scheme('contrast', 'High Contrast', { bg: '#000000', grid: '#262626', text: '#ffffff', border: '#555555', up: '#00ff66', down: '#ff1744', line: '#ffffff' }),
  scheme('blue', 'Blue / Orange', { bg: '#0e1621', grid: '#18222f', text: '#a9b7c6', border: '#263445', up: '#2196f3', down: '#ff9800', line: '#2196f3' }),
  scheme('clear', 'See-through (app background)', { bg: 'transparent', grid: 'rgba(128,128,128,.14)', text: '', border: 'rgba(128,128,128,.3)', line: '#5b8cff' }),
];
CHART_SCHEMES.unshift({ k: 'auto', n: 'Follow app theme' });      // colours come from the app theme
const chartScheme = k => (k === 'auto' ? Theme.autoScheme() : CHART_SCHEMES.find(s => s.k === k) || CHART_SCHEMES[1]);

// ---------- app theme ----------
const APP_THEMES = [
  { k: 'midnight', n: 'Midnight', v: { bg: '#0f1419', panel: '#161c24', panel2: '#1c2430', line: '#2a3442', text: '#d6dde6', muted: '#7d8a9a', accent: '#2962ff', accent2: '#5b8cff' }, b: { bg: 'solid', c2: '#1a2433', c3: '#5b8cff' } },
  { k: 'graphite', n: 'Graphite', v: { bg: '#17181b', panel: '#1f2125', panel2: '#272a2f', line: '#33363c', text: '#e2e4e8', muted: '#8a8f98', accent: '#7c8aa5', accent2: '#a0adc6' }, b: { bg: 'noise', c2: '#24262b', c3: '#ffffff' } },
  { k: 'ocean', n: 'Deep Ocean', v: { bg: '#06141f', panel: '#0b2030', panel2: '#10293d', line: '#1b3a52', text: '#d3e7f5', muted: '#6f93ad', accent: '#00a8cc', accent2: '#4fd1ec' }, b: { bg: 'gradient', c2: '#0b3a52', c3: '#4fd1ec', angle: 160 } },
  { k: 'aurora', n: 'Aurora', v: { bg: '#0b1020', panel: '#121a30', panel2: '#18223d', line: '#263252', text: '#e0e6ff', muted: '#8590b5', accent: '#1de9b6', accent2: '#7c4dff' }, b: { bg: 'blend', c2: '#1de9b6', c3: '#7c4dff' } },
  { k: 'sunset', n: 'Sunset', v: { bg: '#1a0f1f', panel: '#24152a', panel2: '#2e1b35', line: '#432a4c', text: '#f7e4ea', muted: '#a8879a', accent: '#ff7043', accent2: '#ffab91' }, b: { bg: 'gradient', c2: '#4a1a2c', c3: '#ff7043', angle: 135 } },
  { k: 'violet', n: 'Violet Night', v: { bg: '#1e1b2e', panel: '#262238', panel2: '#2e2a44', line: '#3d3858', text: '#ecebf5', muted: '#9590b0', accent: '#bd93f9', accent2: '#d6bcfa' }, b: { bg: 'dots', c2: '#2a2440', c3: '#bd93f9', strength: 0.12 } },
  { k: 'nord', n: 'Nord', v: { bg: '#2e3440', panel: '#343b48', panel2: '#3b4252', line: '#4c566a', text: '#eceff4', muted: '#9aa3b5', accent: '#5e81ac', accent2: '#88c0d0' }, b: { bg: 'solid', c2: '#3b4252', c3: '#88c0d0' } },
  { k: 'forest', n: 'Forest', v: { bg: '#0f1a14', panel: '#15241b', panel2: '#1b2e22', line: '#2a4433', text: '#dcefe2', muted: '#7fa08b', accent: '#43a047', accent2: '#81c784' }, b: { bg: 'stripes', c2: '#13261a', c3: '#81c784', angle: 45, strength: 0.06 } },
  { k: 'carbon', n: 'Carbon', v: { bg: '#121212', panel: '#1a1a1a', panel2: '#222222', line: '#2f2f2f', text: '#e6e6e6', muted: '#8c8c8c', accent: '#ff5252', accent2: '#ff8a80' }, b: { bg: 'checker', c2: '#161616', c3: '#ffffff', strength: 0.03 } },
  { k: 'light', n: 'Light', v: { bg: '#f4f6f9', panel: '#ffffff', panel2: '#eef1f5', line: '#d9dee5', text: '#1d2733', muted: '#6b7785', accent: '#2962ff', accent2: '#1e53e5' }, b: { bg: 'solid', c2: '#e3e9f2', c3: '#2962ff' } },
  { k: 'paper', n: 'Paper', v: { bg: '#f5f0e6', panel: '#fbf7ef', panel2: '#efe7d8', line: '#dccfb6', text: '#3b3024', muted: '#857560', accent: '#a0522d', accent2: '#c0703f' }, b: { bg: 'grid', c2: '#ece3d1', c3: '#a0522d', strength: 0.07 } },
  { k: 'contrast', n: 'High Contrast', v: { bg: '#000000', panel: '#0a0a0a', panel2: '#151515', line: '#444444', text: '#ffffff', muted: '#bdbdbd', accent: '#ffd600', accent2: '#ffea00' }, b: { bg: 'solid', c2: '#111111', c3: '#ffd600' } },
];
const BG_STYLES = [['solid', 'Solid colour'], ['gradient', 'Gradient (2 colours)'], ['blend', 'Blended colours'], ['stripes', 'Stripes'], ['dots', 'Dots'], ['grid', 'Grid'], ['checker', 'Checker'], ['waves', 'Waves'], ['noise', 'Grain']];

const Theme = (() => {
  let t = null;
  const preset = k => APP_THEMES.find(x => x.k === k) || APP_THEMES[0];
  function fromPreset(k) {
    const p = preset(k);
    return { preset: p.k, bg: p.b.bg, c1: p.v.bg, c2: p.b.c2, c3: p.b.c3, angle: p.b.angle || 135, strength: p.b.strength || 0.1, see: 0 };
  }
  const rgba = (hex, a) => {
    const n = parseInt(String(hex).slice(1), 16);
    return `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`;
  };
  const svgUrl = s => `url("data:image/svg+xml,${encodeURIComponent(s)}")`;
  function background(o) {
    const a = o.c1, b = o.c2, c = o.c3, ang = o.angle, pc = rgba(c, o.strength);
    const grad = `linear-gradient(${ang}deg, ${a}, ${b})`;
    switch (o.bg) {
      case 'gradient': return grad;
      case 'blend': return `radial-gradient(circle at 12% 18%, ${rgba(b, 0.45)}, transparent 50%), radial-gradient(circle at 88% 28%, ${rgba(c, 0.4)}, transparent 52%), radial-gradient(circle at 55% 95%, ${rgba(b, 0.3)}, transparent 55%), ${a}`;
      case 'stripes': return `repeating-linear-gradient(${ang}deg, ${pc} 0 2px, transparent 2px 16px), ${grad}`;
      case 'dots': return `radial-gradient(${pc} 1.3px, transparent 1.8px) 0 0 / 18px 18px, ${grad}`;
      case 'grid': return `linear-gradient(${pc} 1px, transparent 1px) 0 0 / 26px 26px, linear-gradient(90deg, ${pc} 1px, transparent 1px) 0 0 / 26px 26px, ${grad}`;
      case 'checker': return `conic-gradient(${pc} 25%, transparent 0 50%, ${pc} 0 75%, transparent 0) 0 0 / 36px 36px, ${grad}`;
      case 'waves': return svgUrl(`<svg xmlns="http://www.w3.org/2000/svg" width="80" height="24"><path d="M0 12 Q20 0 40 12 T80 12" fill="none" stroke="${pc}" stroke-width="1.5"/></svg>`) + ` 0 0 / 80px 24px, ${grad}`;
      case 'noise': return svgUrl(`<svg xmlns="http://www.w3.org/2000/svg" width="160" height="160"><filter id="n"><feTurbulence type="fractalNoise" baseFrequency=".85" numOctaves="2" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 ${parseInt(c.slice(1, 3), 16) / 255} 0 0 0 0 ${parseInt(c.slice(3, 5), 16) / 255} 0 0 0 0 ${parseInt(c.slice(5, 7), 16) / 255} 0 0 0 ${Math.min(1, o.strength * 3)} 0"/></filter><rect width="100%" height="100%" filter="url(#n)"/></svg>`) + `, ${grad}`;
      default: return a;
    }
  }
  // colour between a and b (0 = a, 1 = b)
  function mix(a, b, k) {
    const f = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)), x = f(a), y = f(b);
    return '#' + x.map((v, i) => Math.round(v + (y[i] - v) * k).toString(16).padStart(2, '0')).join('');
  }
  let auto = null;
  function autoScheme() {
    if (auto) return auto;
    const v = preset(t.preset).v, bg = t.c1;
    return (auto = scheme('auto', 'Follow app theme', { bg, grid: mix(bg, v.accent2, 0.1), text: mix(v.muted, v.text, 0.5), border: mix(bg, v.accent2, 0.3), line: v.accent2,
      up: lumOf(bg) > 0.5 ? '#089981' : '#26a69a', down: lumOf(bg) > 0.5 ? '#f23645' : '#ef5350' }));
  }
  function apply() {
    auto = null;
    const p = preset(t.preset), r = document.documentElement.style;
    for (const [k, v] of Object.entries(p.v)) r.setProperty('--' + k, v);
    const op = 1 - t.see;
    r.setProperty('--panel', rgba(p.v.panel, op));
    r.setProperty('--panel2', rgba(p.v.panel2, Math.min(1, op + 0.15)));
    r.setProperty('--bg', t.c1);
    r.setProperty('--pop', p.v.panel2);
    // box colours: the theme's own panels with a touch of its two accents
    const v = p.v;
    r.setProperty('--box', rgba(mix(v.panel, v.accent, 0.07), op));
    r.setProperty('--boxline', mix(v.line, v.accent, 0.28));
    r.setProperty('--head', `linear-gradient(100deg, ${rgba(mix(v.panel2, v.accent, 0.34), Math.min(1, op + 0.2))}, ${rgba(mix(v.panel2, v.accent2, 0.1), Math.min(1, op + 0.2))})`);
    r.setProperty('--headtext', mix(v.text, v.accent2, 0.25));
    r.setProperty('--strip', `linear-gradient(90deg, ${rgba(mix(v.panel, v.accent, 0.13), op)}, ${rgba(v.panel, op)} 45%, ${rgba(mix(v.panel, v.accent2, 0.1), op)})`);
    r.setProperty('--soft', rgba(v.accent, 0.18));
    r.setProperty('--onaccent', lumOf(v.accent) > 0.55 ? '#111111' : '#ffffff');
    try { if (window.RUMTAndroid) window.RUMTAndroid.bars(mix(v.panel, v.accent, 0.1), lumOf(v.panel) > 0.5); } catch (e) { }
    document.body.style.background = background(t);
    document.body.style.backgroundAttachment = 'fixed';
    document.body.classList.toggle('light', lumOf(p.v.bg) > 0.5);
    store.set('theme', t);
    if (typeof Watch !== 'undefined' && Watch.onTheme) Watch.onTheme();
  }
  const lumOf = hex => { const n = parseInt(hex.slice(1), 16); return (0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255)) / 255; };

  // ---------- settings panel ----------
  let pop = null;
  function fill() {
    pop.innerHTML = `<div class="pop-head">App colour theme</div>` +
      `<div class="themes">${APP_THEMES.map(p => `<button class="thb ${p.k === t.preset ? 'on' : ''}" data-p="${p.k}" style="background:${background(fromPreset(p.k))};color:${p.v.text}"><span style="background:${p.v.accent}"></span>${p.n}</button>`).join('')}</div>` +
      `<div class="pop-head">Background</div>` +
      `<label class="row">Style <select data-f="bg">${BG_STYLES.map(([k, n]) => `<option value="${k}" ${k === t.bg ? 'selected' : ''}>${n}</option>`).join('')}</select></label>` +
      `<div class="row cols"><label>Colour 1 <input type="color" data-f="c1" value="${t.c1}"></label><label>Colour 2 <input type="color" data-f="c2" value="${t.c2}"></label><label>Pattern / blend <input type="color" data-f="c3" value="${t.c3}"></label></div>` +
      `<label class="row">Angle <input type="range" min="0" max="360" step="5" data-f="angle" value="${t.angle}"><b>${t.angle}°</b></label>` +
      `<label class="row">Pattern strength <input type="range" min="0.02" max="0.4" step="0.01" data-f="strength" value="${t.strength}"><b>${Math.round(t.strength * 100)}%</b></label>` +
      `<label class="row">See-through panels <input type="range" min="0" max="0.7" step="0.05" data-f="see" value="${t.see}"><b>${Math.round(t.see * 100)}%</b></label>` +
      `<div class="pop-foot"><button class="lnk" data-act="reset">Reset this theme</button></div>` +
      `<div class="pop-head">Performance</div>` +
      `<label class="row chkrow"><input type="checkbox" data-f="saver" ${Perf.saver ? 'checked' : ''}> CPU saver</label>` +
      `<div class="note">Charts refresh every 1 s on 1m, 5 s on 2m–15m, 10 s on 30m–4h and 60 s on 1D and longer; windows you are not using at half that speed; nothing while the app is ${IS_ANDROID ? 'off the screen' : 'minimised'}. Off = every price change is drawn at once (more CPU and battery).</div>`;
  }
  function init() {
    t = Object.assign(fromPreset('midnight'), store.get('theme', {}));
    if (!APP_THEMES.some(p => p.k === t.preset)) t = fromPreset('midnight');
    apply();
    const btn = document.getElementById('themeBtn');
    pop = document.createElement('div');
    pop.className = 'themepop hidden';
    document.body.appendChild(pop);
    btn.addEventListener('click', e => {
      e.stopPropagation();
      if (pop.classList.contains('hidden')) { fill(); pop.classList.remove('hidden'); } else pop.classList.add('hidden');
    });
    pop.addEventListener('pointerdown', e => e.stopPropagation());
    pop.addEventListener('click', e => {
      e.stopPropagation();
      const b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.p) { t = fromPreset(b.dataset.p); apply(); fill(); }
      else if (b.dataset.act === 'reset') { t = fromPreset(t.preset); apply(); fill(); }
    });
    const onField = e => {
      const f = e.target.dataset.f;
      if (!f) return;
      if (f === 'saver') { Perf.setSaver(e.target.checked); if (typeof Watch !== 'undefined' && Watch.onPerf) Watch.onPerf(); return; }
      t[f] = ['angle', 'strength', 'see'].includes(f) ? +e.target.value : e.target.value;
      apply();
      const lab = e.target.parentNode.querySelector('b');
      if (lab) lab.textContent = f === 'angle' ? t.angle + '°' : Math.round(t[f] * 100) + '%';
    };
    pop.addEventListener('input', onField);
    pop.addEventListener('change', onField);
    document.addEventListener('pointerdown', () => pop.classList.add('hidden'));
  }
  const textColor = () => getComputedStyle(document.documentElement).getPropertyValue('--text').trim() || '#d6dde6';
  const close = () => { const was = !!pop && !pop.classList.contains('hidden'); if (was) pop.classList.add('hidden'); return was; };
  return { init, textColor, autoScheme, close };
})();

// Android's web view has no colour dialog: a small one of our own (three sliders).
if (IS_ANDROID) (() => {
  const toHsl = hex => {
    const [r, g, b] = [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
    const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
    if (!d) return [0, 0, Math.round(l * 100)];
    const s = d / (1 - Math.abs(2 * l - 1));
    const h = mx === r ? ((g - b) / d + 6) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
    return [Math.round(h * 60), Math.round(s * 100), Math.round(l * 100)];
  };
  const toHex = (h, s, l) => {
    s /= 100; l /= 100;
    const f = n => { const k = (n + h / 30) % 12; return Math.round(255 * (l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0'); };
    return '#' + f(0) + f(8) + f(4);
  };
  const box = document.createElement('div');
  box.className = 'colpick hidden';
  box.innerHTML = '<div class="cpcard"><div class="pop-head">Pick a colour</div><div class="cpnow"></div>' +
    ['Hue', 'Colour', 'Light'].map((n, i) => `<label class="row">${n} <input type="range" min="0" max="${i ? 100 : 359}" data-i="${i}"></label>`).join('') +
    '<button class="btn">Done</button></div>';
  document.body.appendChild(box);
  let target = null, v = [0, 0, 0];
  const show = () => { box.querySelector('.cpnow').style.background = toHex(...v); };
  const close = () => { box.classList.add('hidden'); target = null; };
  document.addEventListener('click', e => {
    if (e.target.type !== 'color') return;
    e.preventDefault(); e.stopPropagation();
    target = e.target; v = toHsl(target.value);
    box.querySelectorAll('input').forEach((n, i) => { n.value = v[i]; });
    show(); box.classList.remove('hidden');
  }, true);
  box.addEventListener('pointerdown', e => e.stopPropagation());
  box.addEventListener('input', e => {
    v[+e.target.dataset.i] = +e.target.value; show();
    if (target) { target.value = toHex(...v); target.dispatchEvent(new Event('input', { bubbles: true })); }
  });
  box.addEventListener('click', e => { e.stopPropagation(); if (e.target === box || e.target.className === 'btn') close(); });
  window.ColourPick = { close() { const was = !box.classList.contains('hidden'); close(); return was; } };
})();
