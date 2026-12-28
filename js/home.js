// Home tab: safe to spend, bills, today, plus widgets the user or AI added.
import { L, esc, inr, kInr, pctBar, dueText, monthName, dmy, $, toast } from './ui.js';
import { store, updateTxn, editConfig, sync, connected } from './store.js';
import { openTxn, txnRow, openAllTxns } from './txn.js';

function syncChip() {
  const s = store.status;
  const map = { local: ['', 'On this phone'], synced: ['ok', 'Synced'], offline: ['warn', 'Offline'], syncing: ['warn', 'Syncing…'] };
  const [c, t] = map[s] || map.local;
  return `<button class="sync" data-act="sync"><span class="dot ${c}"></span>${t}</button>`;
}

function wSafe(s) {
  if (!(s.budget > 0)) return `<div class="card tint-accent stack"><h3>Finish setup</h3><div class="muted">Add your income to see how much you can spend.</div><button class="btn primary" data-act="setup">Set up now</button></div>`;
  const over = s.safeToday < 0;
  const p = s.budget > 0 ? s.spent / s.budget : 0;
  return `<div class="card stack">
    <div class="muted">${over ? 'Over today’s limit by' : 'Safe to spend today'}</div>
    <div class="big num ${over ? 'bad' : ''}">${inr(Math.abs(s.safeToday))}</div>
    <div class="row muted"><span>${inr(s.left)} left of ${inr(s.budget)}</span><span>${s.daysLeft} ${s.daysLeft === 1 ? 'day' : 'days'} left</span></div>
    ${pctBar(p, p >= 1 ? 'bad' : p > (1 - s.daysLeft / 30) + 0.1 ? 'warn' : '')}
    ${s.left > 0 ? `<div class="muted small">About ${inr(Math.max(0, s.perDay))} a day keeps you on track.</div>` : `<div class="small bad-t">Month budget used up. Spend only on must-haves.</div>`}
    ${s.partial ? `<div class="muted small">First month counts from ${dmy(s.startedAt)}, so the budget is smaller.</div>` : ''}
  </div>`;
}
function wBills() {
  const bills = L.upcomingBills(store.cfg, store.txns, new Date(), 10);
  if (!bills.length) return '';
  return bills.slice(0, 4).map(b => `<div class="card ${b.dueIn <= 2 ? 'tint-warn' : ''} row" style="padding:11px 14px">
    <span class="grow ell">${esc(b.name)}${b.kind === 'card' ? ' bill' : ''} <b class="num">${inr(b.amount)}</b></span>
    <span class="row" style="gap:8px"><b class="${b.dueIn < 0 ? 'bad-t' : ''}">${dueText(b.dueIn)}</b>
    ${b.kind === 'card' ? `<button class="btn sm" data-act="paid" data-id="${esc(b.id)}">Paid</button>` : ''}</span></div>`).join('');
}
function wToday(s) {
  const list = s.today.filter(t => t.kind !== 'bill').sort((a, b) => new Date(b.ts) - new Date(a.ts));
  return `<div class="card"><div class="row"><h3>Today</h3><span class="muted num">${inr(Math.max(0, s.spentToday))}</span></div>
    ${list.length ? list.map(t => txnRow(t)).join('') : '<div class="empty">No spends yet today</div>'}
    <div class="row" style="margin-top:6px"><button class="link" data-act="all">See all spends</button></div></div>`;
}
function wOdd() {
  const odd = L.oddSpends(store.cfg, store.txns, new Date());
  if (!odd.length) return '';
  return odd.slice(0, 3).map(o => `<div class="card tint-bad row" style="padding:11px 14px">
    <span class="grow ell"><b>${esc(o.why)}</b> ${inr(o.t.amount)} ${esc(o.t.merchant || '')}</span>
    <span class="row" style="gap:6px"><button class="btn sm" data-act="open" data-id="${esc(o.t.id)}">Look</button><button class="btn sm" data-act="fine" data-id="${esc(o.t.id)}">It’s fine</button></span></div>`).join('');
}
function wStat(w) {
  const v = L.widgetValue(store.cfg, store.txns, new Date(), w);
  return `<div class="card"><div class="muted">${esc(w.label || 'Total')}</div><div style="font-size:26px;font-weight:800" class="num">${w.metric === 'count' ? v : inr(v)}</div></div>`;
}
function wBudget(w, s) {
  const b = +store.cfg.budgets[w.category] || 0, sp = s.byCat[w.category] || 0;
  return `<div class="card stack"><div class="row"><b>${esc(w.category)}</b><span class="muted num">${inr(sp)} / ${inr(b)}</span></div>${pctBar(b ? sp / b : 0)}</div>`;
}
function wGoal(w) {
  const g = store.cfg.goals.find(x => x.id === w.goalId); if (!g) return '';
  return `<div class="card stack"><div class="row"><b>${esc(g.name)}</b><span class="muted num">${inr(g.saved || 0)} / ${inr(g.target)}</span></div>${pctBar((g.saved || 0) / (g.target || 1), 'acc')}</div>`;
}
function wCard(w) {
  const c = store.cfg.cards.find(x => x.id === w.cardId); if (!c) return '';
  const st = L.cardStatus(c, store.txns, new Date());
  return `<div class="bcard" style="background:${esc(c.color)}"><div class="row"><b>${esc(c.name)}</b><span class="m">${st.owe ? inr(st.owe) + ' due ' + dueText(st.dueIn) : 'No bill due'}</span></div>
    ${c.limit ? `<div class="bar"><i style="width:${Math.min(100, Math.round(st.usedPct * 100))}%"></i></div><div class="lines">Used ${Math.round(st.usedPct * 100)}%</div>` : ''}</div>`;
}
function wOwed() {
  const o = L.owed(store.txns); if (!o.length) return '';
  return `<div class="card"><h3>Friends owe you</h3>${o.map(p => `<div class="row" style="padding:5px 0"><span>${esc(p.person)}</span><b class="num">${inr(p.amount)}</b></div>`).join('')}</div>`;
}
function wRefunds() {
  const r = L.pendingRefunds(store.txns); if (!r.length) return '';
  return `<div class="card"><h3>Refunds waiting</h3>${r.map(t => `<div class="row" style="padding:5px 0"><span>${esc(t.merchant)} · ${dmy(t.ts)}</span><b class="num">${inr(t.amount)}</b></div>`).join('')}</div>`;
}
function wSubs() {
  const r = L.recurring(store.cfg, store.txns); if (!r.length) return '';
  return `<div class="card"><h3>Repeat charges</h3>${r.slice(0, 5).map(x => `<div class="row" style="padding:5px 0"><span>${esc(x.merchant)} · day ${x.day}</span><b class="num">${inr(x.amount)}</b></div>`).join('')}</div>`;
}

export function renderHome(el) {
  const cfg = store.cfg, now = new Date();
  const s = L.summary(cfg, store.txns, now);
  const p = s.period;
  const label = p.start.getDate() === 1 ? monthName(now) : `${dmy(p.start)} – ${dmy(p.end)}`;
  const hi = cfg.profile && cfg.profile.name ? 'Hi ' + esc(cfg.profile.name) : label;
  let html = `<div class="top"><div><h1>${hi}</h1>${cfg.profile && cfg.profile.name ? `<div class="muted">${esc(label)}</div>` : ''}</div>${syncChip()}</div>`;
  const map = { safe: () => wSafe(s), bills: wBills, today: () => wToday(s), stat: wStat, budget: w => wBudget(w, s), goal: wGoal, note: w => `<div class="card">${esc(w.text || '')}</div>`, owed: wOwed, refunds: wRefunds, subs: wSubs, card: wCard };
  let oddDone = false;
  (cfg.widgets || []).forEach(w => {
    const f = map[w.type]; if (!f) return;
    html += f(w);
    if (w.type === 'safe' && !oddDone) { html += wOdd(); oddDone = true; }
  });
  if (!oddDone) html += wOdd();
  el.innerHTML = html;
  el.insertAdjacentHTML('beforeend', `<button class="btn primary fab" data-act="add">+ Add spend</button>`);

  el.onclick = async e => {
    const r = e.target.closest('[data-txn]');
    if (r) { openTxn(store.txns.find(t => t.id === r.dataset.txn)); return; }
    const b = e.target.closest('[data-act]'); if (!b) return;
    const a = b.dataset.act, id = b.dataset.id;
    if (a === 'add') openTxn();
    if (a === 'all') openAllTxns();
    if (a === 'setup') window.dispatchEvent(new CustomEvent('paisa:setup'));
    if (a === 'open') openTxn(store.txns.find(t => t.id === id));
    if (a === 'fine') { const t = store.txns.find(x => x.id === id); if (t) { t.dismissOdd = true; updateTxn(t); } }
    if (a === 'paid') {
      const c = cfg.cards.find(x => x.id === id); const st = L.cardStatus(c, store.txns, new Date());
      editConfig(cf => { cf.cards.find(x => x.id === id).paidFor = st.statementKey; }, 'bill paid: ' + c.name);
      toast('Marked paid');
    }
    if (a === 'sync') {
      if (!connected()) { toast('Not connected. Plan › Settings › Connect.'); return; }
      const r2 = await sync(); toast(r2.ok ? 'Synced' : 'Could not sync: ' + (r2.error || 'offline'));
    }
  };
}
