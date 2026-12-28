// First-run setup: one question at a time.
import { L, esc, inr, $, $$, toast, numVal, dayOptions, toggleHtml } from './ui.js';
import { store, cloneCfg, saveConfig, setMeta, addNote, setBackend, api, sync, connected } from './store.js';
import { enableLock, lockSupported } from './lock.js';

const SPLIT = { Food: 22, Groceries: 18, Shopping: 14, Travel: 10, Fuel: 6, Health: 5, Fun: 10, Bills: 5, Other: 10 };
const BASE_COMMITTED = ['Rent', 'EMI', 'Subscriptions'];

function committedOf(d) {
  const set = new Set(BASE_COMMITTED);
  (d.fixed || []).forEach(f => f.category && set.add(f.category));
  return [...set];
}
function spendCatsOf(d) {
  const c = committedOf(d);
  return L.SPEND_CATEGORIES.filter(x => !c.includes(x));
}
function fixedCat(name) { return /rent|pg|hostel/i.test(name) ? 'Rent' : 'Bills'; }
function avail(d) { return L.spendable(d); }
function suggest(d) {
  const cats = spendCatsOf(d), a = Math.max(0, avail(d));
  const w = cats.reduce((s, c) => s + (SPLIT[c] || 5), 0);
  d.budgets = {};
  cats.forEach(c => { d.budgets[c] = Math.floor((a * (SPLIT[c] || 5) / w) / 100) * 100; });
}
function ym(d = new Date()) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); }

// ---------- list editor ----------
const LISTS = {
  other: { get: d => d.income.other, fields: [{ k: 'name', ph: 'From where', w: '1fr' }, { k: 'amount', ph: '₹ a month', w: '110px', num: 1 }] },
  fixed: { get: d => d.fixed, fields: [{ k: 'name', ph: 'Name', w: '1fr' }, { k: 'amount', ph: '₹', w: '92px', num: 1 }, { k: 'day', ph: 'Day', w: '64px', day: 1 }] },
  emis: { get: d => d.emis, fields: [{ k: 'name', ph: 'For what', w: '1fr' }, { k: 'amount', ph: '₹ / mo', w: '88px', num: 1 }, { k: 'monthsLeft', ph: 'Months', w: '70px', num: 1 }, { k: 'day', ph: 'Day', w: '64px', day: 1 }] },
  subs: { get: d => d.subscriptions, fields: [{ k: 'name', ph: 'Name', w: '1fr' }, { k: 'amount', ph: '₹ / mo', w: '92px', num: 1 }, { k: 'day', ph: 'Day', w: '64px', day: 1 }] },
  goals: { get: d => d.goals, fields: [{ k: 'name', ph: 'Goal', w: '1fr' }, { k: 'target', ph: 'Target ₹', w: '100px', num: 1 }, { k: 'saved', ph: 'Saved ₹', w: '90px', num: 1 }] },
  accounts: { get: d => d.accounts, fields: [{ k: 'name', ph: 'Bank', w: '1fr' }, { k: 'last4', ph: 'Last 4', w: '90px' }] }
};
function editor(key, d, chips = []) {
  const L2 = LISTS[key], rows = L2.get(d);
  const cols = L2.fields.map(f => f.w).join(' ') + ' 30px';
  return `<div class="stack">${rows.map((r, i) => `<div class="erow" style="grid-template-columns:${cols}">
      ${L2.fields.map(f => f.day
        ? `<select class="in" data-l="${key}" data-i="${i}" data-k="${f.k}"><option value="">${f.ph}</option>${dayOptions(r[f.k])}</select>`
        : `<input class="in" data-l="${key}" data-i="${i}" data-k="${f.k}" ${f.num ? 'inputmode="decimal"' : ''} placeholder="${esc(f.ph)}" value="${esc(r[f.k] ?? '')}">`).join('')}
      <button class="x" data-rm="${key}" data-i="${i}">×</button></div>`).join('')}
    ${chips.length ? `<div class="pills">${chips.filter(c => !rows.some(r => r.name === c)).map(c => `<button class="pill" data-add="${key}" data-name="${esc(c)}">+ ${esc(c)}</button>`).join('')}</div>` : ''}
    <button class="btn sm" data-add="${key}" data-name="">+ Add ${rows.length ? 'another' : 'one'}</button></div>`;
}
function cleanList(key, d) {
  const L2 = LISTS[key], arr = L2.get(d);
  const keep = arr.filter(r => r.name && String(r.name).trim() && (L2.fields.every(f => !f.num) || +r[L2.fields[1].k] > 0));
  arr.length = 0; keep.forEach(r => arr.push(r));
}

// ---------- steps ----------
function steps() {
  return [
    { id: 'hi', render: () => `<div class="hello">👋</div><h1>Hi! Let’s set up Paisa.</h1>
        <div>I’ll ask a few short questions about your money. It takes about 3 minutes.</div>
        <div class="muted">You can skip any question and change everything later.</div>`, next: 'Start' },
    { id: 'name', render: d => `<h1>What should I call you?</h1><input class="in" id="f-name" placeholder="Your name" value="${esc(d.profile.name || '')}" autocomplete="given-name">`,
      read: (el, d) => { d.profile.name = $('#f-name', el).value.trim(); }, skip: true },
    { id: 'salary', render: d => `<h1>How much salary comes in each month?</h1>
        <div class="muted">The amount that lands in your bank, after tax.</div>
        <div class="money"><input class="in" id="f-sal" inputmode="decimal" placeholder="60000" value="${d.income.salary || ''}"></div>
        <label class="field"><span>Which day does it usually come?</span><select class="in" id="f-day">${dayOptions(d.income.salaryDay || 1)}</select></label>
        <div class="muted small">Your month in Paisa starts on this day.</div>`,
      read: (el, d) => { d.income.salary = numVal($('#f-sal', el)); d.income.salaryDay = +$('#f-day', el).value || 1; if (!d.income.salary) return 'Type your salary, or tap Skip.'; }, skip: true },
    { id: 'other', render: d => `<h1>Any other money coming in each month?</h1><div class="muted">Freelance work, rent you receive, and so on.</div>${editor('other', d, ['Freelance', 'Rent received', 'Side business'])}`,
      read: (el, d) => cleanList('other', d), skip: true },
    { id: 'fixed', render: d => `<h1>What are your fixed monthly costs?</h1><div class="muted">Bills that come every month. Add the day each one is paid.</div>${editor('fixed', d, ['Rent', 'Electricity', 'Phone', 'Internet', 'Maid', 'Gym', 'Society'])}`,
      read: (el, d) => { cleanList('fixed', d); d.fixed.forEach(f => { f.category = f.category || fixedCat(f.name); }); }, skip: true },
    { id: 'emis', render: d => `<h1>Any EMIs running?</h1><div class="muted">Per month amount and how many months are left.</div>${editor('emis', d)}`,
      read: (el, d) => { cleanList('emis', d); d.emis.forEach(e => { e.tickedFor = e.tickedFor || ym(); }); }, skip: true },
    { id: 'subs', render: d => `<h1>Which subscriptions do you pay for?</h1><div class="muted">Tap to add, then type the price.</div>${editor('subs', d, ['Netflix', 'Prime', 'JioHotstar', 'YouTube Premium', 'Spotify', 'Google AI Pro', 'iCloud'])}`,
      read: (el, d) => cleanList('subs', d), skip: true },
    { id: 'save', render: d => `<h1>How much do you want to save each month?</h1>
        <div class="money"><input class="in" id="f-save" inputmode="decimal" placeholder="10000" value="${d.savings.monthly || ''}"></div>
        <div class="card tint-accent" id="f-left">${leftText(d)}</div>`,
      read: (el, d) => { d.savings.monthly = numVal($('#f-save', el)); }, live: (el, d) => { d.savings.monthly = numVal($('#f-save', el)); $('#f-left', el).innerHTML = leftText(d); }, skip: true },
    { id: 'goals', render: d => `<h1>Saving for something?</h1><div class="muted">A trip, a phone, an emergency fund.</div>${editor('goals', d, ['Emergency fund', 'Trip', 'New phone'])}`,
      read: (el, d) => cleanList('goals', d), skip: true },
    { id: 'budget', enter: d => { if (!L.sumObj(d.budgets)) suggest(d); }, render: d => budgetHtml(d),
      read: (el, d) => { $$('[data-bud]', el).forEach(i => { d.budgets[i.dataset.bud] = numVal(i); }); },
      live: (el, d) => { $$('[data-bud]', el).forEach(i => { d.budgets[i.dataset.bud] = numVal(i); }); $('#f-plan', el).innerHTML = planText(d); }, skip: true },
    { id: 'cards', render: d => `<h1>Your credit cards</h1><div class="muted">Last 4 digits help me spot each card in SMS. The bill and due days come from your statement.</div>
        ${d.cards.map((c, i) => `<div class="card stack" style="border-left:6px solid ${esc(c.color)}">
          ${toggleHtml('c-on-' + i, c.name, c.on)}
          <div class="grid2"><label class="field"><span>Last 4 digits</span><input class="in" data-c="${i}" data-ck="last4" inputmode="numeric" maxlength="4" value="${esc(c.last4 || '')}"></label>
            <label class="field"><span>Limit</span><div class="money"><input class="in" data-c="${i}" data-ck="limit" inputmode="decimal" value="${c.limit || ''}"></div></label></div>
          <div class="grid2"><label class="field"><span>Bill made on day</span><select class="in" data-c="${i}" data-ck="statementDay">${dayOptions(c.statementDay)}</select></label>
            <label class="field"><span>Pay by day</span><select class="in" data-c="${i}" data-ck="dueDay">${dayOptions(c.dueDay)}</select></label></div>
          ${c.rewards.tier ? toggleHtml('c-g1-' + i, 'I have Google One', c.googleOne !== false, 'Your AI Pro plan includes it. Doubles your Stars.') : ''}
        </div>`).join('')}`,
      read: (el, d) => {
        d.cards.forEach((c, i) => {
          c.on = $('#c-on-' + i, el).checked;
          const g1 = $('#c-g1-' + i, el); if (g1) c.googleOne = g1.checked;
        });
        $$('[data-c]', el).forEach(x => { const c = d.cards[+x.dataset.c], k = x.dataset.ck; c[k] = k === 'last4' ? x.value.replace(/\D/g, '').slice(-4) : numVal(x); });
      }, skip: true },
    { id: 'accounts', render: d => `<h1>Which bank accounts get SMS alerts?</h1><div class="muted">Last 4 digits of the account. This tells bank spends apart from card spends.</div>${editor('accounts', d, ['HDFC', 'SBI', 'ICICI', 'Axis', 'Kotak'])}`,
      read: (el, d) => { d.accounts = d.accounts.filter(a => a.name && a.last4).map(a => ({ id: a.id || L.uid(), name: a.name, last4: String(a.last4).replace(/\D/g, '').slice(-4) })); }, skip: true },
    { id: 'alert', render: d => `<h1>Warn me when one spend is over…</h1><div class="money"><input class="in" id="f-big" inputmode="decimal" value="${d.alerts.bigSpend || 5000}"></div>
        <div class="muted">I also warn you about double charges and spends much bigger than usual.</div>`,
      read: (el, d) => { d.alerts.bigSpend = numVal($('#f-big', el)); }, skip: true },
    { id: 'connect', render: () => `<h1>Connect your Google Sheet</h1>
        <div>This brings in bank SMS, Gmail alerts and AI. The setup guide shows how to get these two values.</div>
        <label class="field"><span>Web app URL</span><input class="in" id="f-url" placeholder="https://script.google.com/macros/s/…/exec" value="${esc(store.backend.url)}"></label>
        <label class="field"><span>App key</span><input class="in" id="f-key" type="password" value="${esc(store.backend.key)}" autocomplete="off"></label>
        <button class="btn" id="f-test">Test</button><div class="muted small" id="f-res"></div>
        <div class="muted small">No Sheet yet? Tap Skip. Everything stays on this phone, and you can connect later in Settings.</div>`,
      read: (el) => { const u = $('#f-url', el).value.trim(), k = $('#f-key', el).value.trim(); if (u && k) setBackend(u, k); }, skip: true },
    { id: 'lock', render: () => `<h1>Lock Paisa with Face ID?</h1><div class="muted">So no one else can open it on your phone.</div>
        ${lockSupported() ? `<button class="btn ${pendingLock ? '' : 'primary'}" id="f-lock">${pendingLock ? 'Face ID lock is on ✓' : 'Turn on Face ID lock'}</button>` : '<div class="card tint-warn">Face ID lock works once the app is opened from your iPhone home screen.</div>'}`,
      skip: true },
    { id: 'done', render: d => doneHtml(d), next: 'Open Paisa' }
  ];
}
let pendingLock = null;

function leftText(d) {
  const a = avail(d), days = 30;
  return a > 0 ? `That leaves <b>${inr(a)}</b> a month to spend. About <b>${inr(a / days)}</b> a day.`
    : `<span class="bad-t">Costs and savings are more than your income by ${inr(-a)}.</span>`;
}
function planText(d) {
  const left = avail(d) - L.sumObj(d.budgets);
  return left >= 0 ? `Left to plan: <b>${inr(left)}</b>` : `<span class="bad-t">Over by ${inr(-left)}</span>`;
}
function budgetHtml(d) {
  const cats = spendCatsOf(d);
  return `<h1>Split your ${inr(Math.max(0, avail(d)))} spend money</h1><div class="muted">I filled in a starting split. Change any number.</div>
    <div class="stack">${cats.map(c => `<div class="row"><span>${esc(c)}</span><div class="money" style="width:150px"><input class="in num" data-bud="${esc(c)}" inputmode="decimal" value="${d.budgets[c] || ''}"></div></div>`).join('')}</div>
    <div class="row"><span id="f-plan">${planText(d)}</span><button class="btn sm" id="f-sug">Suggest again</button></div>`;
}
function doneHtml(d) {
  const inc = L.plannedIncome(d), com = L.committedTotal(d), sav = d.savings.monthly || 0, a = avail(d);
  return `<div class="hello">🎉</div><h1>All set${d.profile.name ? ', ' + esc(d.profile.name) : ''}!</h1>
    <div class="card"><table class="t">
      <tr><td>Money in</td><td class="r num">${inr(inc)}</td></tr>
      <tr><td>Fixed, EMIs and subscriptions</td><td class="r num">−${inr(com)}</td></tr>
      <tr><td>Savings</td><td class="r num">−${inr(sav)}</td></tr>
      <tr><td><b>To spend each month</b></td><td class="r num"><b>${inr(a)}</b></td></tr>
      <tr><td>About per day</td><td class="r num">${inr(a / 30)}</td></tr></table></div>
    <div class="muted">Next: add Paisa to your home screen, and set up the SMS Shortcut from the guide.</div>`;
}

export function openSetup() {
  const d = cloneCfg();
  d.income.other = d.income.other || []; d.accounts = d.accounts || [];
  const list = steps();
  let i = 0;
  const wiz = document.createElement('div');
  wiz.className = 'wiz';
  wiz.innerHTML = `<div class="wiz-in"><div class="wiz-prog"><i></i></div><div class="wiz-body"></div>
    <div class="wiz-nav"><button class="btn back" id="w-back">Back</button><button class="btn" id="w-skip">Skip</button><button class="btn primary" id="w-next">Next</button></div></div>`;
  document.body.appendChild(wiz);
  const body = $('.wiz-body', wiz);

  const draw = () => {
    const st = list[i];
    if (st.enter) st.enter(d);
    body.innerHTML = st.render(d);
    $('.wiz-prog i', wiz).style.width = Math.round((i / (list.length - 1)) * 100) + '%';
    $('#w-back', wiz).style.visibility = i === 0 ? 'hidden' : 'visible';
    $('#w-skip', wiz).style.display = st.skip ? '' : 'none';
    $('#w-next', wiz).textContent = st.next || 'Next';
    body.scrollTop = 0;
    const first = body.querySelector('input:not([type=checkbox]),select');
    if (first && !first.value) setTimeout(() => first.focus(), 120);
  };
  const readStep = () => { const st = list[i]; return st.read ? st.read(body, d) : null; };
  const finish = async () => {
    d.logic.committedCategories = committedOf(d);
    d.spendCategories = spendCatsOf(d);
    d.setupDone = true;
    d.startedAt = d.startedAt || new Date().toISOString();
    const first = !store.meta.setupDone;
    saveConfig(d, first ? 'setup' : 'setup again');
    setMeta({ setupDone: true, lockId: pendingLock || store.meta.lockId });
    if (first && !store.notes.length) {
      if (d.income.salary) addNote(`Salary ${inr(d.income.salary)} comes on day ${d.income.salaryDay}.`);
      d.goals.forEach(g => addNote(`Saving for ${g.name}: target ${inr(g.target)}.`));
    }
    wiz.remove();
    if (connected()) sync();
    window.dispatchEvent(new CustomEvent('paisa:render'));
  };

  wiz.addEventListener('input', e => {
    const t = e.target;
    if (t.dataset.l) { const row = LISTS[t.dataset.l].get(d)[+t.dataset.i]; const f = LISTS[t.dataset.l].fields.find(x => x.k === t.dataset.k); row[t.dataset.k] = f && f.num ? numVal(t) : t.value; }
    const st = list[i]; if (st.live) st.live(body, d);
  });
  wiz.addEventListener('change', e => {
    const t = e.target;
    if (t.dataset.l) { const row = LISTS[t.dataset.l].get(d)[+t.dataset.i]; row[t.dataset.k] = +t.value || null; }
  });
  wiz.addEventListener('keydown', e => { if (e.key === 'Enter' && e.target.tagName === 'INPUT') { e.preventDefault(); $('#w-next', wiz).click(); } });
  wiz.addEventListener('click', async e => {
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.add) { LISTS[b.dataset.add].get(d).push({ id: L.uid(), name: b.dataset.name || '' }); draw(); return; }
    if (b.dataset.rm) { LISTS[b.dataset.rm].get(d).splice(+b.dataset.i, 1); draw(); return; }
    if (b.id === 'f-sug') { suggest(d); draw(); return; }
    if (b.id === 'f-test') {
      const res = $('#f-res', body), u = $('#f-url', body).value.trim(), k = $('#f-key', body).value.trim();
      res.textContent = 'Testing…';
      try {
        const r = await api('ping', {}, u, k);
        const all = await api('all', {}, u, k);
        if (all.config && all.config.setupDone) {
          res.innerHTML = 'Connected. Your Sheet already has Paisa data. <button class="btn sm primary" id="f-use">Use it and finish</button>';
        } else res.textContent = 'Connected. AI is ' + (r.ai ? 'on.' : 'off. Add GEMINI_KEY to turn it on.');
      } catch (err) { res.textContent = 'Did not work: ' + err.message; }
      return;
    }
    if (b.id === 'f-use') {
      setBackend($('#f-url', body).value.trim(), $('#f-key', body).value.trim());
      const r = await sync();
      if (r.ok) { setMeta({ setupDone: true }); wiz.remove(); window.dispatchEvent(new CustomEvent('paisa:render')); toast('Loaded from your Sheet'); }
      else toast('Could not load: ' + r.error);
      return;
    }
    if (b.id === 'f-lock') {
      try { pendingLock = await enableLock(); draw(); } catch (err) { toast('Face ID did not turn on: ' + err.message); }
      return;
    }
    if (b.id === 'w-back') { readStep(); i = Math.max(0, i - 1); draw(); return; }
    if (b.id === 'w-skip') { i++; draw(); return; }
    if (b.id === 'w-next') {
      const err = readStep();
      if (err) { toast(err); return; }
      if (i === list.length - 1) return finish();
      i++; draw();
    }
  });
  draw();
}
