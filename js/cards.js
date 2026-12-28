// Cards tab: where to pay, and how each card is doing.
import { L, esc, inr, kInr, dueText, dmy, $, $$, openSheet, toast, numVal, dayOptions, toggleHtml } from './ui.js';
import { store, editConfig, cloneCfg, saveConfig } from './store.js';

let q = { merchant: '', amount: '', mode: 'online' };

export function bestHtml(list, amount) {
  if (!list.length) return '<div class="muted">Turn on a card in setup first.</div>';
  const top = list[0];
  if (top.blocked) return '<div class="card tint-warn">None of your cards work here. Pay by UPI from the bank.</div>';
  const due = top.freeDays != null ? `Pay by ${dmy(L.addDays(new Date(), top.freeDays))} (${top.freeDays} days free)` : '';
  return `<div class="card tint-ok stack">
    <div class="row"><b style="font-size:17px">${esc(top.card.name)}</b><span class="gain" style="font-size:15px">${inr(top.value)} back</span></div>
    <div class="muted">${top.rate}%${top.label ? ' · ' + esc(top.label) : ''}${top.note ? ' · ' + esc(top.note) : ''}</div>
    ${due ? `<div class="muted small">${due}</div>` : ''}
    ${list.slice(1).map(o => `<div class="row small"><span class="muted">${esc(o.card.short || o.card.name)}</span>
      <span class="muted">${o.blocked ? esc(o.note) : inr(o.value) + ' · ' + o.rate + '%' + (o.note ? ' · ' + esc(o.note) : '')}</span></div>`).join('')}
  </div>`;
}

function cardTile(c) {
  const now = new Date(), st = L.cardStatus(c, store.txns, now);
  const lines = [];
  (c.rewards.groups || []).filter(g => +g.cap > 0).forEach(g => {
    const w = L.windowFor(c, g.period, now);
    const r = L.rewardFor(c, { merchant: (g.merchants || [])[0] || '', amount: 1e9, dir: 'out', category: 'Shopping' }, store.txns, now);
    lines.push(`${esc(g.label)} cap left ${inr(r.capLeft ?? g.cap)}`);
  });
  if (c.rewards.tier) {
    const r = L.rewardFor(c, { merchant: '', amount: 0, dir: 'out', category: 'Other' }, store.txns, now);
    const t = c.rewards.tier, high = c.googleOne === false ? t.highNoOne : t.high;
    const cs = r.cycleSpend || 0;
    lines.push(cs >= t.threshold ? `${high}% unlocked this cycle` : `${kInr(cs)} of ${kInr(t.threshold)} for ${high}%`);
  }
  const fee = L.feeStatus(c, store.txns, now);
  if (fee && fee.left > 0) lines.push(`${kInr(fee.left)} more this year to skip the ${inr(fee.fee)} fee`);
  const ms = L.milestoneStatus(c, store.txns, now);
  if (ms && ms.left > 0) lines.push(`${kInr(ms.left)} more by ${dmy(ms.ends)} for ${esc(ms.label)}`);
  const pct = Math.round(st.usedPct * 100);
  return `<div class="bcard ${c.on ? '' : 'off'}" style="background:${esc(c.color)}" data-card="${esc(c.id)}">
    <div class="row"><b style="font-size:16px">${esc(c.name)}</b><span class="m">${!c.on ? 'Off' : st.owe ? inr(st.owe) + ' due ' + dueText(st.dueIn) : 'Next bill ' + dmy(st.cycle.statement)}</span></div>
    ${c.limit ? `<div class="bar"><i style="width:${Math.min(100, pct)}%"></i></div>
      <div class="lines"><span>Used ${pct}% of ${kInr(c.limit)}${pct > 30 ? ' · keep under 30% for your credit score' : ''}</span></div>` : `<div class="lines" style="margin-top:6px"><span>Add the limit to see usage</span></div>`}
    <div class="lines" style="margin-top:4px">${lines.map(l => `<span>${l}</span>`).join('')}</div>
  </div>`;
}

export function renderCards(el) {
  const cfg = store.cfg;
  el.innerHTML = `<h1>Where to pay?</h1>
    <div class="card stack">
      <div class="grid2" style="grid-template-columns:1.6fr 1fr"><input class="in" id="q-m" placeholder="Shop or app" list="q-ms" value="${esc(q.merchant)}" autocomplete="off">
        <div class="money"><input class="in num" id="q-a" inputmode="decimal" placeholder="Amount" value="${esc(q.amount)}"></div></div>
      <datalist id="q-ms">${[...new Set(cfg.rules.map(r => r.merchant))].map(m => `<option value="${esc(m)}">`).join('')}</datalist>
      <div class="seg" id="q-mode">${[['online', 'Online'], ['swipe', 'Swipe'], ['upi', 'UPI QR']].map(([k, n]) => `<button data-mode="${k}" class="${q.mode === k ? 'on' : ''}">${n}</button>`).join('')}</div>
      <div id="q-res"></div>
    </div>
    <div class="sec-h"><h2>Your cards</h2></div>
    ${cfg.cards.map(cardTile).join('')}
    <button class="btn" data-act="addcard">+ Add another card</button>`;
  el.classList.add('no-fab');
  const res = $('#q-res', el);
  const calc = () => {
    q.merchant = $('#q-m', el).value; q.amount = $('#q-a', el).value;
    const a = numVal($('#q-a', el));
    if (!q.merchant && !a) { res.innerHTML = '<div class="muted small">Type where and how much. I’ll pick the card that gives the most back.</div>'; return; }
    res.innerHTML = bestHtml(L.bestCards(cfg, { merchant: q.merchant, amount: a || 1000, mode: q.mode }, store.txns, new Date()), a);
  };
  calc();
  el.oninput = e => { if (e.target.id === 'q-m' || e.target.id === 'q-a') calc(); };
  el.onclick = e => {
    const m = e.target.closest('[data-mode]');
    if (m) { q.mode = m.dataset.mode; $$('[data-mode]', el).forEach(x => x.classList.toggle('on', x === m)); calc(); return; }
    const c = e.target.closest('[data-card]'); if (c) { openCardEdit(c.dataset.card); return; }
    const b = e.target.closest('[data-act]');
    if (b && b.dataset.act === 'addcard') {
      editConfig(cf => cf.cards.push({ id: L.uid(), name: 'New card', short: 'New card', on: true, last4: '', limit: 0, statementDay: 1, dueDay: 20, upi: false, color: '#4b5563', annualFee: 0, feeWaiver: 0, rewards: { groups: [], base: { rate: 1, cap: 0, period: 'month' }, exclude: ['Rent', 'EMI', 'Card bill', 'Transfer', 'Investments', 'Wallet'] } }), 'add card');
      const last = store.cfg.cards[store.cfg.cards.length - 1]; openCardEdit(last.id);
    }
  };
}

export function openCardEdit(id) {
  const cfg = cloneCfg(); const c = cfg.cards.find(x => x.id === id); if (!c) return;
  const st = L.cardStatus(c, store.txns, new Date());
  const groups = c.rewards.groups || [];
  const gRow = (g, i) => `<div class="erow" style="grid-template-columns:1fr 64px 80px 30px">
      <input class="in" data-g="label" data-i="${i}" value="${esc(g.label)}" placeholder="Name">
      <input class="in" data-g="rate" data-i="${i}" inputmode="decimal" value="${g.rate}" title="% back">
      <input class="in" data-g="cap" data-i="${i}" inputmode="decimal" value="${g.cap || ''}" placeholder="No cap">
      <button class="x" data-grm="${i}">×</button>
      <input class="in" style="grid-column:1/-1" data-g="merchants" data-i="${i}" value="${esc((g.merchants || []).join(', '))}" placeholder="Shops, comma separated">
      <select class="in" style="grid-column:1/-1" data-g="period" data-i="${i}">${['month', 'quarter', 'cycle'].map(p => `<option ${g.period === p ? 'selected' : ''} value="${p}">Cap per ${p === 'cycle' ? 'bill cycle' : p}</option>`).join('')}</select></div>`;
  openSheet(`<div class="row"><h2>${esc(c.name)}</h2><button class="btn sm" data-close>Close</button></div>
    ${st.owe ? `<div class="card tint-warn row"><span>Bill ${inr(st.owe)} due ${dueText(st.dueIn)}</span><button class="btn sm" id="c-paid">Mark paid</button></div>` : ''}
    ${toggleHtml('c-on', 'I use this card', c.on)}
    <div class="grid2"><label class="field"><span>Name</span><input class="in" id="c-name" value="${esc(c.name)}"></label>
      <label class="field"><span>Last 4 digits</span><input class="in" id="c-l4" inputmode="numeric" maxlength="4" value="${esc(c.last4 || '')}"></label></div>
    <div class="grid2"><label class="field"><span>Limit</span><div class="money"><input class="in" id="c-lim" inputmode="decimal" value="${c.limit || ''}"></div></label>
      <label class="field"><span>Colour</span><input class="in" id="c-col" type="color" value="${esc(c.color)}" style="height:46px;padding:4px"></label></div>
    <div class="grid2"><label class="field"><span>Bill made on day</span><select class="in" id="c-sd">${dayOptions(c.statementDay)}</select></label>
      <label class="field"><span>Pay by day</span><select class="in" id="c-dd">${dayOptions(c.dueDay)}</select></label></div>
    ${toggleHtml('c-upi', 'Works on UPI', c.upi, 'RuPay cards can pay UPI QR codes')}
    ${c.rewards.tier ? toggleHtml('c-g1', 'I have Google One', c.googleOne !== false, 'Your AI Pro plan includes it. Doubles Stars.') : ''}
    <h3>Rewards</h3>
    ${c.rewards.tier ? `<div class="grid2"><label class="field"><span>Spend per cycle for top rate</span><div class="money"><input class="in" id="c-th" inputmode="decimal" value="${c.rewards.tier.threshold}"></div></label>
      <label class="field"><span>Rates low / high %</span><input class="in" id="c-tr" value="${c.rewards.tier.low} / ${c.rewards.tier.high}"></label></div>` :
      `<div class="grid2"><label class="field"><span>Other spends %</span><input class="in" id="c-br" inputmode="decimal" value="${c.rewards.base.rate}"></label>
      <label class="field"><span>Monthly cap</span><div class="money"><input class="in" id="c-bc" inputmode="decimal" value="${c.rewards.base.cap || ''}" placeholder="No cap"></div></label></div>`}
    <div class="muted small">Special shops: name · % back · cap</div>
    <div class="stack" id="c-groups">${groups.map(gRow).join('')}</div>
    <button class="btn sm" id="c-addg">+ Add special shops</button>
    <label class="field"><span>No reward on these groups</span><input class="in" id="c-ex" value="${esc((c.rewards.exclude || []).join(', '))}"></label>
    <div class="grid2"><label class="field"><span>Yearly fee</span><div class="money"><input class="in" id="c-fee" inputmode="decimal" value="${c.annualFee || ''}"></div></label>
      <label class="field"><span>Fee waived after spend</span><div class="money"><input class="in" id="c-fw" inputmode="decimal" value="${c.feeWaiver || ''}"></div></label></div>
    <div class="sheet-actions"><button class="btn danger" id="c-del">Remove</button><button class="btn primary" id="c-save">Save</button></div>`, {
    onMount(s, close) {
      const redraw = () => { $('#c-groups', s).innerHTML = (c.rewards.groups || []).map(gRow).join(''); };
      s.addEventListener('input', e => {
        const k = e.target.dataset.g; if (!k) return;
        const g = c.rewards.groups[+e.target.dataset.i];
        if (k === 'merchants') g.merchants = e.target.value.split(',').map(x => x.trim()).filter(Boolean);
        else if (k === 'rate' || k === 'cap') g[k] = numVal(e.target);
        else g[k] = e.target.value;
      });
      s.addEventListener('change', e => { if (e.target.dataset.g === 'period') c.rewards.groups[+e.target.dataset.i].period = e.target.value; });
      s.addEventListener('click', e => {
        if (e.target.id === 'c-addg') { c.rewards.groups.push({ id: L.uid(), label: 'Special', rate: 5, cap: 0, period: 'month', merchants: [] }); redraw(); }
        if (e.target.dataset.grm) { c.rewards.groups.splice(+e.target.dataset.grm, 1); redraw(); }
      });
      const paid = $('#c-paid', s);
      if (paid) paid.onclick = () => { editConfig(cf => { cf.cards.find(x => x.id === id).paidFor = st.statementKey; }, 'bill paid'); close(); toast('Marked paid'); };
      $('#c-del', s).onclick = () => { cfg.cards = cfg.cards.filter(x => x.id !== id); saveConfig(cfg, 'remove card ' + c.name); close(); toast('Card removed. Undo in Settings.'); };
      $('#c-save', s).onclick = () => {
        c.on = $('#c-on', s).checked; c.name = $('#c-name', s).value.trim() || c.name; c.short = c.short && c.short !== 'New card' ? c.short : c.name;
        c.last4 = $('#c-l4', s).value.replace(/\D/g, '').slice(-4); c.limit = numVal($('#c-lim', s)); c.color = $('#c-col', s).value;
        c.statementDay = +$('#c-sd', s).value; c.dueDay = +$('#c-dd', s).value; c.upi = $('#c-upi', s).checked;
        if (c.rewards.tier) {
          c.googleOne = $('#c-g1', s).checked; c.rewards.tier.threshold = numVal($('#c-th', s));
          const [lo, hi] = $('#c-tr', s).value.split('/').map(x => +x.trim());
          if (lo >= 0 && hi >= 0) { c.rewards.tier.low = lo; c.rewards.tier.high = hi; }
        } else { c.rewards.base.rate = numVal($('#c-br', s)); c.rewards.base.cap = numVal($('#c-bc', s)); }
        c.rewards.exclude = $('#c-ex', s).value.split(',').map(x => x.trim()).filter(Boolean);
        c.annualFee = numVal($('#c-fee', s)); c.feeWaiver = numVal($('#c-fw', s));
        saveConfig(cfg, 'edit card ' + c.name); close(); toast('Saved');
      };
    }
  });
}
