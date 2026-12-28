// Apply changes the AI proposes, only after the user taps Allow.
import { L, inr } from './ui.js';

const ROOTS = ['budgets', 'income', 'savings', 'goals', 'fixed', 'emis', 'subscriptions', 'cards', 'rules', 'alerts',
  'widgets', 'logic', 'emiDefaults', 'spendCategories', 'accounts'];
const WIDGETS = ['safe', 'bills', 'today', 'stat', 'budget', 'goal', 'note', 'owed', 'refunds', 'subs', 'card'];
const clone = o => JSON.parse(JSON.stringify(o));

function findIn(arr, key) {
  const i = arr.findIndex(x => x === key || (x && typeof x === 'object' && (x.id === key || x.name === key || x.match === key)));
  if (i >= 0) return i;
  return /^\d+$/.test(key) && +key < arr.length ? +key : -1;
}
function walk(obj, segs) {
  let cur = obj;
  for (const s of segs) {
    if (cur == null || typeof cur !== 'object') return undefined;
    if (Array.isArray(cur)) { const i = findIn(cur, s); cur = i >= 0 ? cur[i] : undefined; }
    else cur = cur[s];
  }
  return cur;
}
function cleanValue(v, depth = 0) {
  if (depth > 6) throw new Error('Too deep');
  if (typeof v === 'string') return v.slice(0, 500);
  if (typeof v === 'number') { if (!isFinite(v)) throw new Error('Bad number'); return v; }
  if (typeof v === 'boolean' || v === null) return v;
  if (Array.isArray(v)) return v.slice(0, 100).map(x => cleanValue(x, depth + 1));
  if (typeof v === 'object') { const o = {}; Object.keys(v).slice(0, 40).forEach(k => { if (!/^__|prototype|constructor/.test(k)) o[k] = cleanValue(v[k], depth + 1); }); return o; }
  throw new Error('Bad value');
}

function applyOne(cfg, c) {
  if (!c || !c.op || !c.path) throw new Error('Change is missing parts');
  const segs = String(c.path).split('.').filter(Boolean);
  if (!ROOTS.includes(segs[0])) throw new Error('Not allowed to change "' + segs[0] + '"');
  if (c.op === 'set') {
    if (segs.length < 2 && typeof cfg[segs[0]] === 'object' && !(c.value && typeof c.value === 'object')) throw new Error('Path too short');
    const parent = segs.length === 1 ? cfg : walk(cfg, segs.slice(0, -1));
    if (parent == null || typeof parent !== 'object') throw new Error('Not found: ' + c.path);
    let key = segs[segs.length - 1];
    if (Array.isArray(parent)) { const i = findIn(parent, key); if (i < 0) throw new Error('Item not found: ' + key); key = i; }
    const old = parent[key];
    let v = cleanValue(c.value);
    if (typeof old === 'number') { v = +v; if (!isFinite(v)) throw new Error('Needs a number: ' + c.path); }
    else if (old != null && typeof old !== typeof v) throw new Error('Wrong kind of value for ' + c.path);
    if (segs[0] === 'budgets' && typeof v !== 'number') { v = +v; if (!isFinite(v)) throw new Error('Budget needs a number'); }
    parent[key] = v;
    return;
  }
  if (c.op === 'add') {
    const arr = walk(cfg, segs);
    if (!Array.isArray(arr)) throw new Error('Not a list: ' + c.path);
    let v = cleanValue(c.value);
    if (v == null) throw new Error('Nothing to add');
    if (typeof v === 'object' && !Array.isArray(v) && segs[0] !== 'rules' && !v.id) v.id = L.uid();
    if (segs[0] === 'widgets' && !WIDGETS.includes(v.type)) throw new Error('Unknown widget: ' + v.type);
    if (segs[0] === 'rules' && !(v.match && (v.category || v.merchant))) throw new Error('Rule needs match and group');
    const i = c.index == null || c.index < 0 || c.index > arr.length ? arr.length : +c.index;
    arr.splice(i, 0, v);
    return;
  }
  if (c.op === 'remove') {
    const arr = walk(cfg, segs);
    if (!Array.isArray(arr)) throw new Error('Not a list: ' + c.path);
    const i = findIn(arr, String(c.id));
    if (i < 0) throw new Error('Item not found: ' + c.id);
    arr.splice(i, 1);
    return;
  }
  throw new Error('Unknown change type: ' + c.op);
}

// Returns { cfg } or throws with a plain reason. Nothing is applied unless all changes pass.
export function applyChanges(cfg, changes) {
  const next = clone(cfg);
  (changes || []).forEach(c => applyOne(next, c));
  return next;
}
export function checkChanges(cfg, changes) {
  try { applyChanges(cfg, changes); return null; } catch (e) { return e.message; }
}

const NAMES = { budgets: 'Budget', income: 'Income', savings: 'Savings', goals: 'Goals', fixed: 'Fixed costs', emis: 'EMIs',
  subscriptions: 'Subscriptions', cards: 'Cards', rules: 'Shop rules', alerts: 'Alerts', widgets: 'Home widgets',
  logic: 'Logic', emiDefaults: 'EMI defaults', spendCategories: 'Spend groups', accounts: 'Bank accounts' };
export function describe(c, cfg) {
  const segs = String(c.path || '').split('.');
  const where = [NAMES[segs[0]] || segs[0]].concat(segs.slice(1)).join(' › ');
  const val = v => typeof v === 'number' ? (segs[0] === 'budgets' || /cap|amount|limit|salary|monthly|threshold|bigSpend|target/i.test(c.path) ? inr(v) : String(v))
    : typeof v === 'object' ? (v && (v.label || v.name || v.text || v.match || v.type) ? (v.label || v.name || v.text || (v.match ? v.match + ' → ' + (v.category || v.merchant) : v.type)) : JSON.stringify(v)) : String(v);
  let old = '';
  if (c.op === 'set') { try { const o = walk(cfg, segs); if (o !== undefined && typeof o !== 'object') old = val(o) + ' → '; } catch { } }
  if (c.op === 'set') return `${where}: ${old}${val(c.value)}`;
  if (c.op === 'add') return `Add to ${where}: ${val(c.value)}`;
  if (c.op === 'remove') return `Remove from ${where}: ${c.id}`;
  return JSON.stringify(c);
}
