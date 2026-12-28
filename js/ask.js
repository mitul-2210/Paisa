// Ask tab: chat with the AI, exact maths cards, and app changes that need the user's OK.
import { L, esc, inr, $, toast, openSheet, numVal, imageToBase64, ICON, dueText } from './ui.js';
import { store, api, connected, saveChat, addNote, deleteNote, saveConfig, undoConfig, sync } from './store.js';
import { applyChanges, checkChanges, describe } from './changes.js';
import { bestHtml } from './cards.js';

let busy = false;

function redraw(el) { if (el.dataset.tab === 'ask') renderAsk(el); }
function aiReady() { return connected() && store.backend.ai; }

function context() {
  const cfg = store.cfg, now = new Date(), s = L.summary(cfg, store.txns, now);
  const cards = cfg.cards.filter(c => c.on).map(c => {
    const st = L.cardStatus(c, store.txns, now);
    return { id: c.id, name: c.name, limit: c.limit, used: st.used, billDue: st.owe, dueInDays: st.dueIn, upi: c.upi,
      googleOne: c.googleOne, statementDay: c.statementDay, dueDay: c.dueDay, rewards: c.rewards, annualFee: c.annualFee, feeWaiver: c.feeWaiver };
  });
  const recent = store.txns.filter(t => t.kind !== 'bill').sort((a, b) => new Date(b.ts) - new Date(a.ts)).slice(0, 80)
    .map(t => ({ d: L.ymd(t.ts), amt: t.amount, dir: t.dir, shop: t.merchant, group: t.category, card: t.card || t.mode, items: (t.items || []).slice(0, 5).map(i => i.name) }));
  const r = L.report(cfg, store.txns, now);
  return {
    today: L.ymd(now),
    month: { budget: Math.round(s.budget), spent: Math.round(s.spent), left: Math.round(s.left), daysLeft: s.daysLeft,
      safeToday: Math.round(s.safeToday), perDay: Math.round(s.perDay), spentByGroup: s.byCat, incomePlanned: s.plannedIncome,
      incomeReceived: s.income, committed: s.committed, savings: s.savings, lastMonthSpent: r.before, topShops: r.top },
    bills: L.upcomingBills(cfg, store.txns, now, 31).map(b => ({ name: b.name, amount: b.amount, dueIn: b.dueIn })),
    repeatCharges: L.recurring(cfg, store.txns).slice(0, 10),
    friendsOwe: L.owed(store.txns).map(o => ({ person: o.person, amount: o.amount })),
    refundsWaiting: L.pendingRefunds(store.txns).map(t => ({ shop: t.merchant, amount: t.amount })),
    memory: store.notes.map(n => n.text),
    cards,
    config: { profile: cfg.profile, income: cfg.income, fixed: cfg.fixed, emis: cfg.emis, subscriptions: cfg.subscriptions, savings: cfg.savings,
      goals: cfg.goals, budgets: cfg.budgets, alerts: cfg.alerts, logic: cfg.logic, emiDefaults: cfg.emiDefaults, widgets: cfg.widgets,
      spendCategories: cfg.spendCategories, categories: cfg.categories, accounts: cfg.accounts, rules: cfg.rules.slice(0, 80) },
    recent
  };
}

// ---------- maths cards ----------
const VERDICT = { yes: ['ok', 'Fits'], tight: ['warn', 'Tight'], no: ['bad', 'No'] };
function chip(v, emi) {
  const [c, t] = VERDICT[v] || VERDICT.no;
  return `<span class="chip ${c}">${emi && v === 'tight' ? 'Cuts savings' : t}</span>`;
}
function affordCard(x) {
  const a = L.afford(store.cfg, store.txns, new Date(), +x.amount || 0, { months: x.months, merchant: x.merchant, noCost: x.noCost });
  const best = a.best && !a.best.blocked ? a.best : null;
  return `<div class="card stack">
    <div class="row"><b>${esc(x.merchant || 'Buy')} for ${inr(a.amount)}?</b></div>
    <div class="row"><span>Pay now in full</span>${chip(a.cash.verdict)}</div>
    <div class="muted small">${a.cash.leftAfter >= 0 ? `Leaves ${inr(a.cash.leftAfter)} this month, ${inr(a.cash.perDayAfter)} a day.` : `Goes over this month by ${inr(-a.cash.leftAfter)}.`}
      ${a.cash.fromSavings ? ` You could take ${inr(a.cash.fromSavings)} from savings.` : ''}</div>
    <table class="t"><tr><th>EMI</th><th class="r">Per month</th><th class="r">Extra cost</th><th class="r"></th></tr>
      ${a.emis.map(e => `<tr><td>${e.months} mo</td><td class="r num">${inr(e.monthly)}</td><td class="r num">${inr(e.extra)}</td><td class="r">${chip(e.verdict, true)}</td></tr>`).join('')}</table>
    <div class="muted small">Free room each month: ${inr(Math.max(0, a.room))}. ${x.noCost ? 'No-cost EMI still charges GST on interest plus a fee.' : `At ${store.cfg.emiDefaults.rate}% a year plus ${inr(store.cfg.emiDefaults.fee)} fee and GST.`}</div>
    ${best ? `<div class="row"><span>Best card</span><b>${esc(best.card.short || best.card.name)} · ${inr(best.value)} back</b></div>
      ${best.card.rewards && best.card.rewards.noRewardOnEmi ? '<div class="muted small">On EMI, Millennia gives no cashback.</div>' : ''}` : ''}
  </div>`;
}
function budgetCard() {
  const s = L.summary(store.cfg, store.txns, new Date()), b = store.cfg.budgets;
  const rows = store.cfg.spendCategories.filter(c => +b[c] > 0 || s.byCat[c]).map(c => {
    const left = Math.round((+b[c] || 0) * s.factor) - (s.byCat[c] || 0);
    return `<tr><td>${esc(c)}</td><td class="r num ${left < 0 ? 'bad-t' : ''}">${inr(left)}</td><td class="r num">${left > 0 ? inr(left / s.daysLeft) : '–'}</td></tr>`;
  }).join('');
  return `<div class="card stack"><div class="row"><b>Rest of the month</b><span class="muted">${s.daysLeft} days</span></div>
    <table class="t"><tr><th>Group</th><th class="r">Left</th><th class="r">Per day</th></tr>${rows}</table>
    <div class="row"><span>All together</span><b class="num">${inr(Math.max(0, s.perDay))} a day</b></div></div>`;
}
function showCard(x) {
  try {
    if (x.type === 'afford' && +x.amount > 0) return affordCard(x);
    if (x.type === 'bestcard') return bestHtml(L.bestCards(store.cfg, { merchant: x.merchant || '', amount: +x.amount || 1000, mode: x.mode || 'online' }, store.txns, new Date()));
    if (x.type === 'budget') return budgetCard();
  } catch (e) { console.warn(e); }
  return '';
}

// ---------- messages ----------
function msgHtml(m, i) {
  if (m.role === 'user') return `<div class="msg me">${esc(m.text)}</div>`;
  let h = `<div class="msg ai">${esc(m.text)}`;
  (m.show || []).forEach(x => { h += showCard(x); });
  if (m.changes && m.changes.length) {
    h += `<div class="card ${m.changeState === 'done' ? 'tint-ok' : m.changeState === 'error' ? 'tint-bad' : 'tint-accent'} stack">
      <b>${m.changeState === 'done' ? 'Changed' : m.changeState === 'no' ? 'Not changed' : 'Change the app?'}</b>
      ${m.changes.map(c => `<div class="small">• ${esc(describe(c, store.cfg))}${c.why ? `<br><span class="muted">${esc(c.why)}</span>` : ''}</div>`).join('')}
      ${m.changeState === 'error' ? `<div class="small bad-t">Can’t do this: ${esc(m.changeError)}</div>` : ''}
      ${m.changeState === 'pending' ? `<div class="row"><button class="btn sm" data-no="${i}">No</button><button class="btn sm primary" data-allow="${i}">Allow</button></div>` : ''}
      ${m.changeState === 'done' && store.versions[0] && store.versions[0].ts === m.versionTs ? `<button class="btn sm" data-undo="${i}">Undo</button>` : ''}
    </div>`;
  }
  if (m.saved && m.saved.length) {
    m.saved.forEach(id => { const n = store.notes.find(x => x.id === id); if (n) h += `<div class="small muted" style="margin-top:6px">Saved to memory: “${esc(n.text)}” <button class="link" data-forget="${esc(id)}">Remove</button></div>`; });
  }
  return h + '</div>';
}

function parseAmount(text) {
  const m = String(text).replace(/,/g, '').match(/(?:₹|rs\.?|inr)?\s*(\d+(?:\.\d+)?)\s*(k|lakh|lac|l)?\b/i);
  if (!m) return 0;
  let n = +m[1]; const u = (m[2] || '').toLowerCase();
  if (u === 'k') n *= 1000; else if (u) n *= 100000;
  return n;
}
function localAnswer(text) {
  const n = parseAmount(text), t = text.toLowerCase();
  if (/afford|buy|emi|purchase/.test(t) && n) return { text: 'Here is the maths.', show: [{ type: 'afford', amount: n, merchant: '' }] };
  if (/card|pay with|which/.test(t)) {
    const r = store.cfg.rules.find(r => t.includes(r.match));
    return { text: 'Best card for this:', show: [{ type: 'bestcard', merchant: r ? r.merchant : '', amount: n || 1000, mode: /upi|qr/.test(t) ? 'upi' : 'online' }] };
  }
  if (/rest|left|budget|month|day/.test(t)) return { text: 'Here is how to spread what is left.', show: [{ type: 'budget' }] };
  return { text: 'AI is off right now. Connect the Google Sheet and add a Gemini key to chat. I can still do afford, card and budget maths.' };
}

export function renderAsk(el) {
  const s = L.summary(store.cfg, store.txns, new Date());
  const chips = ['Can I afford…', 'Which card for…', 'Plan the rest of the month', 'Month story', 'Any odd spends?'];
  el.innerHTML = `<div class="grid2">
      <div class="card"><div class="muted">Safe today</div><div style="font-size:24px;font-weight:800;color:var(--accent)" class="num">${inr(Math.max(0, s.safeToday))}</div></div>
      <div class="card"><div class="muted">Month left</div><div style="font-size:24px;font-weight:800" class="num">${inr(s.left)}</div></div></div>
    ${aiReady() ? '' : `<div class="card tint-warn small">AI is off. ${connected() ? 'Add GEMINI_KEY in your Apps Script, then tap Sync on Home.' : 'Connect your Google Sheet in Plan › Settings.'} Maths cards still work.</div>`}
    <div class="chat" id="chat">${store.chat.length ? store.chat.map(msgHtml).join('') : `<div class="msg ai">Ask me things like “Can I buy a ₹40k phone?” or “Add a fuel tile to Home”.</div>`}
      ${busy ? '<div class="typing">Thinking…</div>' : ''}</div>
    <div class="quick">${chips.map(c => `<button class="pill" data-q="${esc(c)}">${esc(c)}</button>`).join('')}</div>
    <div class="composer"><input class="in" id="ask-in" placeholder="Ask or add a spend…" enterkeyhint="send" autocomplete="off">
      <button class="btn" id="ask-cam" title="Read a bill or screenshot">${ICON.cam}</button>
      <button class="btn primary" id="ask-go" title="Send">${ICON.send}</button>
      <input type="file" id="ask-file" accept="image/*,application/pdf" hidden></div>`;
  requestAnimationFrame(() => window.scrollTo(0, document.body.scrollHeight));

  const input = $('#ask-in', el);
  const go = () => { const v = input.value.trim(); if (!v || busy) return; input.value = ''; send(v, el); };
  $('#ask-go', el).onclick = go;
  input.onkeydown = e => { if (e.key === 'Enter') go(); };
  $('#ask-cam', el).onclick = () => $('#ask-file', el).click();
  $('#ask-file', el).onchange = async e => {
    const f = e.target.files[0]; e.target.value = '';
    if (!f) return;
    if (!connected()) { toast('Connect your Google Sheet first'); return; }
    if (!store.backend.ai) { toast('Reading photos needs AI'); return; }
    store.chat.push({ role: 'user', text: '📎 ' + (f.type.includes('pdf') ? 'PDF' : 'Photo') + ': ' + f.name });
    busy = true; redraw(el);
    try {
      const { data, mime } = await imageToBase64(f);
      const r = await api(f.type.includes('pdf') ? 'file' : 'image', { data, mime });
      store.chat.push({ role: 'ai', text: r.say || 'Done' });
      sync();
    } catch (err) { store.chat.push({ role: 'ai', text: 'Could not read it: ' + err.message }); }
    busy = false; saveChat(); redraw(el);
  };
  el.onclick = e => {
    const q = e.target.closest('[data-q]');
    if (q) {
      const v = q.dataset.q;
      if (v === 'Can I afford…') return affordForm(el);
      if (v === 'Which card for…') return window.dispatchEvent(new CustomEvent('paisa:tab', { detail: 'cards' }));
      if (v === 'Plan the rest of the month' && !aiReady()) { store.chat.push({ role: 'user', text: v }, { role: 'ai', text: 'Here is how to spread what is left.', show: [{ type: 'budget' }] }); saveChat(); return redraw(el); }
      return send(v, el);
    }
    const b = e.target.closest('button'); if (!b) return;
    if (b.dataset.allow) {
      const m = store.chat[+b.dataset.allow];
      try {
        const next = applyChanges(store.cfg, m.changes);
        const ask = [...store.chat.slice(0, +b.dataset.allow)].reverse().find(x => x.role === 'user');
        saveConfig(next, 'AI: ' + (ask ? ask.text : 'change').slice(0, 120));
        m.changeState = 'done'; m.versionTs = store.versions[0].ts; toast('Changed');
      } catch (err) { m.changeState = 'error'; m.changeError = err.message; }
      saveChat(); redraw(el);
    }
    if (b.dataset.no) { store.chat[+b.dataset.no].changeState = 'no'; saveChat(); redraw(el); }
    if (b.dataset.undo) { undoConfig(); store.chat[+b.dataset.undo].changeState = 'no'; saveChat(); toast('Undone'); redraw(el); }
    if (b.dataset.forget) { deleteNote(b.dataset.forget); toast('Removed from memory'); redraw(el); }
  };
}

function affordForm(el) {
  let mode = 'normal';
  openSheet(`<h2>Can I afford it?</h2>
    <label class="field"><span>Price</span><div class="money"><input class="in" id="af-a" inputmode="decimal"></div></label>
    <label class="field"><span>Where (optional)</span><input class="in" id="af-m" placeholder="Flipkart, Croma…"></label>
    <div class="seg"><button class="on" data-em="normal">Normal EMI</button><button data-em="nocost">No-cost EMI</button></div>
    <div class="sheet-actions"><button class="btn" data-close>Cancel</button><button class="btn primary" id="af-go">Check</button></div>`, {
    onMount(s, close) {
      setTimeout(() => $('#af-a', s).focus(), 250);
      s.addEventListener('click', e => { const b = e.target.closest('[data-em]'); if (b) { mode = b.dataset.em; s.querySelectorAll('[data-em]').forEach(x => x.classList.toggle('on', x === b)); } });
      $('#af-go', s).onclick = () => {
        const a = numVal($('#af-a', s)); if (!(a > 0)) return toast('Type a price');
        const m = $('#af-m', s).value.trim();
        store.chat.push({ role: 'user', text: `Can I afford ${inr(a)}${m ? ' at ' + m : ''}?` },
          { role: 'ai', text: 'Here is the maths.', show: [{ type: 'afford', amount: a, merchant: m, noCost: mode === 'nocost' }] });
        saveChat(); close(); redraw(el);
      };
    }
  });
}

async function send(text, el) {
  store.chat.push({ role: 'user', text });
  if (!aiReady()) { store.chat.push(Object.assign({ role: 'ai' }, localAnswer(text))); saveChat(); return redraw(el); }
  busy = true; saveChat(); redraw(el);
  try {
    const hist = store.chat.slice(-9, -1).map(m => ({ role: m.role, text: m.text }));
    const r = await api('ask', { question: text, context: context(), history: hist });
    const msg = { role: 'ai', text: r.reply || 'Done.', show: Array.isArray(r.show) ? r.show.slice(0, 3) : [], changes: Array.isArray(r.changes) ? r.changes.slice(0, 10) : [] };
    if (msg.changes.length) { const err = checkChanges(store.cfg, msg.changes); msg.changeState = err ? 'error' : 'pending'; msg.changeError = err; }
    (Array.isArray(r.remember) ? r.remember : []).slice(0, 3).forEach(t => { if (t && String(t).trim()) { const n = addNote(String(t).trim()); (msg.saved = msg.saved || []).push(n.id); } });
    store.chat.push(msg);
  } catch (e) {
    store.chat.push(Object.assign({ role: 'ai' }, localAnswer(text), { text: 'Could not reach AI (' + e.message + '). ' + localAnswer(text).text }));
  }
  busy = false; saveChat(); redraw(el);
}
