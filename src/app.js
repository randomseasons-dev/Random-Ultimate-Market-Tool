// app.js - shell: tabs, title with version, clock.
'use strict';

const App = (() => {
  function showTab(name) {
    document.querySelectorAll('.tab[data-tab]').forEach(b => b.classList.toggle('active', b.dataset.tab === name));
    document.querySelectorAll('.page').forEach(p => p.classList.toggle('active', p.id === 'page-' + name));
    if (IS_PHONE) { Watch.sideOpen(false); drawOpen(false); }
    if (name === 'market') Market.onShow();
  }
  document.querySelectorAll('.tab[data-tab]').forEach(b => b.addEventListener('click', () => showTab(b.dataset.tab)));

  // ---------- phone: bottom bar, drawing strip, Back button ----------
  const onWatch = () => document.getElementById('page-watch').classList.contains('active');
  function drawOpen(on) {
    document.body.classList.toggle('drawing', on);
    document.getElementById('navDraw').classList.toggle('active', on);
    if (!on) Draw.idle();
  }
  document.getElementById('navFav').addEventListener('click', () => {
    if (!onWatch()) { showTab('watch'); Watch.sideOpen(true); } else Watch.sideOpen(!Watch.sideIsOpen());
  });
  document.getElementById('navDraw').addEventListener('click', () => {
    const on = !onWatch() || !document.body.classList.contains('drawing');
    if (!onWatch()) showTab('watch');
    Watch.sideOpen(false); drawOpen(on);
  });
  // Android Back: close the top layer; false = nothing open, the app goes to the background
  window.__rumtBack = () => {
    if (window.ColourPick && ColourPick.close()) return true;
    if (Theme.close() || Watch.closePops() || Market.closeSheet()) return true;
    if (IS_PHONE && Watch.sideIsOpen()) { Watch.sideOpen(false); return true; }
    if (Draw.back()) return true;
    if (document.body.classList.contains('drawing')) { drawOpen(false); return true; }
    if (!onWatch()) { showTab('watch'); return true; }
    return false;
  };
  if (IS_PHONE) {
    const $ = id => document.getElementById(id);
    // name + version on top of the Favorites drawer; window button next to the chart menu
    $('side').prepend($('brand'));
    document.querySelector('.toolbar').append($('winBtn').parentNode, $('eqBtn'));
    document.querySelector('.tabs').append($('themeBtn'));
    $('themeBtn').className = 'tab'; $('themeBtn').innerHTML = '<i>🎨</i>Theme';
    $('symInput').setAttribute('enterkeyhint', 'go');
    const turn = () => document.body.classList.toggle('land', window.innerWidth > window.innerHeight && window.innerWidth > 560);
    turn(); window.addEventListener('resize', turn);
  }

  async function init() {
    let label = 'Random Ultimate Market Tool';
    try {
      if (window.__TAURI__) {
        const info = await window.__TAURI__.core.invoke('app_info');
        label += ' ' + String(info.version).replace(/\.0$/, '');
        window.__TAURI__.window.getCurrentWindow().setTitle(label).catch(() => { });
      }
    } catch (e) { }
    document.getElementById('brand').textContent = label;
    document.title = label;
    const clk = document.getElementById('clock');
    const tick = () => { const d = new Date(); clk.textContent = d.toLocaleString('en-GB', { hour12: false }) + '  (UTC' + (d.getTimezoneOffset() <= 0 ? '+' : '-') + Math.abs(d.getTimezoneOffset() / 60) + ')'; };
    tick(); setInterval(tick, 1000);
    Theme.init();
    Watch.init();
    Market.init();
  }
  return { init, showTab };
})();

App.init();
