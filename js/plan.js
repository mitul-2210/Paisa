// Plan tab: budget per group, goals, EMIs, repeat charges, refunds, friends, report. Gear opens settings.
import { L, esc, inr, pctBar, dmy, $, toast, promptSheet, openSheet, numVal, dayOptions, ICON, dueText } from './ui.js';
import { store, editConfig, updateTxn } from './store.js';
import { openTxn, openAllTxns } from './txn.js';
import { openSettings } from './settings.js';

function budgetSection(s) {
  const cfg = store.cfg, b = cfg.budgets;
  const cats = cfg.spendCategories.filter(c => +b[c] > 0 || s.byCat[c]);
  const planned = L.sumObj(b);
  const unplanned = s.budgetFull - planned;
  return `<div class="card stack">
    <div class="row"><h2>Budget</h2><span class="muted">${s.daysLeft} days left</span></div>
    ${s.partial ? `<div class="muted small">First month: limits are cut to the days since ${dmy(s.startedAt)}.</div>` : ''}
    ${cats.length ? cats.map(c => {
      const sp = Math.max(0, s.byCat[c] || 0), bud = Math.round((+b[c] || 0) * s.factor), left = bud - sp;
      return `<div class="stack" style="gap:5px" data-bud="${esc(c)}">
        <div class="row"><span>${esc(c)}</span><span class="muted num">${inr(sp)} / ${bud ? inr(bud) : 'no limit'}</span></div>
        ${pctBar(bud ? sp / bud : 0)}
        ${bud ? `<div class="muted small">${left >= 0 ? inr(left / s.daysLeft) + ' a day left' : 'Over by ' + inr(-left)}</div>` : ''}</div>`;
    }).join('') : '<div class="muted">No budgets yet.</div>'}
    <div class="row"><span class="muted">${unplanned >= 0 ? 'Not planned yet' : 'Planned more than you have'}</span><b class="num ${unplanned < 0 ? 'bad-t' : ''}">${inr(Math.abs(unplanned))}</b></div>
    <button class="btn sm" data-act="addbud">+ Budget for another group</button>
  </div>`;
}
function goalsSection() {
  const g = store.cfg.goals;
  return `<div class="card stack"><div class="row"><h2>Goals</h2><button class="link" data-act="addgoal">+ Add</button></div>
    ${g.length ? g.map(x => `<div class="stack" style="gap:5px"><div class="row"><b>${esc(x.name)}</b><span class="muted num">${inr(x.saved || 0)} / ${inr(x.target)}</span></div>
      ${pctBar((x.saved || 0) / (x.target || 1), 'acc')}
      <div class="row"><span class="muted small">${x.by ? 'By ' + esc(x.by) + monthsLeftText(x) : ''}</span><span class="row" style="gap:6px"><button class="btn sm" data-goaladd="${esc(x.id)}">Add money</button><button class="x" data-goalrm="${esc(x.id)}">×</button></span></div></div>`).join('')
      : '<div class="muted">Saving for something? Add a goal.</div>'}</div>`;
}
function monthsLeftText(g) {
  const [y, m] = String(g.by).split('-').map(Number); if (!y) return '';
  const now = new Date(), n = (y - now.getFullYear()) * 12 + (m - 1 - now.getMonth());
  const need = Math.max(0, (g.target || 0) - (g.saved || 0));
  return n > 0 && need > 0 ? ` · ${inr(need / n)} a month` : '';
}
function emiSection() {
  const e = store.cfg.emis;
  const total = L.sum(e.filter(x => x.monthsLeft == null || x.monthsLeft > 0));
  return `<div class="card stack"><div class="row"><h2>EMIs</h2><span class="muted num">${inr(total)} a month</span></div>
    ${e.length ? e.map(x => `<div class="row"><span>${esc(x.name)} <span class="muted small">· ${x.monthsLeft ?? '?'} left${x.day ? ' · day ' + x.day : ''}</span></span>
      <span class="row" style="gap:6px"><b class="num">${inr(x.amount)}</b><button class="x" data-emirm="${esc(x.id)}">×</button></span></div>`).join('') : '<div class="muted">No EMIs. Nice.</div>'}
    <button class="btn sm" data-act="addemi">+ Add EMI</button></div>`;
}
function subsSection() {
  const cfg = store.cfg, known = cfg.subscriptions, found = L.recurring(cfg, store.txns)
    .filter(r => !known.some(k => L.norm(r.merchant).includes(L.norm(k.name)) || L.norm(k.name).includes(L.norm(r.merchant))));
  const total = L.sum(known);
  return `<div class="card stack"><div class="row"><h2>Repeat charges</h2><span class="muted num">${inr(total)} a month</span></div>
    ${known.map(x => `<div class="row"><span>${esc(x.name)}${x.day ? ` <span class="muted small">· day ${x.day}</span>` : ''}</span>
      <span class="row" style="gap:6px"><b class="num">${inr(x.amount)}</b><button class="x" data-subrm="${esc(x.id)}">×</button></span></div>`).join('')}
    ${found.length ? `<div class="muted small">Found in your spends:</div>` + found.map(r => `<div class="row"><span>${esc(r.merchant)} <span class="muted small">· day ${r.day}</span></span>
      <span class="row" style="gap:6px"><b class="num">${inr(r.amount)}</b><button class="btn sm" data-subadd="${esc(r.merchant)}" data-amt="${r.amount}" data-day="${r.day}">Track</button></span></div>`).join('') : ''}
    ${!known.length && !found.length ? '<div class="muted">None found yet.</div>' : ''}</div>`;
}
function refundsSection() {
  const r = L.pendingRefunds(store.txns);
  if (!r.length) return '';
  return `<div class="card stack"><h2>Refunds waiting</h2>
    ${r.map(t => `<div class="row"><span>${esc(t.merchant || 'Spend')} <span class="muted small">· ${dmy(t.ts)} · ${L.daysBetween(t.ts, new Date())} days</span></span>
      <span class="row" style="gap:6px"><b class="num">${inr(t.amount)}</b><button class="btn sm" data-refok="${esc(t.id)}">Got it</button></span></div>`).join('')}</div>`;
}
function owedSection() {
  const o = L.owed(store.txns);
  if (!o.length) return '';
  return `<div class="card stack"><h2>Friends owe you</h2>
    ${o.map(p => `<div class="row"><span>${esc(p.person)} <span class="muted small">· ${p.items.length} ${p.items.length === 1 ? 'spend' : 'spends'}</span></span>
      <span class="row" style="gap:6px"><b class="num">${inr(p.amount)}</b><button class="btn sm" data-settle="${esc(p.person)}">Settled</button></span></div>`).join('')}</div>`;
}
function reportSection() {
  const r = L.report(store.cfg, store.txns, new Date());
  if (!r.rows.length) return '';
  const diff = r.now - r.before;
  return `<div class="card stack"><div class="row"><h2>This month</h2><span class="muted">vs last month</span></div>
    <div class="row"><span>Spent</span><b class="num">${inr(r.now)} <span class="small ${diff > 0 ? 'bad-t' : 'ok-t'}">${diff > 0 ? '▲' : '▼'} ${inr(Math.abs(diff))}</span></b></div>
    <table class="t"><tr><th>Group</th><th class="r">Now</th><th class="r">Last</th></tr>
      ${r.rows.slice(0, 8).map(x => `<tr data-cat="${esc(x.category)}"><td>${esc(x.category)}</td><td class="r num">${inr(x.now)}</td><td class="r num muted">${inr(x.before)}</td></tr>`).join('')}</table>
    ${r.top.length ? `<div class="muted small">Top shops: ${r.top.map(t => esc(t.merchant) + ' ' + inr(t.amount)).join(' · ')}</div>` : ''}
    <button class="link" data-act="all">See all spends</button></div>`;
}

export function renderPlan(el) {
  const s = L.summary(store.cfg, store.txns, new Date());
  el.classList.add('no-fab');
  el.innerHTML = `<div class="top"><h1>Plan</h1><button class="btn sm" data-act="settings" title="Settings">${ICON.gear}</button></div>
    ${budgetSection(s)}${refundsSection()}${owedSection()}${goalsSection()}${emiSection()}${subsSection()}${reportSection()}
    <button class="btn" data-act="settings">Settings, AI memory and history</button>`;

  el.onclick = async e => {
    const t = e.target.closest('[data-bud],[data-cat],[data-goaladd],[data-goalrm],[data-emirm],[data-subrm],[data-subadd],[data-refok],[data-settle],[data-act]');
    if (!t) return;
    const d = t.dataset;
    if (d.bud) {
      const v = await promptSheet({ title: d.bud + ' budget', label: 'Per month', value: store.cfg.budgets[d.bud] || '' });
      if (v != null) editConfig(c => { c.budgets[d.bud] = v; }, 'budget ' + d.bud);
    } else if (d.cat) openAllTxns({ category: d.cat });
    else if (d.goaladd) {
      const v = await promptSheet({ title: 'Add to goal', label: 'Amount' });
      if (v) editConfig(c => { const g = c.goals.find(x => x.id === d.goaladd); g.saved = (+g.saved || 0) + v; }, 'goal money');
    } else if (d.goalrm) editConfig(c => { c.goals = c.goals.filter(x => x.id !== d.goalrm); }, 'remove goal');
    else if (d.emirm) editConfig(c => { c.emis = c.emis.filter(x => x.id !== d.emirm); }, 'remove EMI');
    else if (d.subrm) editConfig(c => { c.subscriptions = c.subscriptions.filter(x => x.id !== d.subrm); }, 'remove subscription');
    else if (d.subadd) editConfig(c => { c.subscriptions.push({ id: L.uid(), name: d.subadd, amount: +d.amt, day: +d.day }); }, 'track subscription');
    else if (d.refok) { const x = store.txns.find(y => y.id === d.refok); if (x) { x.refund = 'received'; updateTxn(x); toast('Marked as refunded'); } }
    else if (d.settle) {
      store.txns.forEach(x => { let ch = false; (x.split || []).forEach(p => { if (p.person === d.settle && !p.settled) { p.settled = true; ch = true; } }); if (ch) updateTxn(x); });
      toast(d.settle + ' settled');
    } else if (d.act === 'settings') openSettings();
    else if (d.act === 'all') openAllTxns();
    else if (d.act === 'addbud') {
      const free = store.cfg.spendCategories.filter(c => !(+store.cfg.budgets[c] > 0));
      openSheet(`<h2>Which group?</h2><div class="pills">${free.map(c => `<button class="pill" data-pick="${esc(c)}">${esc(c)}</button>`).join('')}</div>`, {
        onMount(sh, close) {
          sh.addEventListener('click', async ev => {
            const b = ev.target.closest('[data-pick]'); if (!b) return; close();
            const v = await promptSheet({ title: b.dataset.pick + ' budget', label: 'Per month' });
            if (v != null) editConfig(c => { c.budgets[b.dataset.pick] = v; }, 'budget ' + b.dataset.pick);
          });
        }
      });
    } else if (d.act === 'addgoal') goalForm();
    else if (d.act === 'addemi') emiForm();
  };
}

function goalForm() {
  openSheet(`<h2>New goal</h2>
    <label class="field"><span>Name</span><input class="in" id="g-n" placeholder="Goa trip, new phone…"></label>
    <div class="grid2"><label class="field"><span>Target</span><div class="money"><input class="in" id="g-t" inputmode="decimal"></div></label>
    <label class="field"><span>Saved already</span><div class="money"><input class="in" id="g-s" inputmode="decimal"></div></label></div>
    <label class="field"><span>By when (optional)</span><input class="in" id="g-b" type="month"></label>
    <div class="sheet-actions"><button class="btn" data-close>Cancel</button><button class="btn primary" id="g-ok">Add</button></div>`, {
    onMount(s, close) {
      $('#g-ok', s).onclick = () => {
        const name = $('#g-n', s).value.trim(), target = numVal($('#g-t', s));
        if (!name || !target) return toast('Add a name and target');
        editConfig(c => c.goals.push({ id: L.uid(), name, target, saved: numVal($('#g-s', s)), by: $('#g-b', s).value || null }), 'add goal');
        close();
      };
    }
  });
}
function emiForm() {
  const cards = store.cfg.cards.filter(c => c.on);
  openSheet(`<h2>New EMI</h2>
    <label class="field"><span>For what</span><input class="in" id="e-n" placeholder="Phone, laptop…"></label>
    <div class="grid2"><label class="field"><span>Per month</span><div class="money"><input class="in" id="e-a" inputmode="decimal"></div></label>
    <label class="field"><span>Months left</span><input class="in" id="e-m" inputmode="numeric"></label></div>
    <div class="grid2"><label class="field"><span>Day it is paid</span><select class="in" id="e-d"><option value="">–</option>${dayOptions(0)}</select></label>
    <label class="field"><span>On card</span><select class="in" id="e-c"><option value="">Bank / other</option>${cards.map(c => `<option value="${esc(c.id)}">${esc(c.short || c.name)}</option>`).join('')}</select></label></div>
    <div class="sheet-actions"><button class="btn" data-close>Cancel</button><button class="btn primary" id="e-ok">Add</button></div>`, {
    onMount(s, close) {
      $('#e-ok', s).onclick = () => {
        const name = $('#e-n', s).value.trim(), amount = numVal($('#e-a', s));
        if (!name || !amount) return toast('Add a name and amount');
        editConfig(c => c.emis.push({ id: L.uid(), name, amount, monthsLeft: numVal($('#e-m', s)) || null, day: +$('#e-d', s).value || null, cardId: $('#e-c', s).value || null }), 'add EMI');
        close();
      };
    }
  });
}
