// app.js - shell: tabs, title with version, clock.
'use strict';

const App = (() => {
  function showTab(name) {
    document.querySelectorAll('.tab').forEach(b => b.classList.toggle('active', b.dataset.tab === name));
    document.querySelectorAll('.page').forEach(p => p.classList.toggle('active', p.id === 'page-' + name));
    if (name === 'market') Market.onShow();
  }
  document.querySelectorAll('.tab').forEach(b => b.addEventListener('click', () => showTab(b.dataset.tab)));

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
