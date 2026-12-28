// Add / edit one spend, and the full list of spends.
import { L, esc, inr, $, $$, openSheet, toast, dayLabel, catIcon, numVal, confirmSheet } from './ui.js';
import { store, addTxn, updateTxn, deleteTxn } from './store.js';

const PAY_SIMPLE = [['cash', 'Cash'], ['upi', 'UPI'], ['bank', 'Bank']];

function knownMerchants() {
  const s = new Set();
  store.txns.slice(-400).forEach(t => t.merchant && s.add(t.merchant));
  store.cfg.rules.forEach(r => r.merchant && s.add(r.merchant));
  return [...s].sort();
}
function localDateInput(d) {
  d = new Date(d); const off = d.getTimezoneOffset();
  return new Date(d.getTime() - off * 60000).toISOString().slice(0, 10);
}

export function openTxn(existing) {
  const cfg = store.cfg;
  const t = existing ? JSON.parse(JSON.stringify(existing)) : { dir: 'out', amount: '', merchant: '', category: '', mode: 'upi', card: null, ts: new Date().toISOString(), split: [] };
  let userCat = !!(existing && (existing.userCategory || existing.category));
  const cats = cfg.categories;
  const cards = cfg.cards.filter(c => c.on);
  const payKey = t.card ? 'card:' + t.card : (t.mode || 'upi');

  const html = `
    <div class="row"><h2>${existing ? 'Edit' : 'Add'}</h2>
      <div class="seg" style="width:170px"><button data-dir="out" class="${t.dir === 'out' ? 'on' : ''}">Spent</button><button data-dir="in" class="${t.dir === 'in' ? 'on' : ''}">Got</button></div></div>
    <input class="in huge num" id="t-amt" inputmode="decimal" placeholder="₹0" value="${t.amount ? esc(t.amount) : ''}">
    <label class="field"><span>Where</span><input class="in" id="t-mer" list="t-mers" placeholder="Swiggy, rent, chai…" value="${esc(t.merchant)}" autocomplete="off">
      <datalist id="t-mers">${knownMerchants().map(m => `<option value="${esc(m)}">`).join('')}</datalist></label>
    <div class="field"><span>Group</span><div class="pills" id="t-cats">${cats.map(c => `<button class="pill ${t.category === c ? 'on' : ''}" data-cat="${esc(c)}">${catIcon(c)} ${esc(c)}</button>`).join('')}</div></div>
    <div class="field"><span>Paid with</span><div class="pills" id="t-pay">
      ${PAY_SIMPLE.map(([k, n]) => `<button class="pill ${payKey === k ? 'on' : ''}" data-pay="${k}">${n}</button>`).join('')}
      ${cards.map(c => `<button class="pill ${payKey === 'card:' + c.id ? 'on' : ''}" data-pay="card:${c.id}">${esc(c.short || c.name)}</button>`).join('')}
    </div></div>
    <label class="field"><span>Date</span><input class="in" type="date" id="t-date" value="${localDateInput(t.ts)}"></label>
    <details ${t.note || (t.split && t.split.length) || t.refund ? 'open' : ''}><summary>More</summary>
      <div class="stack" style="margin-top:10px">
        <label class="field"><span>Note</span><input class="in" id="t-note" value="${esc(t.note || '')}"></label>
        <label class="toggle"><span><b>Refund expected</b><br><span class="muted">Remind me until it comes back</span></span>
          <span class="switch"><input type="checkbox" id="t-ref" ${t.refund === 'expected' ? 'checked' : ''}><i></i></span></label>
        <label class="toggle"><span><b>Bought on EMI</b></span><span class="switch"><input type="checkbox" id="t-emi" ${t.emi ? 'checked' : ''}><i></i></span></label>
        <div class="field"><span>Split with friends (they owe you)</span><div class="stack" id="t-split"></div>
          <button class="btn sm" id="t-addsplit">+ Add person</button></div>
      </div></details>
    ${t.items && t.items.length ? `<div class="card"><h3>Items</h3><table class="t">${t.items.map(i => `<tr><td>${esc(i.name)}${i.qty > 1 ? ' × ' + esc(i.qty) : ''}</td><td class="r">${i.price ? inr(i.price) : ''}</td></tr>`).join('')}</table></div>` : ''}
    ${existing && existing.raw ? `<div class="muted small">From ${esc(existing.source || '')}: ${esc(existing.raw)}</div>` : ''}
    <div class="sheet-actions">${existing ? '<button class="btn danger" id="t-del">Delete</button>' : '<button class="btn" data-close>Cancel</button>'}<button class="btn primary" id="t-save">Save</button></div>`;

  openSheet(html, {
    onMount(s, close) {
      const amt = $('#t-amt', s), mer = $('#t-mer', s);
      if (!existing) setTimeout(() => amt.focus(), 260);
      const splitBox = $('#t-split', s);
      const drawSplit = () => {
        splitBox.innerHTML = (t.split || []).map((p, i) => `<div class="erow" style="grid-template-columns:1fr 110px 30px">
          <input class="in" data-sp="person" data-i="${i}" placeholder="Name" value="${esc(p.person || '')}">
          <input class="in" data-sp="amount" data-i="${i}" inputmode="decimal" placeholder="₹" value="${p.amount || ''}">
          <button class="x" data-sprm="${i}">×</button></div>`).join('');
      };
      drawSplit();
      s.addEventListener('input', e => {
        const sp = e.target.dataset.sp;
        if (sp) { const p = t.split[+e.target.dataset.i]; p[sp] = sp === 'amount' ? numVal(e.target) : e.target.value; }
      });
      mer.addEventListener('input', () => {
        if (userCat) return;
        const r = L.matchRule(store.cfg, mer.value);
        const c = r ? r.category : null;
        $$('[data-cat]', s).forEach(b => b.classList.toggle('on', b.dataset.cat === c));
        if (c) t.category = c;
      });
      s.addEventListener('click', e => {
        const b = e.target.closest('button'); if (!b) return;
        if (b.dataset.dir) { t.dir = b.dataset.dir; $$('[data-dir]', s).forEach(x => x.classList.toggle('on', x === b));
          if (t.dir === 'in' && !userCat) { t.category = 'Income'; $$('[data-cat]', s).forEach(x => x.classList.toggle('on', x.dataset.cat === 'Income')); } }
        if (b.dataset.cat) { t.category = b.dataset.cat; userCat = true; $$('[data-cat]', s).forEach(x => x.classList.toggle('on', x === b)); }
        if (b.dataset.pay) {
          const v = b.dataset.pay; $$('[data-pay]', s).forEach(x => x.classList.toggle('on', x === b));
          if (v.startsWith('card:')) { t.card = v.slice(5); t.mode = 'card'; } else { t.card = null; t.mode = v; }
        }
        if (b.id === 't-addsplit') { t.split = t.split || []; t.split.push({ person: '', amount: '' }); drawSplit(); }
        if (b.dataset.sprm) { t.split.splice(+b.dataset.sprm, 1); drawSplit(); }
      });
      if (existing) $('#t-del', s).onclick = async () => {
        if (await confirmSheet('Delete this?', inr(existing.amount) + ' ' + (existing.merchant || ''), 'Delete', true)) { deleteTxn(existing.id); close(); toast('Deleted'); }
      };
      $('#t-save', s).onclick = () => {
        const a = numVal(amt);
        if (!(a > 0)) { amt.focus(); toast('Type an amount'); return; }
        t.amount = Math.round(a * 100) / 100;
        t.merchant = mer.value.trim();
        if (!t.category) t.category = t.dir === 'in' ? 'Income' : L.categorize(store.cfg, t.merchant);
        if (userCat) t.userCategory = true;
        const day = $('#t-date', s).value;
        const old = new Date(t.ts);
        if (day && day !== localDateInput(old)) { const [y, m, d] = day.split('-').map(Number); t.ts = new Date(y, m - 1, d, 12).toISOString(); }
        t.note = $('#t-note', s).value.trim() || undefined;
        t.refund = $('#t-ref', s).checked ? 'expected' : (t.refund === 'expected' ? undefined : t.refund);
        t.emi = $('#t-emi', s).checked || undefined;
        t.split = (t.split || []).filter(p => p.person && +p.amount > 0);
        if (existing) updateTxn(t); else addTxn(t);
        close(); toast(existing ? 'Saved' : 'Added ' + inr(t.amount));
      };
    }
  });
}

export function txnRow(t, opts = {}) {
  const card = t.card && store.cfg.cards.find(c => c.id === t.card);
  const rw = opts.reward !== false ? L.rewardOfLogged(store.cfg, t, store.txns) : null;
  const MODE = { upi: 'UPI', cash: 'Cash', bank: 'Bank', wallet: 'Wallet', card: 'Card' };
  const sub = [card ? `<span class="chip">${esc(card.short || card.name)}</span>` : (t.mode ? `<span class="muted small">${esc(MODE[t.mode] || t.mode)}</span>` : ''),
    opts.showDate ? `<span class="muted small">${dayLabel(t.ts)}</span>` : '',
    t.items && t.items.length ? `<span class="muted small">${t.items.length} items</span>` : ''].filter(Boolean).join(' ');
  return `<div class="item" data-txn="${esc(t.id)}">
    <div class="ic">${catIcon(t.category)}</div>
    <div class="grow"><div class="ell"><b>${esc(t.merchant || t.category || 'Spend')}</b></div><div>${sub}</div></div>
    <div class="amt num ${t.dir === 'in' ? 'in' : ''}">${t.dir === 'in' ? '+' : ''}${inr(t.amount)}${rw && rw.value >= 1 ? `<div class="gain">+${inr(rw.value)}</div>` : ''}</div></div>`;
}

export function openAllTxns(filter = {}) {
  let q = '';
  const draw = s => {
    const k = L.norm(q);
    const list = store.txns.filter(t => t.kind !== 'bill')
      .filter(t => !filter.category || t.category === filter.category)
      .filter(t => !k || L.norm((t.merchant || '') + (t.category || '') + (t.note || '') + (t.items || []).map(i => i.name).join('')).includes(k))
      .sort((a, b) => new Date(b.ts) - new Date(a.ts)).slice(0, 300);
    let html = '', last = '';
    list.forEach(t => {
      const d = dayLabel(t.ts);
      if (d !== last) { html += `<div class="muted" style="margin-top:10px"><b>${esc(d)}</b></div>`; last = d; }
      html += txnRow(t);
    });
    $('#all-list', s).innerHTML = html || '<div class="empty">Nothing here yet</div>';
  };
  openSheet(`<div class="row"><h2>${filter.category ? esc(filter.category) : 'All spends'}</h2><button class="btn sm" data-close>Done</button></div>
    <input class="in" id="all-q" placeholder="Search shop, group or item" autocomplete="off">
    <div id="all-list"></div>`, {
    full: true,
    onMount(s) {
      draw(s);
      $('#all-q', s).addEventListener('input', e => { q = e.target.value; draw(s); });
      s.addEventListener('click', e => { const r = e.target.closest('[data-txn]'); if (r) openTxn(store.txns.find(t => t.id === r.dataset.txn)); });
    }
  });
}
