// Settings sheet: connect, AI memory, change history, lock, import and backup.
import { L, esc, dmy, $, toast, openSheet, confirmSheet, promptSheet, toggleHtml, numVal, imageToBase64 } from './ui.js';
import { store, api, setBackend, sync, connected, addNote, deleteNote, undoConfig, setMeta, exportData, importData, resetAll, addTxns, editConfig } from './store.js';
import { enableLock, lockSupported } from './lock.js';

export function openSettings() {
  const b = store.backend;
  const html = `<div class="row"><h2>Settings</h2><button class="btn sm" data-close>Done</button></div>

    <div class="card stack"><h3>Google Sheet</h3>
      <div class="muted small">${connected() ? `Connected · AI ${b.ai ? 'on' : 'off'}${store.meta.lastSync ? ' · synced ' + new Date(store.meta.lastSync).toLocaleString('en-IN') : ''}` : 'Not connected. Data stays on this phone.'}</div>
      <label class="field"><span>Web app URL</span><input class="in" id="s-url" placeholder="https://script.google.com/macros/s/…/exec" value="${esc(b.url)}"></label>
      <label class="field"><span>App key</span><input class="in" id="s-key" type="password" value="${esc(b.key)}" autocomplete="off"></label>
      <div class="row"><button class="btn sm" id="s-test">Test</button><button class="btn sm primary" id="s-save">Save and sync</button></div>
      ${connected() ? '<button class="btn sm" id="s-scan">Check Gmail now</button>' : ''}
      <details><summary>iPhone Shortcut details</summary><div class="stack small" style="margin-top:8px">
        <div>Shortcuts send to the same URL with this JSON body:</div>
        <code style="word-break:break-all">{"key":"…","action":"sms","text":"(message)"}</code>
        <div>Screenshot: <code>{"key":"…","action":"image","data":"(base64)"}</code>. Evening note: <code>{"key":"…","action":"digest"}</code>. Each reply has a "say" line to show.</div>
        <button class="btn sm" id="s-copy">Copy URL and key</button></div></details>
    </div>

    <div class="card stack"><div class="row"><h3>AI memory</h3><button class="link" id="s-addnote">+ Add</button></div>
      <div class="muted small">The AI reads these before every answer.</div>
      <div id="s-notes">${notesHtml()}</div></div>

    <div class="card stack"><div class="row"><h3>Change history</h3>${store.versions.length ? '<button class="btn sm" id="s-undo">Undo last</button>' : ''}</div>
      ${store.versions.slice(0, 8).map(v => `<div class="row small"><span class="ell grow">${esc(v.reason)}</span><span class="muted">${dmy(v.ts)} ${new Date(v.ts).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}</span></div>`).join('') || '<div class="muted small">No changes yet.</div>'}</div>

    <div class="card stack"><h3>Safety</h3>
      ${lockSupported() ? toggleHtml('s-lock', 'Face ID lock', !!store.meta.lockId, 'Ask for Face ID when the app opens') : '<div class="muted small">Face ID lock needs Safari on iPhone.</div>'}
      <div class="row"><span>Warn when one spend is over</span><div class="money" style="width:130px"><input class="in" id="s-big" inputmode="decimal" value="${store.cfg.alerts.bigSpend || ''}"></div></div>
    </div>

    <div class="card stack"><h3>Import</h3>
      <div class="muted small">Bank statement as CSV works offline. PDF or photo needs AI.</div>
      <div class="row"><button class="btn sm" id="s-csv">Statement CSV</button><button class="btn sm" id="s-pdf">PDF or photo</button></div>
      <input type="file" id="s-csvf" accept=".csv,text/csv" hidden><input type="file" id="s-pdff" accept="application/pdf,image/*" hidden></div>

    <div class="card stack"><h3>Backup</h3>
      <div class="row"><button class="btn sm" id="s-exp">Save backup file</button><button class="btn sm" id="s-imp">Restore backup</button></div>
      <input type="file" id="s-impf" accept=".json,application/json" hidden></div>

    <button class="btn" id="s-setup">Run setup again</button>
    <button class="btn danger" id="s-reset">Delete data on this phone</button>`;

  openSheet(html, {
    full: true,
    onMount(s, close) {
      const val = id => $(id, s).value.trim();
      $('#s-test', s).onclick = async () => {
        try { const r = await api('ping', {}, val('#s-url'), val('#s-key')); toast('Works. AI ' + (r.ai ? 'on' : 'off')); }
        catch (e) { toast('Failed: ' + e.message, 4000); }
      };
      $('#s-save', s).onclick = async () => {
        setBackend(val('#s-url'), val('#s-key'));
        const r = await sync(); toast(r.ok ? 'Connected and synced' : 'Saved. Sync failed: ' + (r.error || 'offline'), 4000);
        close(); openSettings();
      };
      const scan = $('#s-scan', s);
      if (scan) scan.onclick = async () => { try { const r = await api('scanNow'); toast(r.found + ' new from Gmail'); sync(); } catch (e) { toast('Failed: ' + e.message); } };
      $('#s-copy', s).onclick = async () => {
        try { await navigator.clipboard.writeText('URL: ' + b.url + '\nKey: ' + b.key); toast('Copied'); } catch { toast('Copy failed'); }
      };
      $('#s-addnote', s).onclick = async () => {
        const t = await promptSheet({ title: 'Add to AI memory', label: 'What should the AI remember?', type: 'text', money: false });
        if (t && t.trim()) { addNote(t.trim()); $('#s-notes', s).innerHTML = notesHtml(); }
      };
      $('#s-notes', s).onclick = e => { const x = e.target.closest('[data-nrm]'); if (x) { deleteNote(x.dataset.nrm); $('#s-notes', s).innerHTML = notesHtml(); } };
      const undo = $('#s-undo', s);
      if (undo) undo.onclick = () => { const v = undoConfig(); toast(v ? 'Undid: ' + v.reason : 'Nothing to undo'); close(); openSettings(); };
      const lock = $('#s-lock', s);
      if (lock) lock.onchange = async () => {
        if (lock.checked) { try { const id = await enableLock(); setMeta({ lockId: id }); toast('Face ID lock on'); } catch (e) { lock.checked = false; toast('Could not turn on: ' + e.message); } }
        else { setMeta({ lockId: null }); toast('Lock off'); }
      };
      $('#s-big', s).onchange = e => editConfig(c => { c.alerts.bigSpend = numVal(e.target); }, 'big spend alert');
      $('#s-csv', s).onclick = () => $('#s-csvf', s).click();
      $('#s-csvf', s).onchange = async e => { const f = e.target.files[0]; if (!f) return; const n = importCsv(await f.text()); toast(n.added + ' added, ' + n.skipped + ' already there', 4000); };
      $('#s-pdf', s).onclick = () => { if (!connected() || !store.backend.ai) return toast('Needs the Google Sheet and AI'); $('#s-pdff', s).click(); };
      $('#s-pdff', s).onchange = async e => {
        const f = e.target.files[0]; if (!f) return;
        toast('Reading…', 8000);
        try {
          const { data, mime } = await imageToBase64(f);
          const r = await api(f.type.includes('pdf') ? 'file' : 'image', { data, mime });
          toast(r.say || 'Done', 4000); sync();
        } catch (err) { toast('Failed: ' + err.message, 4000); }
      };
      $('#s-exp', s).onclick = () => {
        const blob = new Blob([exportData()], { type: 'application/json' });
        const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = 'paisa-backup-' + L.ymd(new Date()) + '.json'; a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      };
      $('#s-imp', s).onclick = () => $('#s-impf', s).click();
      $('#s-impf', s).onchange = async e => {
        const f = e.target.files[0]; if (!f) return;
        if (!(await confirmSheet('Restore backup?', 'This replaces the data on this phone.', 'Restore', true))) return;
        try { importData(await f.text()); toast('Restored'); close(); } catch (err) { toast(err.message); }
      };
      $('#s-setup', s).onclick = () => { close(); window.dispatchEvent(new CustomEvent('paisa:setup')); };
      $('#s-reset', s).onclick = async () => {
        if (!(await confirmSheet('Delete all data on this phone?', 'Your Google Sheet stays as it is. Save a backup first if you are not connected.', 'Delete', true))) return;
        resetAll(); location.reload();
      };
    }
  });
}

function notesHtml() {
  return store.notes.length ? store.notes.map(n => `<div class="row" style="padding:4px 0"><span class="grow small">${esc(n.text)}</span><button class="x" data-nrm="${esc(n.id)}">×</button></div>`).join('')
    : '<div class="muted small">Nothing yet. Tell the AI things like “Rent goes up in March”.</div>';
}

// ---------- CSV statements ----------
function splitCsv(line) {
  const out = []; let cur = '', q = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') { if (q && line[i + 1] === '"') { cur += '"'; i++; } else q = !q; }
    else if (ch === ',' && !q) { out.push(cur); cur = ''; }
    else cur += ch;
  }
  out.push(cur); return out.map(x => x.trim());
}
function toDate(s) {
  s = String(s).trim();
  let m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/); if (m) return new Date(+m[1], +m[2] - 1, +m[3], 12);
  m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})/); if (m) { let y = +m[3]; if (y < 100) y += 2000; return new Date(y, +m[2] - 1, +m[1], 12); }
  m = s.match(/^(\d{1,2})[\s\-]([A-Za-z]{3})[a-z]*[\s\-,]+(\d{2,4})/);
  if (m) { let y = +m[3]; if (y < 100) y += 2000; const mi = 'janfebmaraprmayjunjulaugsepoctnovdec'.indexOf(m[2].toLowerCase()) / 3; if (mi >= 0) return new Date(y, mi, +m[1], 12); }
  const d = new Date(s); return isNaN(d) ? null : d;
}
function merchantFromNarration(n) {
  const r = L.matchRule(store.cfg, n);
  if (r) return r.merchant;
  const parts = String(n).split(/[\/\-]/).map(x => x.trim()).filter(x => /[a-z]{3,}/i.test(x) && !/^(upi|pos|neft|imps|rtgs|ecom|ach|nach|mb|ib|p2m|p2a|dr|cr)$/i.test(x));
  return L.cleanMerchant(parts[0] || n);
}
export function importCsv(text) {
  const lines = text.split(/\r?\n/).filter(l => l.trim());
  let hi = lines.findIndex(l => /date/i.test(l) && /(narration|description|particulars|details|remarks)/i.test(l));
  if (hi < 0) hi = 0;
  const head = splitCsv(lines[hi]).map(h => h.toLowerCase());
  const col = re => head.findIndex(h => re.test(h));
  const cDate = col(/date/), cDesc = col(/narration|description|particulars|details|remarks/),
    cDr = col(/withdrawal|debit|dr\b/), cCr = col(/deposit|credit|cr\b/), cAmt = col(/^amount|amount \(|txn amount/);
  let added = 0, skipped = 0;
  const fresh = [];
  for (const line of lines.slice(hi + 1)) {
    const c = splitCsv(line);
    const d = toDate(c[cDate]); if (!d) continue;
    const num = v => +String(v || '').replace(/[^0-9.\-]/g, '') || 0;
    let dir, amount;
    if (cDr >= 0 || cCr >= 0) { const dr = num(c[cDr]), cr = num(c[cCr]); if (dr > 0) { dir = 'out'; amount = dr; } else if (cr > 0) { dir = 'in'; amount = cr; } else continue; }
    else if (cAmt >= 0) { const a = num(c[cAmt]); if (!a) continue; dir = a < 0 || /dr/i.test(line) ? 'out' : 'in'; amount = Math.abs(a); }
    else continue;
    const narr = c[cDesc] || '';
    const dup = store.txns.concat(fresh).some(t => t.dir === dir && Math.abs(t.amount - amount) < 0.5 && Math.abs(new Date(t.ts) - d) < 2 * L.DAY &&
      (t.source !== 'import' || t.raw === narr.slice(0, 200)));
    if (dup) { skipped++; continue; }
    const p = L.parseMessage('Rs ' + amount + ' ' + (dir === 'out' ? 'debited' : 'credited') + ' ' + narr);
    fresh.push({ ts: d.toISOString(), dir, amount, merchant: merchantFromNarration(narr), vpa: p.vpa || '', category: p.category || null,
      mode: /upi/i.test(narr) ? 'upi' : null, source: 'import', raw: narr.slice(0, 200) });
    added++;
  }
  addTxns(fresh);
  return { added, skipped };
}
