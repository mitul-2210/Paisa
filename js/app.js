// Boot, tabs and screen switching.
import { ICON, $, toast } from './ui.js';
import { store, load, onChange, sync, connected, flush, editConfig } from './store.js';
import { renderHome } from './home.js';
import { renderCards } from './cards.js';
import { renderAsk } from './ask.js';
import { renderPlan } from './plan.js';
import { openSetup } from './setup.js';
import { showLock } from './lock.js';

const TABS = [['home', 'Home', renderHome], ['cards', 'Cards', renderCards], ['ask', 'Ask', renderAsk], ['plan', 'Plan', renderPlan]];
let tab = sessionStorage.getItem('paisa.tab') || 'home';

function drawTabs() {
  $('#tabs').innerHTML = `<div class="in-tabs">${TABS.map(([id, name]) =>
    `<button data-tab="${id}" class="${tab === id ? 'on' : ''}" aria-label="${name}">${ICON[id]}<span>${name}</span></button>`).join('')}</div>`;
}
function render() {
  const view = $('#view');
  // Keep what the user is typing on the Ask and Cards tabs.
  const keep = ['#ask-in', '#q-m', '#q-a'].map(s => { const el = $(s); return el ? [s, el.value, document.activeElement === el] : null; }).filter(Boolean);
  view.className = ''; view.dataset.tab = tab; view.onclick = null; view.oninput = null;
  const t = TABS.find(x => x[0] === tab) || TABS[0];
  t[2](view);
  keep.forEach(([s, v, f]) => { const el = $(s); if (el && v && !el.value) { el.value = v; } if (el && f) el.focus(); });
  drawTabs();
}

function go(t) { tab = t; sessionStorage.setItem('paisa.tab', t); window.scrollTo(0, 0); render(); }

// EMIs: count down one month each time their day passes.
function tickEmis() {
  const now = new Date(), key = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0');
  const due = store.cfg.emis.filter(e => e.monthsLeft > 0 && e.tickedFor !== key && now.getDate() >= (e.day || 1));
  if (!due.length) return;
  editConfig(c => c.emis.forEach(e => {
    if (!(e.monthsLeft > 0) || e.tickedFor === key || now.getDate() < (e.day || 1)) return;
    if (e.tickedFor) e.monthsLeft -= 1;
    e.tickedFor = key;
  }), 'EMI month passed');
}

async function boot() {
  load();
  drawTabs();
  $('#tabs').onclick = e => { const b = e.target.closest('[data-tab]'); if (b) go(b.dataset.tab); };
  onChange(render);
  window.addEventListener('paisa:render', render);
  window.addEventListener('paisa:setup', openSetup);
  window.addEventListener('paisa:tab', e => go(e.detail));
  if (store.meta.lockId) await showLock(store.meta.lockId);
  render();
  if (!store.meta.setupDone) openSetup();
  else tickEmis();
  if (connected()) sync().then(() => { if (store.meta.setupDone) tickEmis(); });

  // Lock again after 2 minutes away. Sync when coming back.
  let hiddenAt = 0;
  document.addEventListener('visibilitychange', async () => {
    if (document.hidden) { hiddenAt = Date.now(); return; }
    if (store.meta.lockId && hiddenAt && Date.now() - hiddenAt > 120000 && !document.querySelector('.lock')) await showLock(store.meta.lockId);
    if (connected() && Date.now() - (store.meta.lastSync || 0) > 30000) sync();
  });
  window.addEventListener('online', () => flush());

  if ('serviceWorker' in navigator && location.protocol === 'https:') {
    navigator.serviceWorker.register('sw.js').catch(() => { });
  }
  const p = new URLSearchParams(location.search);
  if (p.get('add') === '1') import('./txn.js').then(m => m.openTxn());
}

boot().catch(e => { console.error(e); toast('Something broke: ' + e.message, 6000); });
