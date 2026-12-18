/* Thrive v20
   Gradual module layer: per-item cloud sync, schema migrations, journal controls,
   five bottom tabs, fitness tabs, reminders, calendar export, undo, accessibility,
   onboarding, empty states, report-a-problem, streaming AI and instant saved news.
   Loaded after the existing app scripts, so every change is additive and reversible. */
(function () {
  'use strict';

  const VERSION = '21.0.0';
  const $ = s => document.querySelector(s);
  const $$ = s => [...document.querySelectorAll(s)];
  const E = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const say = t => { try { if (typeof msg === 'function') msg(t); else console.log(t); } catch (_) { console.log(t); } };
  const nowISO = () => new Date().toISOString();
  const dayKey = d => { const x = d || new Date(); return x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0') + '-' + String(x.getDate()).padStart(2, '0'); };
  const ready = () => { try { return typeof db !== 'undefined' && db && typeof email !== 'undefined' && !!email; } catch (_) { return false; } };
  const cloud = () => { try { return typeof cloudMode !== 'undefined' && !!cloudMode && typeof supabaseClient !== 'undefined' && !!supabaseClient; } catch (_) { return false; } };
  const clone = v => { try { return JSON.parse(JSON.stringify(v)); } catch (_) { return v; } };
  const store = (k, v) => { try { localStorage.setItem(k, typeof v === 'string' ? v : JSON.stringify(v)); } catch (_) {} };
  const load = (k, d) => { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (_) { return d; } };
  const escAttr = E;

  /* =====================================================================
     1. Error log and Report a problem
     ===================================================================== */
  const ERR_KEY = 'thrive_v20_errors';
  function errorLog() { return load(ERR_KEY, []); }
  function rememberError(kind, message, extra) {
    try {
      const rows = errorLog();
      rows.unshift({ at: nowISO(), kind, message: String(message || '').slice(0, 700), page: (typeof page !== 'undefined' ? page : ''), extra: extra ? String(extra).slice(0, 500) : '' });
      store(ERR_KEY, rows.slice(0, 40));
    } catch (_) {}
  }
  window.addEventListener('error', ev => rememberError('error', ev && ev.message, ev && ev.filename ? ev.filename + ':' + ev.lineno : ''));
  window.addEventListener('unhandledrejection', ev => rememberError('promise', ev && ev.reason && (ev.reason.message || ev.reason)));
  const nativeConsoleError = console.error.bind(console);
  console.error = function () {
    try { rememberError('console', [...arguments].map(x => x && x.message ? x.message : String(x)).join(' ')); } catch (_) {}
    return nativeConsoleError.apply(console, arguments);
  };

  function buildReport() {
    let cloudState = 'local demo mode';
    try { cloudState = cloud() ? 'cloud mode' : 'local mode'; } catch (_) {}
    const rows = errorLog();
    const lines = [
      'Thrive problem report',
      'Version: ' + VERSION,
      'When: ' + new Date().toString(),
      'Page: ' + (typeof page !== 'undefined' ? page : 'unknown'),
      'Online: ' + (navigator.onLine ? 'yes' : 'no'),
      'Mode: ' + cloudState,
      'Address: ' + location.href,
      'Device: ' + navigator.userAgent,
      'Schema: ' + (ready() ? (db.schemaVersion || 'not set') : 'not signed in'),
      '',
      'Recent errors (' + rows.length + '):',
      ...(rows.length ? rows.map((r, i) => (i + 1) + '. [' + r.at + '] ' + r.kind + ' on ' + (r.page || '?') + ': ' + r.message + (r.extra ? ' — ' + r.extra : '')) : ['None recorded.'])
    ];
    return lines.join('\n');
  }
  function showReportDialog(text) {
    const old = $('#tv20Report'); if (old) old.remove();
    const box = document.createElement('div');
    box.id = 'tv20Report';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    box.setAttribute('aria-labelledby', 'tv20ReportTitle');
    box.innerHTML = '<div class="card"><h2 id="tv20ReportTitle">Report a problem</h2><p class="muted small">This report contains app version, page, connection state and recent error messages. It does not contain your journal text, tasks or money records.</p><textarea readonly aria-label="Problem report"></textarea><div class="row"><button type="button" class="line" data-copy>Copy report</button><button type="button" data-download>Download report</button><button type="button" class="alt" data-close>Close</button></div></div>';
    document.body.appendChild(box);
    const area = box.querySelector('textarea');
    area.value = text;
    const close = () => box.remove();
    box.querySelector('[data-close]').onclick = close;
    box.addEventListener('click', e => { if (e.target === box) close(); });
    box.addEventListener('keydown', e => { if (e.key === 'Escape') close(); });
    box.querySelector('[data-copy]').onclick = async () => {
      try { await navigator.clipboard.writeText(text); say('Report copied. Paste it into your message to the developer.'); }
      catch (_) { area.select(); try { document.execCommand('copy'); say('Report copied.'); } catch (e) { say('Select the text above and copy it.'); } }
    };
    box.querySelector('[data-download]').onclick = () => downloadFile('thrive-problem-report.txt', text, 'text/plain');
    setTimeout(() => area.focus(), 50);
  }
  window.thriveReportProblem = async function () {
    const text = buildReport();
    try {
      await navigator.clipboard.writeText(text);
      say('Report copied to the clipboard. Paste it into your message to the developer.');
    } catch (_) {
      showReportDialog(text);
    }
  };
  window.thriveOpenErrorLog = function () { showReportDialog(buildReport()); };

  /* =====================================================================
     2. Download helper, calendar export
     ===================================================================== */
  async function downloadFile(name, text, mime) {
    try {
      if (window.ThriveNativeSave) { await window.ThriveNativeSave(name, mime || 'text/plain', text); return true; }
    } catch (e) { console.warn('Native save', e); }
    try {
      const blob = new Blob([text], { type: (mime || 'text/plain') + ';charset=utf-8' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url; a.download = name; a.rel = 'noopener';
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 8000);
      return true;
    } catch (e) { say('Could not create the download.'); return false; }
  }
  function icsText(s) { return String(s == null ? '' : s).replace(/\r\n?/g, '\n').replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/,/g, '\\,').replace(/;/g, '\\;'); }
  // RFC 5545: a line longer than 75 bytes continues on the next line, which starts with a space.
  const icsEnc = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;
  function icsFold(line) {
    if (!icsEnc || icsEnc.encode(line).length <= 75) return line;
    const out = [];
    let cur = '', bytes = 0;
    for (const ch of line) {
      const b = icsEnc.encode(ch).length;
      if (bytes + b > (out.length ? 74 : 75)) { out.push(cur); cur = ''; bytes = 0; }
      cur += ch; bytes += b;
    }
    out.push(cur);
    return out.join('\r\n ');
  }
  function icsDate(date, addDays) {
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(date || ''));
    if (!m) return '';
    const d = new Date(+m[1], +m[2] - 1, +m[3]);
    if (addDays) d.setDate(d.getDate() + addDays);
    return d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0');
  }
  window.thriveExportICS = async function () {
    if (!ready()) { say('Sign in first.'); return; }
    const from = typeof today === 'function' ? today() : new Date().toISOString().slice(0, 10);
    // Only open tasks dated today or later. Finished and past tasks stay in Thrive.
    const tasks = (db.tasks || [])
      .filter(t => t && !t.done && /^\d{4}-\d{2}-\d{2}$/.test(String(t.date || '')) && t.date >= from)
      .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    if (!tasks.length) { say('No open tasks from today onwards to add to your calendar.'); return; }
    const stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
    const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Thrive//Personal planner//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:Thrive tasks'];
    tasks.forEach(t => {
      const start = icsDate(t.date), end = icsDate(t.date, 1);
      if (!start) return;
      lines.push('BEGIN:VEVENT');
      lines.push('UID:' + String(t.id || (t.date + '-' + (t.title || ''))).replace(/[^A-Za-z0-9._-]/g, '') + '@thrive');
      lines.push('DTSTAMP:' + stamp);
      lines.push('DTSTART;VALUE=DATE:' + start);
      lines.push('DTEND;VALUE=DATE:' + end);
      lines.push('SUMMARY:' + icsText(t.title || 'Thrive task'));
      const desc = [t.category || 'Personal', t.mins ? t.mins + ' minutes' : '', t.star ? 'Important' : ''].filter(Boolean).join(' · ');
      lines.push('DESCRIPTION:' + icsText(desc));
      lines.push('STATUS:CONFIRMED');
      lines.push('TRANSP:TRANSPARENT');
      lines.push('END:VEVENT');
    });
    lines.push('END:VCALENDAR');
    const ok = await downloadFile('thrive-tasks.ics', lines.map(icsFold).join('\r\n') + '\r\n', 'text/calendar');
    if (ok) say(tasks.length + ' open task' + (tasks.length === 1 ? '' : 's') + ' ready. Open the file to add them to your phone calendar.');
  };

  /* =====================================================================
     3. Schema migration and local helpers
     ===================================================================== */
  const SCHEMA = 20;
  function defaultReminders() {
    return {
      water: { on: false, time: '10:00', label: 'Drink water' },
      workout: { on: false, time: '17:30', label: 'Move your body' },
      evening: { on: false, time: '20:30', label: 'Evening review' }
    };
  }
  function migrate() {
    if (!ready()) return false;
    const before = Number(db.schemaVersion) || 0;
    db.schemaVersion = SCHEMA;
    ['tasks', 'notes', 'finance', 'meals', 'workouts', 'lessons'].forEach(k => { if (!Array.isArray(db[k])) db[k] = []; });
    if (!db.health || typeof db.health !== 'object' || Array.isArray(db.health)) db.health = {};
    if (!db.fit || typeof db.fit !== 'object') db.fit = {};
    if (!db.fit.goals || typeof db.fit.goals !== 'object') db.fit.goals = { steps: 8000, active: 30, water: 8, sleep: 8, kcal: 400 };
    if (!db.profile || typeof db.profile !== 'object') db.profile = { name: 'Friend', email: email, currency: 'KES', start: dayKey() };
    if (!db.set || typeof db.set !== 'object') db.set = {};
    if (db.set.reduceMotion == null) db.set.reduceMotion = false;
    if (!db.set.textScale) db.set.textScale = 1;
    if (db.set.cloudAttachments == null) db.set.cloudAttachments = true;
    if (!db.reminders || typeof db.reminders !== 'object') db.reminders = defaultReminders();
    const defs = defaultReminders();
    Object.keys(defs).forEach(k => { db.reminders[k] = Object.assign({}, defs[k], db.reminders[k] || {}); });
    const fallback = (x) => x.updatedAt || x.upd || x.createdAt || x.date || (before ? '2000-01-01T00:00:00.000Z' : nowISO());
    ['tasks', 'notes', 'finance', 'meals', 'workouts'].forEach(k => {
      db[k].forEach(x => { if (x && typeof x === 'object' && !x.updatedAt) x.updatedAt = fallback(x); });
    });
    Object.keys(db.health).forEach(d => {
      const h = db.health[d];
      if (h && typeof h === 'object' && !h.updatedAt) h.updatedAt = h.upd || (before ? '2000-01-01T00:00:00.000Z' : nowISO());
    });
    if (before < SCHEMA) {
      rememberError('migration', 'Updated data schema from ' + before + ' to ' + SCHEMA);
      setTimeout(() => { try { if (typeof persist === 'function') persist(); } catch (_) {} }, 200);
    }
    return true;
  }

  /* =====================================================================
     4. Per-item cloud sync (one row per task, note, entry, meal, workout, health day)
     ===================================================================== */
  const KINDS = ['tasks', 'notes', 'finance', 'meals', 'workouts', 'habits', 'recur', 'finRec'];
  const snapKey = () => 'thrive_v20_items_base_' + (email || 'unknown');
  const pendingKey = () => 'thrive_v20_items_pending_' + (email || 'unknown');
  let itemChannel = null, itemSyncBroken = false, pullBusy = false, flushBusy = false, queueBusy = false;
  let flushTimer = null, pullTimer = null, suppressQueue = false;

  function itemStamp(x) { return x && (x.updatedAt || x.upd || x.createdAt || x.date || ''); }
  function flattenItems() {
    const out = {};
    KINDS.forEach(kind => {
      (db[kind] || []).forEach(x => {
        if (!x || x.id == null) return;
        out[kind + ':' + String(x.id)] = { kind, id: String(x.id), payload: x, updatedAt: itemStamp(x) };
      });
    });
    Object.keys(db.health || {}).forEach(d => {
      const h = db.health[d];
      if (h && typeof h === 'object') out['health:' + d] = { kind: 'health', id: d, payload: h, updatedAt: itemStamp(h) };
    });
    return out;
  }
  function readSnap() { return load(snapKey(), null); }
  function saveSnap(snap) { try { store(snapKey(), snap || flattenItems()); } catch (_) {} }
  function readPending() { return load(pendingKey(), {}) || {}; }
  function savePending(p) { try { store(pendingKey(), p || {}); } catch (_) {} }

  function queueItems() {
    if (queueBusy || suppressQueue || !ready() || !cloud() || itemSyncBroken) return;
    queueBusy = true;
    try {
      const snap = readSnap();
      const cur = flattenItems();
      const pending = readPending();
      const stamp = nowISO();
      let changed = false;
      Object.keys(cur).forEach(k => {
        const c = cur[k], old = snap && snap[k];
        if (!old || JSON.stringify(c.payload) !== JSON.stringify(old.payload)) {
          c.payload.updatedAt = stamp;
          c.updatedAt = stamp;
          pending[k] = { kind: c.kind, item_id: c.id, payload: c.payload, updated_at: stamp, deleted: false };
          changed = true;
        }
      });
      if (snap) Object.keys(snap).forEach(k => {
        if (cur[k]) return;
        pending[k] = { kind: snap[k].kind, item_id: snap[k].id, payload: null, updated_at: stamp, deleted: true };
        changed = true;
      });
      if (changed) {
        saveSnap(cur);
        savePending(pending);
        clearTimeout(flushTimer);
        flushTimer = setTimeout(() => flushItems(), 700);
      }
    } catch (e) { rememberError('sync-queue', e && e.message); }
    finally { queueBusy = false; }
  }

  async function flushItems() {
    if (flushBusy || itemSyncBroken || !ready() || !cloud()) return;
    const pending = readPending();
    const keys = Object.keys(pending);
    if (!keys.length) return;
    flushBusy = true;
    try {
      const { data: s } = await supabaseClient.auth.getSession();
      const user = s && s.session && s.session.user;
      if (!user) return;
      const rows = keys.map(k => ({
        user_id: user.id,
        kind: pending[k].kind,
        item_id: String(pending[k].item_id),
        payload: pending[k].deleted ? null : pending[k].payload,
        updated_at: pending[k].updated_at || nowISO(),
        deleted: !!pending[k].deleted
      }));
      const { error } = await supabaseClient.from('thrive_items').upsert(rows, { onConflict: 'user_id,kind,item_id' });
      if (error) throw error;
      const left = readPending();
      keys.forEach(k => delete left[k]);
      savePending(left);
      setSyncSafe('Synced');
    } catch (e) {
      const msg = String(e && (e.message || e.details || e.hint) || e);
      if (/relation .* does not exist|42P01|schema cache|could not find the table/i.test(msg)) {
        itemSyncBroken = true;
        rememberError('sync', 'Per-item table is not set up yet. Run supabase_setup.sql. ' + msg);
      } else {
        rememberError('sync-flush', msg);
        setSyncSafe('Offline · local copy saved');
      }
    } finally { flushBusy = false; }
  }

  async function pullItems(opts) {
    opts = opts || {};
    if (pullBusy || !ready() || !cloud()) return false;
    if (itemSyncBroken) return false;
    pullBusy = true;
    let changed = false;
    try {
      const { data: s } = await supabaseClient.auth.getSession();
      const user = s && s.session && s.session.user;
      if (!user) return false;
      const { data, error } = await supabaseClient.from('thrive_items').select('kind,item_id,payload,updated_at,deleted').eq('user_id', user.id).limit(8000);
      if (error) throw error;
      suppressQueue = true;
      (data || []).forEach(row => {
        if (!row || !row.kind) return;
        const id = String(row.item_id);
        const remoteAt = String(row.updated_at || '');
        if (row.kind === 'health') {
          const local = db.health[id];
          if (row.deleted) {
            if (local && itemStamp(local) <= remoteAt) { delete db.health[id]; changed = true; }
          } else if (!local || itemStamp(local) < remoteAt) {
            db.health[id] = row.payload || {}; changed = true;
          }
          return;
        }
        if (!KINDS.includes(row.kind)) return;
        const arr = db[row.kind];
        const at = arr.findIndex(x => x && String(x.id) === id);
        const local = at >= 0 ? arr[at] : null;
        if (row.deleted) {
          if (local && itemStamp(local) <= remoteAt) { arr.splice(at, 1); changed = true; }
        } else if (!local || itemStamp(local) < remoteAt) {
          if (at >= 0) arr[at] = row.payload; else arr.push(row.payload);
          changed = true;
        }
      });
      if (changed) {
        try { localStorage.setItem('thrive_cache_' + email, JSON.stringify(db)); } catch (_) {}
        if (opts.seed !== false) saveSnap(flattenItems());
        if (opts.render !== false && !typing()) {
          try { if (typeof render === 'function') render(typeof page !== 'undefined' ? page : 'dashboard'); } catch (e) { console.warn('Sync render', e); }
        }
        setSyncSafe('Synced');
      } else if (opts.seed) {
        saveSnap(flattenItems());
      }
      return changed;
    } catch (e) {
      const msg = String(e && (e.message || e.details || e.hint) || e);
      if (/relation .* does not exist|42P01|schema cache|could not find the table/i.test(msg)) {
        itemSyncBroken = true;
        rememberError('sync', 'Per-item table is not set up yet. Run supabase_setup.sql. ' + msg);
      } else rememberError('sync-pull', msg);
      return false;
    } finally {
      suppressQueue = false;
      pullBusy = false;
    }
  }

  function typing() {
    try { return typeof thriveTyping === 'function' && thriveTyping(); } catch (_) { return false; }
  }
  function setSyncSafe(t) { try { if (typeof setSync === 'function') setSync(t); } catch (_) {} }

  function schedulePull() {
    clearTimeout(pullTimer);
    pullTimer = setTimeout(() => pullItems({ seed: true }), 900);
  }
  function attachItemChannel() {
    if (!cloud() || itemChannel) return;
    try {
      supabaseClient.auth.getSession().then(({ data }) => {
        const uid = data && data.session && data.session.user && data.session.user.id;
        if (!uid || itemChannel) return;
        itemChannel = supabaseClient.channel('thrive-items-' + uid)
          .on('postgres_changes', { event: '*', schema: 'public', table: 'thrive_items', filter: 'user_id=eq.' + uid }, () => schedulePull())
          .subscribe();
      }).catch(() => {});
    } catch (e) { rememberError('sync-channel', e && e.message); }
  }
  function detachItemChannel() {
    try { if (itemChannel) supabaseClient.removeChannel(itemChannel); } catch (_) {}
    itemChannel = null;
  }

  /* Wrap the existing save paths. */
  const prevPersist = window.persist;
  if (typeof prevPersist === 'function') {
    window.persist = function () {
      try { queueItems(); } catch (e) { rememberError('persist', e && e.message); }
      try { if (ready() && cloud()) schedulePull(); } catch (_) {}
      return prevPersist.apply(this, arguments);
    };
  }
  const prevFlushCloud = window.flushCloud;
  if (typeof prevFlushCloud === 'function') {
    window.flushCloud = async function () {
      try {
        if (ready() && cloud()) {
          await pullItems({ seed: true, render: false });
          await flushItems();
        }
      } catch (e) { rememberError('flush', e && e.message); }
      return prevFlushCloud.apply(this, arguments);
    };
  }
  const prevLoadCloud = window.loadCloudData;
  let loadedFromCloud = false;
  if (typeof prevLoadCloud === 'function') {
    window.loadCloudData = async function () {
      const out = await prevLoadCloud.apply(this, arguments);
      loadedFromCloud = true;
      return out;
    };
  }

  function afterSignIn() {
    if (!ready()) return;
    const hadSnap = !!readSnap();
    migrate();
    setTimeout(async () => {
      if (!ready()) return;
      await pullItems({ seed: hadSnap, render: false });
      queueItems();
      attachItemChannel();
      applyPreferences();
      applyTabs();
      maybeGuide();
    }, 350);
  }
  const prevStart = window.start;
  if (typeof prevStart === 'function') {
    window.start = function () {
      const out = prevStart.apply(this, arguments);
      setTimeout(afterSignIn, 30);
      return out;
    };
  }

  addEventListener('focus', () => { if (ready() && cloud()) { pullItems({ seed: true }); try { window.checkRemote && window.checkRemote(); } catch (_) {} } });
  document.addEventListener('visibilitychange', () => { if (!document.hidden && ready() && cloud()) { pullItems({ seed: true }); try { window.checkRemote && window.checkRemote(); } catch (_) {} } });
  addEventListener('online', () => { if (ready() && cloud()) { flushItems(); pullItems({ seed: true }); attachItemChannel(); } });
  addEventListener('pagehide', () => { try { if (ready() && cloud()) flushItems(); } catch (_) {} });
  setInterval(() => { if (ready() && cloud() && !document.hidden) { attachItemChannel(); pullItems({ seed: true, render: false }); } }, 30000);

  /* =====================================================================
     5. Journal attachments to Supabase Storage
     ===================================================================== */
  const MIME_EXT = { 'image/png': 'png', 'image/jpeg': 'jpg', 'image/gif': 'gif', 'image/webp': 'webp', 'application/pdf': 'pdf', 'text/plain': 'txt', 'text/csv': 'csv', 'application/zip': 'zip', 'audio/mpeg': 'mp3', 'audio/mp4': 'm4a', 'audio/wav': 'wav', 'audio/ogg': 'ogg', 'application/msword': 'doc', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document': 'docx', 'application/vnd.ms-excel': 'xls', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet': 'xlsx', 'application/vnd.ms-powerpoint': 'ppt', 'application/vnd.openxmlformats-officedocument.presentationml.presentation': 'pptx' };
  function dataUrlToBlob(mime, b64) {
    const bin = atob(b64), arr = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
    return new Blob([arr], { type: mime });
  }
  async function uploadNoteAttachments(note) {
    if (!note || !note.html || !ready() || !cloud()) return;
    if (db.set && db.set.cloudAttachments === false) return;
    const matches = [];
    const re = /data:([a-z0-9.+-]+\/[a-z0-9.+-]+);base64,([A-Za-z0-9+/=\s]+)/gi;
    let m;
    while ((m = re.exec(note.html))) {
      const b64 = m[2].replace(/\s/g, '');
      if (b64.length > 11 * 1024 * 1024) continue;
      matches.push({ full: m[0], mime: m[1].toLowerCase(), b64 });
      if (matches.length >= 8) break;
    }
    if (!matches.length) return;
    let changed = false;
    try {
      const { data: s } = await supabaseClient.auth.getSession();
      const user = s && s.session && s.session.user;
      if (!user) return;
      for (let i = 0; i < matches.length; i++) {
        const item = matches[i];
        const ext = MIME_EXT[item.mime] || 'bin';
        const path = user.id + '/' + String(note.id) + '/' + Date.now() + '-' + i + '.' + ext;
        const blob = dataUrlToBlob(item.mime, item.b64);
        const { error } = await supabaseClient.storage.from('journal').upload(path, blob, { upsert: true, contentType: item.mime });
        if (error) throw error;
        const pub = supabaseClient.storage.from('journal').getPublicUrl(path);
        const url = pub && pub.data && pub.data.publicUrl;
        if (url) {
          note.html = note.html.split(item.full).join(url);
          try {
            const doc = $('#thriveJournalDoc');
            if (doc && String(jn) === String(note.id) && doc.innerHTML.indexOf(item.full) >= 0) {
              doc.innerHTML = doc.innerHTML.split(item.full).join(url);
            }
          } catch (_) {}
          changed = true;
        }
      }
      if (changed) {
        note.updatedAt = nowISO();
        try { persist(); } catch (_) {}
        const st = $('#thriveJournalStatus');
        if (st) st.textContent = 'Attachments uploaded · saved';
      }
    } catch (e) {
      rememberError('attachments', e && e.message);
      const st = $('#thriveJournalStatus');
      if (st) st.textContent = 'Saved on this device · attachment upload will retry';
    }
  }
  const prevJournalSave = window.thriveJournalSave;
  if (typeof prevJournalSave === 'function') {
    window.thriveJournalSave = function () {
      const out = prevJournalSave.apply(this, arguments);
      try {
        const n = (db.notes || []).find(x => x.id === jn);
        if (n) setTimeout(() => uploadNoteAttachments(n), 1200);
      } catch (_) {}
      return out;
    };
  }
  const prevJournalAttach = window.thriveJournalAttach;
  if (typeof prevJournalAttach === 'function') {
    window.thriveJournalAttach = function () {
      const out = prevJournalAttach.apply(this, arguments);
      setTimeout(() => { try { const n = (db.notes || []).find(x => x.id === jn); if (n) uploadNoteAttachments(n); } catch (_) {} }, 2500);
      return out;
    };
  }

  /* =====================================================================
     6. Plain sync status
     ===================================================================== */
  const prevSetSync = window.setSync;
  if (typeof prevSetSync === 'function') {
    window.setSync = function (text) {
      let t = String(text == null ? '' : text), state = 'syncing';
      if (/synced|up to date|live sync|cloud copy loaded/i.test(t)) { t = 'Up to date'; state = 'ok'; }
      else if (/offline|not synced|failed|could not/i.test(t)) { t = 'Saved on this device · Offline, will sync'; state = 'offline'; }
      else if (/saving|syncing|queued|sign in/i.test(t)) { t = /sign in/i.test(t) ? t : 'Saved on this device · Syncing…'; state = 'syncing'; }
      const out = prevSetSync.call(this, t);
      const el = $('#sync');
      if (el) { el.dataset.state = state; el.title = t; el.setAttribute('role', 'status'); el.setAttribute('aria-live', 'polite'); }
      return out;
    };
  }

  /* =====================================================================
     7. Five bottom tabs and plain names
     ===================================================================== */
  function applyTabs() {
    const bar = $('#v9-tabbar');
    if (bar && !/Fitness/.test(bar.textContent)) {
      bar.innerHTML = [
        ['dashboard', '⌂', 'Today'],
        ['health', '♥', 'Fitness'],
        ['journal', '✎', 'Journal'],
        ['finance', '$', 'Money'],
        ['more', '☰', 'More']
      ].map(([p, i, l]) => `<button type="button" data-p="${p}" aria-label="${l}"><span aria-hidden="true">${i}</span>${l}</button>`).join('');
    }
    const more = $('#v9-more>div');
    if (more && !more.dataset.tv20) {
      more.dataset.tv20 = '1';
      more.innerHTML = [
        ['workout', '🏋 Exercise'],
        ['progress', '↗ Progress'],
        ['clock', '◷ Clock'],
        ['settings', '⚙ Settings']
      ].map(([p, l]) => `<button type="button" data-p="${p}">${l}</button>`).join('')
        + '<button type="button" data-tv20-action="ics" data-p="dashboard">📅 Add tasks to calendar</button>'
        + '<button type="button" data-tv20-action="report" data-p="dashboard">🛠 Report a problem</button>';
    }
    $$('#v9-more button[data-p="learn"]').forEach(b => b.remove());
    $$('#v9-more button[data-p="growth"]').forEach(b => { if (!/Projects/.test(b.textContent || '')) b.textContent = '🧩 Projects & learning'; });
    $$('#nav button[data-page="growth"]').forEach(b => { if (!/Projects/.test(b.textContent)) b.textContent = '🧩 Projects & learning'; });
  }
  function plainNames() {
    try {
      const walker = document.createTreeWalker($('#main') || document.body, NodeFilter.SHOW_TEXT);
      let n, count = 0;
      while ((n = walker.nextNode()) && count < 80) {
        const t = n.nodeValue;
        if (!t || (!/Growth Lab|Knowledge Vault/.test(t))) continue;
        n.nodeValue = t.replace(/Growth Lab/g, 'Projects & learning').replace(/Knowledge Vault/g, 'Saved resources');
        count++;
      }
    } catch (_) {}
  }

  /* =====================================================================
     8. Journal: notes-list minimise and toolbar overflow
     ===================================================================== */
  function enhanceJournal() {
    const wrap = $('#main .tj-wrap');
    if (!wrap) return;
    const top = wrap.querySelector('.tj-top');
    const side = wrap.querySelector('.tj-side');
    if (top && side && !top.querySelector('.v20-notes-toggle')) {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'tj-ibtn v20-notes-toggle';
      b.setAttribute('aria-label', 'Show or hide the notes list');
      b.setAttribute('aria-expanded', 'true');
      b.title = 'Show or hide the notes list';
      b.textContent = '☰';
      b.addEventListener('click', () => {
        const hidden = wrap.classList.toggle('v20-notes-hidden');
        if (window.matchMedia('(max-width:850px)').matches) {
          wrap.classList.toggle('v20-notes-open', !hidden);
          wrap.classList.toggle('v20-notes-hidden', false);
          b.setAttribute('aria-expanded', String(!hidden));
        } else {
          b.setAttribute('aria-expanded', String(!hidden));
        }
      });
      top.insertBefore(b, top.firstElementChild ? top.firstElementChild.nextElementSibling : top.firstChild);
    }
    if (side && !side.querySelector('.v20-side-close')) {
      const c = document.createElement('button');
      c.type = 'button'; c.className = 'v20-side-close'; c.textContent = '← Back to the note';
      c.setAttribute('aria-label', 'Hide the notes list');
      c.addEventListener('click', () => {
        wrap.classList.remove('v20-notes-open');
        wrap.classList.add('v20-notes-hidden');
        const t = wrap.querySelector('.v20-notes-toggle'); if (t) t.setAttribute('aria-expanded', 'false');
      });
      side.insertBefore(c, side.firstChild);
    }
    if (top && !top.querySelector('.v20-tb-more')) {
      const b = document.createElement('button');
      b.type = 'button'; b.className = 'tj-ibtn v20-tb-more';
      b.setAttribute('aria-label', 'Show all formatting tools');
      b.setAttribute('aria-expanded', 'false');
      b.title = 'More formatting tools';
      b.textContent = '⋯';
      b.addEventListener('click', () => {
        const open = wrap.classList.toggle('v20-tb-open');
        b.setAttribute('aria-expanded', String(open));
        b.setAttribute('aria-label', open ? 'Hide extra formatting tools' : 'Show all formatting tools');
      });
      const actions = top.querySelector('.tj-actions');
      if (actions) actions.appendChild(b); else top.appendChild(b);
    }
    // On phones, the note list starts closed so the note gets the whole screen.
    if (window.matchMedia('(max-width:850px)').matches && !wrap.dataset.tv20Side) {
      wrap.dataset.tv20Side = '1';
      wrap.classList.add('v20-notes-hidden');
      const t = wrap.querySelector('.v20-notes-toggle'); if (t) t.setAttribute('aria-expanded', 'false');
    }
  }

  /* =====================================================================
     9. Fitness: Health and Exercise tabs, collapsed extras, manual calories
     ===================================================================== */
  function enhanceFitness() {
    if (typeof page === 'undefined' || (page !== 'health' && page !== 'workout')) return;
    const fx = $('#main .fx');
    if (!fx) return;
    // Rename the hub tabs so Health and Exercise are clearly separate.
    $$('#main .fx-tabs button').forEach(b => {
      const t = (b.textContent || '').trim();
      if (t === 'Workouts') b.textContent = 'Exercise';
      else if (t === 'Body') b.textContent = 'Health';
      else if (t === 'Meals & tools') b.textContent = 'Meals';
    });
    const tab = ($('#main .fx-tabs button.on') || {}).dataset ? ($('#main .fx-tabs button.on').dataset.t || 'today') : 'today';
    const host = tab === 'workouts' ? (fx.querySelector('.fx-card') || fx) : (fx.querySelector('.fx-card') || fx);
    if (!fx.querySelector('#tv20KcalForm')) {
      const card = document.createElement('div');
      card.className = 'fx-card v20-kcal';
      card.innerHTML = '<h3>🔥 Add calories burned by hand</h3><p class="muted small" style="margin:0 0 10px">Use this for a gym machine or another app. It adds to today’s burn ring without changing your active minutes.</p>'
        + '<form id="tv20KcalForm" class="v20-manual-kcal"><label>Date<input type="date" name="date" value="' + dayKey() + '" max="' + dayKey() + '" required></label><label>Calories<input type="number" name="kcal" min="1" max="5000" inputmode="numeric" required placeholder="e.g. 250"></label><label style="grid-column:1/-1">Note (optional)<input name="note" maxlength="80" placeholder="e.g. treadmill"></label><button type="submit" class="fx-btn">Add calories</button></form>';
      const quick = [...fx.querySelectorAll('.fx-card')].find(c => /Quick log for today/i.test(c.textContent || ''));
      const start = [...fx.querySelectorAll('.fx-card')].find(c => /Start an activity/i.test(c.textContent || ''));
      const anchor = quick || start || host;
      if (anchor && anchor.parentNode) anchor.parentNode.insertBefore(card, anchor.nextSibling);
      else fx.appendChild(card);
    }
    // Collapse the extra workout cards, leaving the tracker and today summary visible.
    if (tab === 'workouts') {
      const cards = [...fx.children].filter(n => n.classList && (n.classList.contains('fx-card') || n.classList.contains('fx-grid')) && !n.classList.contains('v20-kcal') && !n.classList.contains('fx-live') && !n.classList.contains('fx-today') && !n.closest('.v20-fold'));
      if (cards.length > 1 && !fx.querySelector('.v20-fold')) {
        const fold = document.createElement('details');
        fold.className = 'v20-fold';
        fold.innerHTML = '<summary>More workout tools (manual log, charts and history)</summary>';
        cards.slice(1).forEach(c => fold.appendChild(c));
        fx.appendChild(fold);
      }
    }
  }
  document.addEventListener('submit', e => {
    const f = e.target;
    if (!f || f.id !== 'tv20KcalForm') return;
    e.preventDefault();
    try {
      const v = Object.fromEntries(new FormData(f));
      const kcal = Math.min(5000, Math.max(1, Math.round(Number(v.kcal) || 0)));
      const date = /^\d{4}-\d{2}-\d{2}$/.test(v.date) && v.date <= dayKey() ? v.date : dayKey();
      if (!Array.isArray(db.workouts)) db.workouts = [];
      db.workouts.push({
        id: (typeof uid === 'function' ? uid() : String(Date.now())),
        name: 'Calories burned (manual)',
        kind: 'other',
        date,
        minutes: 0,
        kcal,
        note: String(v.note || '').slice(0, 80),
        source: 'manual-kcal',
        createdAt: nowISO(),
        updatedAt: nowISO()
      });
      try { persist(); } catch (_) {}
      say(kcal + ' calories added for ' + date + '.');
      try { render(typeof page !== 'undefined' ? page : 'health'); } catch (_) {}
    } catch (err) { say('Could not add those calories. Try again.'); rememberError('calories', err && err.message); }
  }, true);

  document.addEventListener('click', e => {
    const tab = e.target.closest && e.target.closest('#main .fx-tabs [data-fx="tab"]');
    if (tab) setTimeout(() => { try { enhanceFitness(); } catch (_) {} }, 80);
  }, true);

  /* =====================================================================
     9b. Finance: keep the selected month and show an all-time summary
     ===================================================================== */
  // The month Finances shows is remembered per account (thrive_fin_month_<email>),
  // so it never carries over to someone else who signs in on this device.
  function finMonthKey() {
    let who = '';
    try { who = typeof email !== 'undefined' && email ? String(email).trim().toLowerCase() : ''; } catch (_) {}
    return who ? 'thrive_fin_month_' + who : '';
  }
  let finMonthFor = '';
  function saveFinMonth() {
    const k = finMonthKey();
    if (!k || k !== finMonthFor || typeof fm === 'undefined') return;
    try { localStorage.setItem(k, fm); } catch (_) {}
  }
  // Returns true when the month changed and Finances should draw again.
  function restoreFinMonth() {
    const k = finMonthKey();
    if (!k || k === finMonthFor || typeof fm === 'undefined') return false;
    finMonthFor = k;
    try { localStorage.removeItem('thrive_fin_month'); } catch (_) {}
    let m = '';
    try { m = localStorage.getItem(k) || ''; } catch (_) {}
    if (!/^\d{4}-\d{2}$/.test(m)) { const d = new Date(); m = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0'); }
    if (m === fm) return false;
    fm = m;
    return true;
  }
  function enhanceFinance() {
    if (typeof page === 'undefined' || page !== 'finance') return;
    if (typeof db === 'undefined' || !db || !Array.isArray(db.finance)) return;
    const hero = $('#main .fn-hero');
    if (!hero) return;
    // Each account remembers its own month. Another account on this device starts on
    // its own last month, or on this month, never on the previous person's month.
    if (restoreFinMonth()) { render('finance'); return; }
    saveFinMonth();
    if (!$('#tv20-fin-all')) {
      const all = db.finance;
      const sum = t => all.filter(x => x.type === t).reduce((s, x) => s + (+x.amount || 0), 0);
      const inc = sum('Income'), exp = sum('Expense'), sav = sum('Savings'), dbt = sum('Debt payment');
      const net = inc - exp - dbt, free = net - sav;
      const card = document.createElement('section');
      card.className = 'fx-card tv20-fin-all';
      card.id = 'tv20-fin-all';
      card.innerHTML = '<h3>All time</h3><div class="fx-stats">'
        + '<div class="fx-stat"><span>Income</span><b>' + formatMoney(inc) + '</b></div>'
        + '<div class="fx-stat"><span>Expenses</span><b>' + formatMoney(exp) + '</b></div>'
        + '<div class="fx-stat"><span>Saved</span><b>' + formatMoney(sav) + '</b></div>'
        + '<div class="fx-stat"><span>Left after savings</span><b>' + formatMoney(free) + '</b></div></div>'
        + '<p class="muted small" style="margin:8px 0 0">These totals cover every entry you have recorded, not just the month above. Your entries are kept when a new month starts; use the month arrows to look back.</p>'
        + '<div class="row" style="margin-top:10px"><button type="button" class="alt" id="tv20-fin-now">Back to this month</button></div>';
      hero.insertAdjacentElement('afterend', card);
    }
    const btn = $('#tv20-fin-now');
    if (btn) btn.onclick = () => {
      try {
        const d = new Date();
        fm = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0');
        saveFinMonth();
        render('finance');
      } catch (_) {}
    };
  }

  /* =====================================================================
     10. Empty states
     ===================================================================== */
  function enhanceEmptyStates() {
    const list = $('#main .tk-list');
    if (list && !list.children.length && !list.querySelector('.tv20-empty')) {
      list.innerHTML = '<div class="tv20-empty"><b>No tasks yet</b><span>Add one small next step below. You can always change it later.</span></div>';
    }
    const jl = $('#jl');
    if (jl && !jl.closest('.v23-journal') && /No notes here yet/i.test(jl.textContent || '') && !jl.querySelector('.tv20-empty')) {
      jl.innerHTML = '<div class="tv20-empty"><b>No notes here yet</b><span>Tap “New note” to write something. Search and notebooks will find it later.</span></div>';
    }
    const mealsText = $('#main');
    if (mealsText && /No meals logged yet/i.test(mealsText.textContent || '')) {
      const p = [...mealsText.querySelectorAll('p.muted')].find(x => /No meals logged yet/i.test(x.textContent || ''));
      if (p && !p.dataset.tv20) { p.dataset.tv20 = '1'; p.insertAdjacentHTML('afterend', '<div class="tv20-empty"><b>Nothing logged yet</b><span>Record a meal above when you are ready. There is no calorie scoring here.</span></div>'); }
    }
  }

  /* =====================================================================
     11. Accessibility labels
     ===================================================================== */
  function labelControls() {
    const map = { '×': 'Close', '✕': 'Close', '←': 'Back', '→': 'Next', '↑': 'Up', '↓': 'Down', '⋯': 'More options', '☰': 'Menu', '✎': 'Edit', '🗑': 'Delete', '📍': 'Pin', '🔒': 'Lock', '🔓': 'Unlock', '⬇': 'Download', '📎': 'Attach', '🎤': 'Voice typing', '✦': 'AI tools', '↶': 'Undo', '↷': 'Redo' };
    $$('#main button,#v9-more button,#v9-tabbar button,#aip button').forEach(b => {
      if (b.getAttribute('aria-label')) return;
      const t = (b.textContent || '').trim();
      if (t.length <= 2 && map[t]) b.setAttribute('aria-label', map[t]);
      else if (!t && b.title) b.setAttribute('aria-label', b.title);
    });
    $$('#main input,#main select,#main textarea').forEach(el => {
      if (el.getAttribute('aria-label') || el.getAttribute('aria-labelledby')) return;
      if (el.id) { const l = document.querySelector('label[for="' + CSS.escape(el.id) + '"]'); if (l) return; }
      const ph = el.getAttribute('placeholder');
      if (ph) el.setAttribute('aria-label', ph);
    });
    const bar = $('#v9-tabbar'); if (bar) bar.setAttribute('aria-label', 'Main navigation');
    const sync = $('#sync'); if (sync) { sync.setAttribute('role', 'status'); sync.setAttribute('aria-live', 'polite'); }
  }

  /* =====================================================================
     12. Onboarding guide
     ===================================================================== */
  const guideKey = () => 'thrive_v20_guide_' + (email || 'unknown');
  function maybeGuide(force) {
    if (!ready()) return;
    if (!force && localStorage.getItem(guideKey()) === 'done') return;
    if ($('#tv20Guide')) return;
    if (document.body.classList.contains('nb-open')) return;
    const steps = [
      { t: 'Welcome to Thrive', p: 'A calm place for your day: tasks, fitness, journal and money. Everything saves on this device first, then syncs to your account.', list: ['Your data stays yours.', 'Cloud sync is per item, so two devices do not overwrite each other.', 'You can export a backup at any time.'] },
      { t: 'Your five tabs', p: 'The bottom bar keeps the important things close.', list: ['Today — your plan and quick add.', 'Fitness — steps, workouts and health.', 'Journal — notes, voice typing and AI.', 'Money — income, spending and savings.', 'More — progress, clock and settings.'] },
      { t: 'Make it fit you', p: 'In Settings you can choose reminder times, larger text, reduced motion, calendar export and a “Report a problem” button.', list: ['Reminders for water, workouts and evening review.', '48 px tap targets and screen-reader labels.', 'A problem report copies recent errors, never your private notes.'] }
    ];
    let i = 0;
    const box = document.createElement('div');
    box.id = 'tv20Guide';
    box.setAttribute('role', 'dialog');
    box.setAttribute('aria-modal', 'true');
    box.setAttribute('aria-labelledby', 'tv20GuideTitle');
    document.body.appendChild(box);
    function paint() {
      const s = steps[i];
      box.innerHTML = '<div class="card"><div class="step">Step ' + (i + 1) + ' of ' + steps.length + '</div><h2 id="tv20GuideTitle">' + E(s.t) + '</h2><p>' + E(s.p) + '</p><ul>' + s.list.map(x => '<li>' + E(x) + '</li>').join('') + '</ul><div class="dots" aria-hidden="true">' + steps.map((_, n) => '<i class="' + (n === i ? 'on' : '') + '"></i>').join('') + '</div><div class="row"><button type="button" class="line" data-skip>Skip</button>' + (i ? '<button type="button" class="alt" data-back>Back</button>' : '') + '<button type="button" data-next>' + (i === steps.length - 1 ? 'Start using Thrive' : 'Next') + '</button></div></div>';
      box.querySelector('[data-skip]').onclick = finish;
      const back = box.querySelector('[data-back]'); if (back) back.onclick = () => { i--; paint(); };
      box.querySelector('[data-next]').onclick = () => { if (i < steps.length - 1) { i++; paint(); } else finish(); };
      setTimeout(() => { const b = box.querySelector('[data-next]'); if (b) b.focus(); }, 40);
    }
    function finish() {
      localStorage.setItem(guideKey(), 'done');
      try { db.set = db.set || {}; db.set.guideDone = true; persist(); } catch (_) {}
      box.remove();
    }
    paint();
  }
  window.thriveShowGuide = () => maybeGuide(true);

  /* =====================================================================
     13. Reminders
     ===================================================================== */
  function reminderConfig() {
    if (!db.reminders || typeof db.reminders !== 'object') db.reminders = defaultReminders();
    const d = defaultReminders();
    Object.keys(d).forEach(k => { db.reminders[k] = Object.assign({}, d[k], db.reminders[k] || {}); });
    return db.reminders;
  }
  async function ensureNotificationPermission() {
    if (window.ThriveNativeNotify) {
      try { return await window.ThriveNativeNotify.permission(); } catch (_) {}
    }
    if (!('Notification' in window)) return 'unsupported';
    if (Notification.permission === 'granted') return 'granted';
    try { return await Notification.requestPermission(); } catch (_) { return 'denied'; }
  }
  async function showNotification(title, body, tag) {
    try {
      if (window.ThriveNativeNotify) { await window.ThriveNativeNotify.show(title, body); return; }
      if (!('Notification' in window) || Notification.permission !== 'granted') return;
      if (navigator.serviceWorker && navigator.serviceWorker.controller) {
        const reg = await navigator.serviceWorker.ready;
        await reg.showNotification(title, { body, icon: 'icon-192.png', tag: tag || 'thrive-reminder' });
      } else new Notification(title, { body, icon: 'icon-192.png', tag: tag || 'thrive-reminder' });
    } catch (e) { console.warn('Notification', e); }
  }
  async function syncNativeReminders() {
    if (!window.ThriveNativeNotify || !window.ThriveNativeNotify.sync) return;
    try {
      const list = Object.keys(reminderConfig()).map(k => ({ key: k, ...reminderConfig()[k] }));
      await window.ThriveNativeNotify.sync(list);
    } catch (e) { rememberError('reminders-native', e && e.message); }
  }
  function reminderTick() {
    if (!ready() || document.hidden) return;
    if (!window.ThriveNativeNotify && (!('Notification' in window) || Notification.permission !== 'granted')) return;
    const cfg = reminderConfig();
    const now = new Date();
    const hm = String(now.getHours()).padStart(2, '0') + ':' + String(now.getMinutes()).padStart(2, '0');
    const key = 'thrive_v20_fired_' + email;
    const fired = load(key, {});
    const today = dayKey(now);
    Object.keys(cfg).forEach(k => {
      const r = cfg[k];
      if (!r || !r.on || r.time !== hm) return;
      const id = today + ':' + k;
      if (fired[id]) return;
      fired[id] = 1;
      const body = k === 'water' ? 'A glass of water now is a small kindness to yourself.' : k === 'workout' ? 'A short walk or workout counts. Choose something realistic.'  : 'Review today, note one win and choose tomorrow’s first step.';
      showNotification('Thrive · ' + (r.label || k), body, 'thrive-' + k);
    });
    store(key, fired);
  }
  setInterval(reminderTick, 20000);

  /* =====================================================================
     14. Settings cards
     ===================================================================== */
  function cardHTML(id, title, body) { return '<section class="card s12 tv20-card" id="' + id + '"><h2>' + title + '</h2>' + body + '</section>'; }
  function enhanceSettings() {
    if (typeof page === 'undefined' || page !== 'settings') return;
    const grid = $('#main .grid');
    if (!grid) return;
    const cfg = reminderConfig();
    if (!$('#tv20-reminders')) {
      const rows = Object.keys(cfg).map(k => '<div class="tv20-grid" style="grid-template-columns:1fr auto;align-items:end;margin:0"><label class="tv20-toggle"><input type="checkbox" data-rem="' + k + '" ' + (cfg[k].on ? 'checked' : '') + '> ' + E(cfg[k].label || k) + '</label><label class="tv20-field" style="min-width:130px">Time<input type="time" data-remtime="' + k + '" value="' + E(cfg[k].time || '19:00') + '" aria-label="' + E(cfg[k].label || k) + ' time"></label></div>').join('');
      grid.insertAdjacentHTML('beforeend', cardHTML('tv20-reminders', '⏰ Reminders',
        '<p class="muted small">Choose gentle reminders for water, workouts and your evening review. On Android, reminders can arrive while Thrive is closed; in a browser they work while the app is open.</p>'
        + rows
        + '<div class="tv20-actions"><button type="button" id="tv20-notify-perm">Allow notifications</button><button type="button" class="alt" id="tv20-notify-test">Send a test</button></div><p class="tv20-status" id="tv20-notify-status" role="status"></p>'));
    }
    if (!$('#tv20-access')) {
      const scale = Number((db.set && db.set.textScale) || 1);
      grid.insertAdjacentHTML('beforeend', cardHTML('tv20-access', '👓 Reading and motion',
        '<p class="muted small">Make Thrive easier to read and calmer to use. These choices stay on this device and sync with your account.</p>'
        + '<div class="tv20-field">Text size</div><div class="tv20-size-row" role="group" aria-label="Text size"><button type="button" data-scale="1" class="' + (scale === 1 ? 'on' : '') + '">A</button><button type="button" data-scale="1.1" class="' + (scale === 1.1 ? 'on' : '') + '">A+</button><button type="button" data-scale="1.2" class="' + (scale === 1.2 ? 'on' : '') + '">A++</button></div>'
        + '<label class="tv20-toggle"><input type="checkbox" id="tv20-motion" ' + ((db.set && db.set.reduceMotion) ? 'checked' : '') + '> Reduce motion and animation</label>'
        + '<p class="tv20-note">Tap targets are at least 48 px on phones, and icon buttons have screen-reader labels.</p>'));
    }
    if (!$('#tv20-sync')) {
      grid.insertAdjacentHTML('beforeend', cardHTML('tv20-sync', '☁ Sync, calendar and help',
        '<p class="tv20-status" id="tv20-sync-status">Checking sync…</p>'
        + '<div class="tv20-actions"><button type="button" id="tv20-sync-now">Sync now</button><button type="button" class="alt" id="tv20-ics">Add tasks to calendar (.ics)</button><button type="button" class="alt" id="tv20-report">Report a problem</button><button type="button" class="line" id="tv20-guide">Show welcome guide</button></div>'
        + '<label class="tv20-toggle"><input type="checkbox" id="tv20-attachments" ' + ((!db.set || db.set.cloudAttachments !== false) ? 'checked' : '') + '> Upload Journal attachments to cloud storage</label>'
        + '<p class="tv20-note" id="tv20-sync-note">One row is saved for each task, note, money entry, meal, workout and health day. That lets two devices merge changes instead of replacing everything.</p>'));
    }
    // Wire reminder inputs.
    $$('#tv20-reminders [data-rem]').forEach(el => {
      el.onchange = () => { reminderConfig()[el.dataset.rem].on = el.checked; persist(); syncNativeReminders(); updateReminderStatus(); };
    });
    $$('#tv20-reminders [data-remtime]').forEach(el => {
      el.onchange = () => { reminderConfig()[el.dataset.remtime].time = el.value || '19:00'; persist(); syncNativeReminders(); updateReminderStatus(); };
    });
    const perm = $('#tv20-notify-perm');
    if (perm) perm.onclick = async () => {
      const r = await ensureNotificationPermission();
      updateReminderStatus();
      if (r === 'granted') say('Notifications are allowed.'); else if (r === 'unsupported') say('This browser does not support notifications.'); else say('Notifications were not allowed. You can allow them in your phone or browser settings.');
    };
    const test = $('#tv20-notify-test');
    if (test) test.onclick = async () => {
      const r = await ensureNotificationPermission();
      if (r !== 'granted' && !window.ThriveNativeNotify) { say('Allow notifications first.'); return; }
      await showNotification('Thrive test reminder', 'Notifications are working. Your chosen reminder times will use them.', 'thrive-test');
      say('Test reminder sent.');
    };
    const motion = $('#tv20-motion');
    if (motion) motion.onchange = () => { db.set.reduceMotion = motion.checked; applyPreferences(); persist(); };
    $$('#tv20-access [data-scale]').forEach(b => b.onclick = () => {
      db.set.textScale = Number(b.dataset.scale) || 1;
      applyPreferences(); persist();
      $$('#tv20-access [data-scale]').forEach(x => x.classList.toggle('on', x === b));
    });
    const syncNow = $('#tv20-sync-now');
    if (syncNow) syncNow.onclick = async () => {
      syncNow.disabled = true; setSyncSafe('Saving.');
      try { await pullItems({ seed: true, render: true }); queueItems(); await flushItems(); if (typeof window.flushCloud === 'function') await window.flushCloud(); setSyncSafe('Synced'); updateSyncStatus(); say('Sync checked.'); }
      catch (e) { say('Could not sync right now. Your data is still saved on this device.'); }
      finally { syncNow.disabled = false; }
    };
    const ics = $('#tv20-ics'); if (ics) ics.onclick = () => window.thriveExportICS();
    const report = $('#tv20-report'); if (report) report.onclick = () => window.thriveReportProblem();
    const guide = $('#tv20-guide'); if (guide) guide.onclick = () => window.thriveShowGuide();
    const att = $('#tv20-attachments');
    if (att) att.onchange = () => { db.set.cloudAttachments = att.checked; persist(); say(att.checked ? 'New Journal attachments will upload to cloud storage.' : 'Attachments stay inside the note on this device.'); };
    updateReminderStatus();
    updateSyncStatus();
  }
  function updateReminderStatus() {
    const el = $('#tv20-notify-status'); if (!el) return;
    const perm = ('Notification' in window) ? Notification.permission : (window.ThriveNativeNotify ? 'native' : 'unsupported');
    const on = Object.keys(reminderConfig()).filter(k => reminderConfig()[k].on).length;
    el.textContent = on + ' reminder' + (on === 1 ? '' : 's') + ' on · permission: ' + perm + '.';
  }
  function updateSyncStatus() {
    const el = $('#tv20-sync-status'); if (!el) return;
    if (!cloud()) { el.textContent = 'Local demo mode: data stays in this browser. Sign in with a cloud account to sync.'; return; }
    const pending = Object.keys(readPending()).length;
    el.textContent = itemSyncBroken
      ? 'Per-item sync is not set up yet. Run supabase_setup.sql in Supabase. Whole-account sync still works.'
      : (pending ? pending + ' change' + (pending === 1 ? '' : 's') + ' waiting to sync.' : 'Up to date. Changes merge by item across devices.');
  }

  /* =====================================================================
     15. Undo for deletions
     ===================================================================== */
  let undoTimer = null;
  function offerUndo(label, restore) {
    if (window.ThriveUndo && typeof window.ThriveUndo.offer === 'function') {
      window.ThriveUndo.offer(label, restore);
      return;
    }
    const old = $('#tv20Undo'); if (old) old.remove();
    const bar = document.createElement('div');
    bar.id = 'tv20Undo';
    bar.setAttribute('role', 'status');
    bar.innerHTML = '<span class="txt">' + E(label) + '</span><button type="button" data-undo>Undo</button><button type="button" class="line" data-close aria-label="Dismiss">×</button>';
    document.body.appendChild(bar);
    clearTimeout(undoTimer);
    const close = () => { clearTimeout(undoTimer); bar.remove(); };
    bar.querySelector('[data-close]').onclick = close;
    bar.querySelector('[data-undo]').onclick = () => {
      try { restore(); } catch (e) { rememberError('undo', e && e.message); }
      close();
      say('Restored.');
    };
    undoTimer = setTimeout(close, 9000);
  }
  function wrapDelete(name, kind, label) {
    const fn = window[name];
    if (typeof fn !== 'function') return;
    window[name] = function (id) {
      let item = null, idx = -1;
      try {
        const arr = db[kind] || [];
        idx = arr.findIndex(x => x && String(x.id) === String(id));
        if (idx >= 0) item = clone(arr[idx]);
      } catch (_) {}
      const out = fn.apply(this, arguments);
      try {
        if (item && !(db[kind] || []).some(x => x && String(x.id) === String(item.id))) {
          offerUndo(label + ' deleted', () => {
            const arr = db[kind] || (db[kind] = []);
            arr.splice(Math.min(idx < 0 ? arr.length : idx, arr.length), 0, item);
            persist(); render(typeof page !== 'undefined' ? page : 'dashboard');
          });
        }
      } catch (e) { rememberError('undo-wrap', e && e.message); }
      return out;
    };
  }
  wrapDelete('delTask', 'tasks', 'Task');
  wrapDelete('delNote', 'notes', 'Note');
  wrapDelete('delFinance', 'finance', 'Money entry');
  wrapDelete('delMeal', 'meals', 'Meal');
  const prevNoteDel = window.noteDel;
  if (typeof prevNoteDel === 'function') {
    window.noteDel = function () {
      let item = null, idx = -1;
      try { const arr = db.notes || []; idx = arr.findIndex(x => x.id === jn); if (idx >= 0) item = clone(arr[idx]); } catch (_) {}
      const out = prevNoteDel.apply(this, arguments);
      try {
        if (item && !(db.notes || []).some(x => x.id === item.id)) {
          offerUndo('Note deleted', () => {
            const arr = db.notes || (db.notes = []);
            arr.splice(Math.min(idx < 0 ? arr.length : idx, arr.length), 0, item);
            persist(); render('journal');
          });
        }
      } catch (_) {}
      return out;
    };
  }
  // Workout delete is a data-fx click handler, so remember the record before it runs.
  document.addEventListener('click', e => {
    const b = e.target.closest && e.target.closest('[data-fx="del"]');
    if (!b || !b.dataset.id) return;
    let item = null, idx = -1;
    try { const arr = db.workouts || []; idx = arr.findIndex(w => String(w.id) === String(b.dataset.id)); if (idx >= 0) item = clone(arr[idx]); } catch (_) {}
    if (!item) return;
    setTimeout(() => {
      try {
        if (!(db.workouts || []).some(w => String(w.id) === String(item.id))) {
          offerUndo('Workout deleted', () => {
            const arr = db.workouts || (db.workouts = []);
            arr.splice(Math.min(idx < 0 ? arr.length : idx, arr.length), 0, item);
            persist(); render(typeof page !== 'undefined' ? page : 'workout');
          });
        }
      } catch (_) {}
    }, 30);
  }, true);

  /* =====================================================================
     16. Streaming AI and fast fallback
     ===================================================================== */
  async function readSSE(res, onObject) {
    if (!res.body || !res.body.getReader) {
      const text = await res.text();
      text.split(/\r?\n/).forEach(line => {
        line = line.trim();
        if (!line.startsWith('data:')) return;
        const raw = line.slice(5).trim();
        if (!raw || raw === '[DONE]') return;
        try { onObject(JSON.parse(raw)); } catch (_) {}
      });
      return;
    }
    const reader = res.body.getReader(), dec = new TextDecoder();
    let buf = '';
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buf += dec.decode(value, { stream: true });
      let idx;
      while ((idx = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, idx).trim();
        buf = buf.slice(idx + 1);
        if (!line.startsWith('data:')) continue;
        const raw = line.slice(5).trim();
        if (!raw || raw === '[DONE]') continue;
        try { onObject(JSON.parse(raw)); } catch (_) {}
      }
    }
  }
  async function streamAI(ms, key, system, onDelta) {
    const provider = (typeof aiProv === 'function' ? aiProv() : 'gemini');
    if (provider === 'custom') throw Error('Streaming is not available for a custom server; using the normal request.');
    const model = localStorage.getItem('thrive_ai_model') || (typeof AIP !== 'undefined' && AIP[provider] ? AIP[provider][1] : 'gemini-3.6-flash');
    const sys = system || (typeof aiSys === 'function' ? aiSys() : '');
    const ctl = new AbortController();
    const tm = setTimeout(() => ctl.abort(), 40000);
    let full = '';
    const add = txt => { if (!txt) return; full += txt; try { onDelta(full); } catch (_) {} };
    try {
      if (provider === 'gemini') {
        const url = 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':streamGenerateContent?alt=sse';
        const res = await fetch(url, {
          method: 'POST', signal: ctl.signal,
          headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: sys }] },
            contents: ms.map(x => ({ role: x.role === 'user' ? 'user' : 'model', parts: [{ text: x.content }] })),
            generationConfig: Object.assign({ maxOutputTokens: 700, temperature: 0.5 }, /^(?:models\/)?gemini-2(?:\.\d+)?-flash/i.test(model) ? { thinkingConfig: { thinkingBudget: 0 } } : {})
          })
        });
        if (!res.ok) { const j = await res.json().catch(() => ({})); throw Error((typeof aiErr === 'function' ? aiErr(res.status, j.error && j.error.message) : 'AI request failed (' + res.status + ')')); }
        await readSSE(res, obj => ((obj.candidates && obj.candidates[0] && obj.candidates[0].content && obj.candidates[0].content.parts) || []).forEach(p => add(p.text || '')));
      } else if (provider === 'groq' || provider === 'openai') {
        const url = provider === 'groq' ? 'https://api.groq.com/openai/v1/chat/completions' : 'https://api.openai.com/v1/chat/completions';
        const res = await fetch(url, {
          method: 'POST', signal: ctl.signal,
          headers: { 'content-type': 'application/json', authorization: 'Bearer ' + key },
          body: JSON.stringify({ model, stream: true, max_tokens: 700, messages: [{ role: 'system', content: sys }, ...ms] })
        });
        if (!res.ok) { const j = await res.json().catch(() => ({})); throw Error((typeof aiErr === 'function' ? aiErr(res.status, j.error && j.error.message) : 'AI request failed (' + res.status + ')')); }
        await readSSE(res, obj => { const d = obj.choices && obj.choices[0] && obj.choices[0].delta; if (d && d.content) add(d.content); });
      } else {
        const res = await fetch('https://api.anthropic.com/v1/messages', {
          method: 'POST', signal: ctl.signal,
          headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
          body: JSON.stringify({ model, max_tokens: 700, system: sys, messages: ms, stream: true })
        });
        if (!res.ok) { const j = await res.json().catch(() => ({})); throw Error((typeof aiErr === 'function' ? aiErr(res.status, j.error && j.error.message) : 'AI request failed (' + res.status + ')')); }
        await readSSE(res, obj => { if (obj.type === 'content_block_delta' && obj.delta && obj.delta.text) add(obj.delta.text); });
      }
      if (!full.trim()) throw Error('The AI returned no text.');
      return full;
    } finally { clearTimeout(tm); }
  }
  window.thriveAIStream = streamAI;

  if (typeof aiPush === 'function' && typeof aiLocal === 'function' && typeof aiKey === 'function') {
    window.aiSend = async function () {
      const input = $('#aiin'); if (!input) return;
      const text = input.value.trim(); if (!text) return;
      input.value = '';
      aiPush('me', text);
      let local = null;
      try { local = aiLocal(text); } catch (_) {}
      if (local) { aiPush('ai', local); return; }
      let key = '';
      try { key = aiKey(); } catch (_) {}
      if (!key) { aiPush('ai', 'For open questions, add an AI key in Settings (Gemini, OpenAI, Claude, Groq and more), then ask again. I can still add tasks, show your plan and summarise your week.'); return; }
      const ms = [];
      aiH.slice(-8).forEach(m => {
        const role = m.r === 'me' ? 'user' : 'assistant';
        if (ms.length && ms[ms.length - 1].role === role) ms[ms.length - 1].content += '\n' + m.t;
        else ms.push({ role, content: m.t });
      });
      while (ms.length && ms[0].role !== 'user') ms.shift();
      aiPush('ai', 'Thinking…');
      const bubble = () => { const all = $$('#aimsgs .bub.ai'); return all[all.length - 1] || null; };
      const paint = txt => { const b = bubble(); if (b) { b.innerHTML = E(txt).replace(/\n/g, '<br>'); const box = $('#aimsgs'); if (box) box.scrollTop = box.scrollHeight; } };
      const finish = txt => { aiH[aiH.length - 1] = { r: 'ai', t: txt }; paint(txt); };
      try { window.thriveAiBusy && window.thriveAiBusy.start(); } catch (_) {}
      try {
        if (key !== '__THRIVE_SERVER__' && navigator.onLine) {
          let last = 0;
          const full = await streamAI(ms, key, (typeof aiSys === 'function' ? aiSys() : ''), txt => {
            if (Date.now() - last < 60) return;
            last = Date.now(); paint(txt);
          });
          finish(full);
        } else {
          const out = await aiCall(ms, key);
          finish(out);
        }
      } catch (streamErr) {
        try {
          const out = await aiCall(ms, key);
          finish(out);
        } catch (err) {
          const why = String((err && err.message) || '');
          if (/server AI|Edge Function|not reachable/i.test(why)) {
            finish("Thrive's server AI is not set up yet. Open Settings > AI assistant, paste your Gemini key and press Save. That runs AI on this device and needs no Supabase function. (" + why + ')');
          } else {
            finish('Could not reach the AI: ' + (why || 'check your connection and AI settings.'));
          }
        }
      } finally {
        try { window.thriveAiBusy && window.thriveAiBusy.end(); } catch (_) {}
      }
    };
  }

  /* =====================================================================
     17. News: show saved headlines instantly, refresh in the background
     ===================================================================== */
  function savedNewsHTML(label) {
    let c = null;
    try { c = JSON.parse(localStorage.getItem('thrive_news') || 'null'); } catch (_) {}
    if (!c || !Array.isArray(c.items) || !c.items.length) return '';
    // Never show headlines saved for a different set of topics or region.
    try {
      const want = typeof window.newsKey === 'function' ? window.newsKey() : '';
      if (want && c.key && c.key !== want) return '';
    } catch (_) {}
    const items = c.items.slice(0, 8).map(i => {
      const u = String(i.u || '');
      const href = /^https?:\/\//i.test(u) ? E(u) : '#';
      return '<li><a href="' + href + '" target="_blank" rel="noopener noreferrer">' + E(i.t || 'Headline') + '</a><small>' + (i.s ? E(i.s) : '') + (i.at ? ' · ' + new Date(i.at).toLocaleDateString() : '') + '</small></li>';
    }).join('');
    return '<p class="muted small">' + E(label || 'Saved headlines') + '</p><ol class="tv18-news">' + items + '</ol>';
  }
  function paintSavedNews() {
    const box = $('#newsbox'); if (!box) return;
    if (box.querySelector('.tv18-news,.news')) return;
    if (!/Loading latest headlines|Loading headlines|Get latest headlines|News could not load|Thrive loads current headlines/i.test(box.textContent || '') && (box.textContent || '').trim().length > 30) return;
    const html = savedNewsHTML('Saved headlines · refreshing in the background');
    if (html) box.innerHTML = html;
  }
  function watchNews() {
    const box = $('#newsbox'); if (!box || box.dataset.tv20Watch) return;
    box.dataset.tv20Watch = '1';
    new MutationObserver(() => {
      if (box.querySelector('.tv18-news,.news')) return;
      paintSavedNews();
    }).observe(box, { childList: true, subtree: true });
  }

  /* =====================================================================
     18. Global click hooks: more-menu actions and quick export
     ===================================================================== */
  document.addEventListener('click', e => {
    const action = e.target.closest && e.target.closest('[data-tv20-action]');
    if (!action) return;
    e.preventDefault(); e.stopPropagation();
    const menu = $('#v9-more'); if (menu) menu.remove();
    if (action.dataset.tv20Action === 'ics') window.thriveExportICS();
    else if (action.dataset.tv20Action === 'report') window.thriveReportProblem();
  }, true);
  // Add a calendar button to the Today task card without changing the original markup.
  function enhanceTasks() {
    const head = $('#main .tk-card .tk-head');
    if (head && !head.querySelector('#tv20TaskIcs')) {
      const b = document.createElement('button');
      b.type = 'button'; b.id = 'tv20TaskIcs'; b.className = 'line';
      b.textContent = '📅 Calendar';
      b.setAttribute('aria-label', 'Add tasks to your phone calendar');
      b.style.minHeight = '40px';
      b.onclick = () => window.thriveExportICS();
      head.appendChild(b);
    }
  }

  /* =====================================================================
     19. Preferences, render hook and boot
     ===================================================================== */
  function applyPreferences() {
    try {
      const scale = Number((db && db.set && db.set.textScale) || 1);
      document.documentElement.style.setProperty('--tv20-zoom', String(scale));
      document.body.classList.toggle('tv20-reduce-motion', !!(db && db.set && db.set.reduceMotion));
    } catch (_) {}
  }
  function afterRender(p) {
    try { plainNames(); } catch (_) {}
    try { enhanceJournal(); } catch (_) {}
    try { enhanceFitness(); } catch (_) {}
    try { enhanceFinance(); } catch (_) {}
    try { enhanceEmptyStates(); } catch (_) {}
    try { labelControls(); } catch (_) {}
    try { enhanceTasks(); } catch (_) {}
    try { enhanceSettings(); } catch (_) {}
    try { watchNews(); paintSavedNews(); } catch (_) {}
    try { applyTabs(); } catch (_) {}
    try { if (p === 'settings') updateSyncStatus(); } catch (_) {}
  }
  // v20 may load before or after the main app script (the Android kit loads it
  // in the head), so hook the finished functions once they actually exist.
  let renderHooked = false, goHooked = false;
  function hookRender() {
    const prevRender = window.render;
    if (!renderHooked && typeof prevRender === 'function') {
      const wrapped = function (p) {
        const out = prevRender.apply(this, arguments);
        try { afterRender(typeof p === 'undefined' ? page : p); } catch (e) { rememberError('render', e && e.message); }
        return out;
      };
      wrapped.__tv20 = true;
      window.render = wrapped;
      renderHooked = true;
    }
    const prevGo = window.go;
    if (!goHooked && typeof prevGo === 'function') {
      const wrapped = function (p) {
        const out = prevGo.apply(this, arguments);
        setTimeout(() => { try { afterRender(typeof p === 'undefined' ? page : p); } catch (_) {} }, 60);
        return out;
      };
      wrapped.__tv20 = true;
      window.go = wrapped;
      goHooked = true;
    }
  }
  hookRender();

  // Keep the finance month when the page is reopened, and refresh News when topics change.
  document.addEventListener('change', e => {
    const el = e.target;
    if (!el || !el.closest) return;
    if (el.matches('input[type="month"]')) {
      try { fm = el.value || fm; saveFinMonth(); } catch (_) {}
    }
    // Any News setting change (region, count, style, auto) refreshes the headlines.
    if (el.closest('#newsset') && navigator.onLine) {
      setTimeout(() => { try { window.v102 && window.v102.news && window.v102.news(true); } catch (_) {} }, 350);
    }
  }, true);
  document.addEventListener('click', e => {
    const el = e.target;
    if (!el || !el.closest) return;
    if (el.closest('.fn-ic')) setTimeout(() => { try { saveFinMonth(); } catch (_) {} }, 0);
    // Topic chips and the Add-topic button change what the person wants to read.
    if (el.closest('#newsset button') && navigator.onLine) {
      setTimeout(() => { try { window.v102 && window.v102.news && window.v102.news(true); } catch (_) {} }, 500);
    }
  }, true);
  // Unlocking Finance renders through the older PIN screen, so enhance it afterwards.
  document.addEventListener('submit', e => {
    if (e.target && e.target.id === 'thrivePinForm') {
      setTimeout(() => { try { enhanceFinance(); } catch (_) {} }, 500);
    }
  }, true);

  function boot() {
    try { hookRender(); } catch (_) {}
    try { applyPreferences(); } catch (_) {}
    try { applyTabs(); } catch (_) {}
    try { labelControls(); } catch (_) {}
    try { watchNews(); paintSavedNews(); } catch (_) {}
    try { if (ready()) { migrate(); applyTabs(); labelControls(); } } catch (e) { rememberError('boot', e && e.message); }
    // The tabbar is created by the older layer; keep its labels and aria state fresh.
    new MutationObserver(() => {
      try { applyTabs(); labelControls(); } catch (_) {}
    }).observe(document.body, { childList: true, subtree: true });
    // The PIN screen renders Finance with the older render function, which skips
    // afterRender, so watch #main and add the all-time summary whenever it appears.
    const mainEl = $('#main');
    if (mainEl) new MutationObserver(() => {
      if (typeof page !== 'undefined' && page === 'finance') {
        try { enhanceFinance(); } catch (_) {}
      }
    }).observe(mainEl, { childList: true, subtree: true });
    // Show the guide once the app is actually visible.
    setInterval(() => { if (ready() && !$('#app').classList.contains('hidden') && !document.body.classList.contains('nb-open')) maybeGuide(); }, 4000);
    // Keep the saved-news fallback fresh while Today is open.
    setInterval(() => { if (!document.hidden && typeof page !== 'undefined' && page === 'dashboard') paintSavedNews(); }, 15000);
    // Re-attach the item channel after a re-login.
    setInterval(() => { if (ready() && cloud() && !itemChannel) attachItemChannel(); }, 12000);
    if (ready()) { migrate(); attachItemChannel(); }
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
  else boot();


  // Small public surface for tests and for the Android bridge.
  window.thriveV20 = {
    version: VERSION,
    migrate,
    pullItems,
    flushItems,
    queueItems,
    uploadNoteAttachments,
    exportICS: () => window.thriveExportICS(),
    report: () => window.thriveReportProblem(),
    showGuide: () => window.thriveShowGuide(),
    status: () => ({ version: VERSION, schema: ready() ? db.schemaVersion : null, cloud: cloud(), itemSyncBroken, pending: Object.keys(readPending()).length, errors: errorLog().length })
  };
})();