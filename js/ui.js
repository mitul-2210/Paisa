// Small UI helpers shared by every screen.
export const L = window.PaisaLogic;

export function esc(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
export function inr(n) {
  n = Math.round(+n || 0);
  return (n < 0 ? '−' : '') + '₹' + Math.abs(n).toLocaleString('en-IN');
}
export function kInr(n) {
  n = +n || 0; const a = Math.abs(n), s = n < 0 ? '−' : '';
  if (a >= 1e5) return s + '₹' + (a / 1e5).toFixed(a >= 1e6 ? 0 : 1).replace(/\.0$/, '') + 'L';
  if (a >= 1e4) return s + '₹' + (a / 1e3).toFixed(1).replace(/\.0$/, '') + 'k';
  return inr(n);
}
const MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export function dmy(d) { d = new Date(d); return d.getDate() + ' ' + MON[d.getMonth()]; }
export function monthName(d) { return ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'][new Date(d).getMonth()]; }
export function dayLabel(d) {
  const n = L.daysBetween(d, new Date());
  if (n === 0) return 'Today'; if (n === 1) return 'Yesterday';
  return dmy(d);
}
export function dueText(n) {
  if (n < 0) return (-n) + (n === -1 ? ' day late' : ' days late');
  if (n === 0) return 'today'; if (n === 1) return 'tomorrow';
  return 'in ' + n + ' days';
}
export function pctBar(p, cls) {
  const w = Math.max(0, Math.min(100, Math.round(p * 100)));
  const c = cls || (p >= 1 ? 'bad' : p >= 0.85 ? 'warn' : '');
  return `<div class="bar"><i class="${c}" style="width:${w}%"></i></div>`;
}
export const CAT_ICON = {
  Food: '🍛', Groceries: '🥬', Shopping: '🛍️', Travel: '🚕', Fuel: '⛽', Health: '💊', Fun: '🎬', Bills: '💡', Other: '🧾',
  Rent: '🏠', EMI: '📆', Subscriptions: '🔁', Education: '📚', Gifts: '🎁', Income: '💰', 'Card bill': '💳', Transfer: '↔️', Investments: '📈'
};
export function catIcon(c) { return CAT_ICON[c] || '•'; }

export function $(sel, el = document) { return el.querySelector(sel); }
export function $$(sel, el = document) { return [...el.querySelectorAll(sel)]; }

let toastTimer;
export function toast(msg, ms = 2600) {
  const t = $('#toast'); t.textContent = msg; t.classList.add('show');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('show'), ms);
}

export function openSheet(html, { onMount, full } = {}) {
  const el = document.createElement('div');
  el.className = 'sheet-wrap';
  el.innerHTML = `<div class="scrim" data-close></div><div class="sheet ${full ? 'full' : ''}" role="dialog" aria-modal="true"><div class="grab"></div>${html}</div>`;
  $('#layer').appendChild(el);
  requestAnimationFrame(() => requestAnimationFrame(() => el.classList.add('open')));
  const close = () => closeSheet(el);
  el.addEventListener('click', e => { if (e.target.closest('[data-close]')) close(); });
  if (onMount) onMount(el.querySelector('.sheet'), close);
  return close;
}
export function closeSheet(el) {
  el = el || $$('.sheet-wrap').pop();
  if (!el) return;
  el.classList.remove('open');
  setTimeout(() => el.remove(), 230);
}

// Ask a quick question in a sheet. Resolves with the value or null.
export function promptSheet({ title, label, value = '', type = 'number', money = true, help = '' }) {
  return new Promise(resolve => {
    let done = false;
    openSheet(`<h2>${esc(title)}</h2>${help ? `<div class="muted">${esc(help)}</div>` : ''}
      <label class="field"><span>${esc(label || '')}</span>
      <div class="${money && type === 'number' ? 'money' : ''}"><input class="in" id="pv" type="${type === 'number' ? 'text' : type}" ${type === 'number' ? 'inputmode="decimal"' : ''} value="${esc(value)}"></div></label>
      <div class="sheet-actions"><button class="btn" data-close>Cancel</button><button class="btn primary" id="pok">Save</button></div>`, {
      onMount(s, close) {
        const inp = $('#pv', s); setTimeout(() => inp.focus(), 250);
        const ok = () => { done = true; const v = inp.value.trim(); close(); resolve(type === 'number' ? (v === '' ? null : +v.replace(/[,₹\s]/g, '')) : v); };
        $('#pok', s).onclick = ok; inp.onkeydown = e => { if (e.key === 'Enter') ok(); };
        s.parentElement.addEventListener('click', e => { if (!done && e.target.closest('[data-close]')) resolve(null); });
      }
    });
  });
}
export function confirmSheet(title, text, okText = 'Yes', danger = false) {
  return new Promise(resolve => {
    let done = false;
    openSheet(`<h2>${esc(title)}</h2><div>${esc(text)}</div>
      <div class="sheet-actions"><button class="btn" data-close>No</button><button class="btn ${danger ? 'danger' : 'primary'}" id="cok">${esc(okText)}</button></div>`, {
      onMount(s, close) {
        $('#cok', s).onclick = () => { done = true; close(); resolve(true); };
        s.parentElement.addEventListener('click', e => { if (!done && e.target.closest('[data-close]')) resolve(false); });
      }
    });
  });
}

export function numVal(el) { const v = String(el?.value ?? '').replace(/[,₹\s]/g, ''); return v === '' ? 0 : +v || 0; }
export function dayOptions(sel) {
  let o = ''; for (let d = 1; d <= 31; d++) o += `<option value="${d}" ${+sel === d ? 'selected' : ''}>${d}</option>`; return o;
}
export function toggleHtml(id, label, on, sub = '') {
  return `<label class="toggle"><span><b>${esc(label)}</b>${sub ? `<br><span class="muted">${esc(sub)}</span>` : ''}</span>
    <span class="switch"><input type="checkbox" id="${id}" ${on ? 'checked' : ''}><i></i></span></label>`;
}
export function fileToBase64(file) {
  return new Promise((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(String(r.result).split(',')[1]);
    r.onerror = rej; r.readAsDataURL(file);
  });
}
// Shrink big photos before upload so they stay well under the backend limit.
export async function imageToBase64(file, max = 1600) {
  if (!file.type.startsWith('image/')) return { data: await fileToBase64(file), mime: file.type || 'application/pdf' };
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = url; });
    const k = Math.min(1, max / Math.max(img.width, img.height));
    const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
    return { data: c.toDataURL('image/jpeg', 0.85).split(',')[1], mime: 'image/jpeg' };
  } finally { URL.revokeObjectURL(url); }
}

export const ICON = {
  home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/></svg>',
  cards: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="2.5" y="5" width="19" height="14" rx="2.5"/><path d="M2.5 10h19M6.5 15h4"/></svg>',
  ask: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-4.6A8 8 0 1 1 21 12z"/><path d="M9 11h.01M12 11h.01M15 11h.01"/></svg>',
  plan: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/></svg>',
  gear: '<svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/></svg>',
  cam: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13.5" r="3.5"/></svg>',
  send: '<svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12h14M13 6l6 6-6 6"/></svg>'
};
