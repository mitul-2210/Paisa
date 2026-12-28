// App state, saved on the phone, and synced with the Google Sheet backend when connected.
import { L } from './ui.js';

const KEY = 'paisa.data.v1', BKEY = 'paisa.backend.v1', OKEY = 'paisa.outbox.v1', CKEY = 'paisa.chat.v1';
const clone = o => (typeof structuredClone === 'function' ? structuredClone(o) : JSON.parse(JSON.stringify(o)));

export const store = {
  cfg: null, txns: [], notes: [], versions: [], chat: [],
  meta: { setupDone: false, lockId: null, lastSync: null },
  backend: { url: '', key: '', ai: false },
  status: 'local', // local | synced | offline | syncing
  outbox: [],
  _subs: []
};

function read(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch { return d; } }
function write(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { console.warn('save failed', e); } }

// Fill in keys that newer versions of the app added.
function upgrade(cfg) {
  const d = L.defaultConfig();
  for (const k of Object.keys(d)) if (cfg[k] === undefined) cfg[k] = clone(d[k]);
  cfg.logic = Object.assign({}, d.logic, cfg.logic);
  cfg.alerts = Object.assign({}, d.alerts, cfg.alerts);
  cfg.emiDefaults = Object.assign({}, d.emiDefaults, cfg.emiDefaults);
  return cfg;
}

export function load() {
  const d = read(KEY, null);
  if (d) {
    store.cfg = upgrade(d.cfg || L.defaultConfig()); store.txns = d.txns || []; store.notes = d.notes || [];
    store.versions = d.versions || []; store.meta = Object.assign(store.meta, d.meta || {});
  } else store.cfg = L.defaultConfig();
  store.backend = Object.assign(store.backend, read(BKEY, {}));
  store.outbox = read(OKEY, []);
  store.chat = read(CKEY, []);
  store.status = connected() ? 'offline' : 'local';
}
export function save() {
  write(KEY, { cfg: store.cfg, txns: store.txns, notes: store.notes, versions: store.versions, meta: store.meta });
  write(OKEY, store.outbox);
}
export function saveChat() { write(CKEY, store.chat.slice(-60)); }
export function onChange(fn) { store._subs.push(fn); }
export function emit() { store._subs.forEach(fn => { try { fn(); } catch (e) { console.error(e); } }); }
function commit() { save(); emit(); }

// ---------- backend ----------
export function connected() { return !!(store.backend.url && store.backend.key); }
export async function api(action, body = {}, url = store.backend.url, key = store.backend.key) {
  if (!url || !key) throw new Error('Not connected');
  const res = await fetch(url, {
    method: 'POST', redirect: 'follow',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify(Object.assign({}, body, { action, key }))
  });
  const j = await res.json().catch(() => ({ ok: false, error: 'Bad reply from Google (' + res.status + ')' }));
  if (!j.ok) throw new Error(j.error || 'Request failed');
  return j;
}
export function setBackend(url, key) {
  store.backend.url = String(url || '').trim(); store.backend.key = String(key || '').trim();
  write(BKEY, store.backend);
}
function queue(action, body) {
  if (!connected()) return;
  store.outbox.push({ action, body, at: Date.now() });
  save(); flush();
}
let flushing = false;
export async function flush() {
  if (flushing || !connected()) return;
  flushing = true;
  try {
    while (store.outbox.length) {
      const job = store.outbox[0];
      await api(job.action, job.body);
      store.outbox.shift(); save();
    }
    if (store.status !== 'syncing') { store.status = 'synced'; emit(); }
  } catch (e) {
    store.status = 'offline'; emit();
  } finally { flushing = false; }
}
// Pull everything from the Sheet. The Sheet wins once the phone has nothing waiting to send.
export async function sync() {
  if (!connected()) { store.status = 'local'; emit(); return { ok: false }; }
  store.status = 'syncing'; emit();
  try {
    await flush();
    if (store.outbox.length) throw new Error('Offline');
    const r = await api('all');
    store.backend.ai = !!r.ai; write(BKEY, store.backend);
    if (r.config) {
      store.cfg = upgrade(r.config);
      store.txns = r.txns || []; store.notes = r.notes || [];
      if (r.config.profile && r.config.version) store.meta.setupDone = store.meta.setupDone || !!r.config.setupDone;
    } else if (store.meta.setupDone) {
      // First connect: send what this phone has.
      await api('saveConfig', { config: store.cfg, reason: 'first upload' });
      await api('bulkAdd', { txns: store.txns, notes: store.notes });
    }
    store.meta.lastSync = Date.now(); store.status = 'synced';
    commit();
    return { ok: true };
  } catch (e) {
    store.status = 'offline'; emit();
    return { ok: false, error: e.message };
  }
}

// ---------- data changes ----------
export function addTxn(t) {
  t = Object.assign({ id: L.uid(), ts: new Date().toISOString(), dir: 'out', source: 'manual', items: [] }, t);
  L.enrich(store.cfg, t);
  store.txns.push(t); commit(); queue('addTxn', { txn: t });
  return t;
}
export function addTxns(list) {
  list = list.map(t => L.enrich(store.cfg, Object.assign({ id: L.uid(), ts: new Date().toISOString(), dir: 'out', source: 'manual', items: [] }, t)));
  if (!list.length) return list;
  store.txns.push(...list); commit(); queue('bulkAdd', { txns: list });
  return list;
}
export function updateTxn(t) {
  const i = store.txns.findIndex(x => x.id === t.id);
  if (i >= 0) store.txns[i] = t; else store.txns.push(t);
  commit(); queue('updateTxn', { txn: t });
}
export function deleteTxn(id) {
  store.txns = store.txns.filter(x => x.id !== id); commit(); queue('deleteTxn', { id });
}
export function saveConfig(cfg, reason = 'edit') {
  store.versions.unshift({ ts: Date.now(), reason, cfg: clone(store.cfg) });
  store.versions = store.versions.slice(0, 30);
  store.cfg = cfg; commit(); queue('saveConfig', { config: cfg, reason });
}
export function editConfig(fn, reason) { const c = clone(store.cfg); fn(c); saveConfig(c, reason); }
export function undoConfig() {
  const v = store.versions.shift();
  if (!v) return false;
  store.cfg = upgrade(v.cfg); commit(); queue('saveConfig', { config: store.cfg, reason: 'undo: ' + v.reason });
  return v;
}
export function addNote(text) {
  const n = { id: L.uid(), ts: new Date().toISOString(), text: String(text).slice(0, 500) };
  store.notes.push(n); commit(); queue('addNote', n); return n;
}
export function deleteNote(id) { store.notes = store.notes.filter(n => n.id !== id); commit(); queue('deleteNote', { id }); }
export function setMeta(patch) { Object.assign(store.meta, patch); commit(); }
export function cloneCfg() { return clone(store.cfg); }
export function resetAll() {
  [KEY, OKEY, CKEY].forEach(k => localStorage.removeItem(k));
}
export function exportData() {
  return JSON.stringify({ app: 'paisa', at: new Date().toISOString(), cfg: store.cfg, txns: store.txns, notes: store.notes }, null, 1);
}
export function importData(text) {
  const d = JSON.parse(text);
  if (d.app !== 'paisa' || !d.cfg) throw new Error('Not a Paisa backup');
  store.cfg = upgrade(d.cfg); store.txns = d.txns || []; store.notes = d.notes || [];
  store.meta.setupDone = true; commit();
  if (connected()) { queue('saveConfig', { config: store.cfg, reason: 'restore backup' }); queue('bulkAdd', { txns: store.txns, notes: store.notes }); }
}
