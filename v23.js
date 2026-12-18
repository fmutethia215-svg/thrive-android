/* Thrive v23
   - One journal editor with real snapshot undo/redo and a single save path
   - Slim mobile toolbar + Aa sheet, themed AI sheet, picture generation
   - Three-tab finance: Overview, Entries, Plan; plain-language money
   - Shared undo bar for every delete
   - Seven-day health history and Health Connect import preview
   - Removes watch/Bluetooth auto-tracking UI
   This layer is deliberately additive: it overrides only the public entry points. */
(function () {
  'use strict';

  var VERSION = '23.0.0';
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var esc = function (s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  };
  var num = function (v) { var n = parseFloat(v); return isFinite(n) ? n : 0; };
  var dbx = function () { try { return typeof db !== 'undefined' && db ? db : null; } catch (_) { return null; } };
  var save = function () { try { persist(); } catch (e) { console.error('Thrive save', e); } };
  var rerender = function (p) { try { window.render(p); } catch (e) { console.error('Thrive render', e); } };
  var say = function (m) { try { msg(m); } catch (_) { console.log(m); } };
  var todayStr = function () { return typeof today === 'function' ? today() : new Date().toISOString().slice(0, 10); };
  var day = function (offset) {
    var d = new Date();
    d.setDate(d.getDate() + (offset || 0));
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  };
  var money = function (v) {
    try { return typeof formatMoney === 'function' ? formatMoney(v) : 'KES ' + Math.round(num(v)); }
    catch (_) { return 'KES ' + Math.round(num(v)); }
  };
  var hideMoney = function () { var d = dbx(); return !!(d && d.set && d.set.hideAmounts); };
  var cash = function (v) { return hideMoney() ? (dbx() && dbx().profile && dbx().profile.currency ? dbx().profile.currency : 'KES') + ' ••••' : money(v); };
  var uidv = function () { return 'v23' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7); };
  var N = function (v) { return num(v); };
  var v23FocusOn = false;

  window.ThriveV23 = { version: VERSION, render: function () { rerender('journal'); } };
  try { window.THRIVE_BUILD = VERSION; } catch (_) {}

  /* ============================================================
     1. Shared undo bar
     ============================================================ */
  var undoTimer = null;
  function offerUndo(label, undo) {
    var old = $('#thriveUndo');
    if (old) old.remove();
    clearTimeout(undoTimer);
    var bar = document.createElement('div');
    bar.id = 'thriveUndo';
    bar.setAttribute('role', 'status');
    bar.setAttribute('aria-live', 'polite');
    bar.innerHTML = '<span class="txt">' + esc(label) + '</span><button type="button" data-undo>Undo</button><button type="button" class="line" data-close aria-label="Dismiss">×</button>';
    document.body.appendChild(bar);
    requestAnimationFrame(function () { bar.classList.add('on'); });
    var close = function () { clearTimeout(undoTimer); bar.classList.remove('on'); setTimeout(function () { bar.remove(); }, 220); };
    bar.querySelector('[data-undo]').onclick = function () {
      try { undo(); } catch (e) { console.error('Undo failed', e); say('Could not undo that change.'); }
      close();
    };
    bar.querySelector('[data-close]').onclick = close;
    undoTimer = setTimeout(close, 8000);
  }
  window.ThriveUndo = { offer: offerUndo, close: function () { var b = $('#thriveUndo'); if (b) b.remove(); } };

  /* ============================================================
     2. Media store: compressed pictures kept out of note HTML
     ============================================================ */
  var mediaDB = null;
  function openMedia() {
    if (mediaDB) return Promise.resolve(mediaDB);
    return new Promise(function (resolve, reject) {
      if (!window.indexedDB) return reject(new Error('Media storage is not available in this browser.'));
      var req = indexedDB.open('thriveMedia', 1);
      req.onupgradeneeded = function () {
        var d = req.result;
        if (!d.objectStoreNames.contains('files')) d.createObjectStore('files');
      };
      req.onsuccess = function () { mediaDB = req.result; resolve(mediaDB); };
      req.onerror = function () { reject(req.error || new Error('Could not open media storage.')); };
    });
  }
  function putMedia(blob) {
    return new Promise(function (resolve, reject) {
      openMedia().then(function (d) {
        var id = uidv();
        var tx = d.transaction('files', 'readwrite');
        tx.objectStore('files').put(blob, id);
        tx.oncomplete = function () { resolve(id); };
        tx.onerror = function () { reject(tx.error); };
      }).catch(reject);
    });
  }
  function getMedia(id) {
    return new Promise(function (resolve, reject) {
      openMedia().then(function (d) {
        var tx = d.transaction('files', 'readonly');
        var req = tx.objectStore('files').get(id);
        req.onsuccess = function () { resolve(req.result || null); };
        req.onerror = function () { reject(req.error); };
      }).catch(reject);
    });
  }
  function compressImage(fileOrUrl, maxSide) {
    return new Promise(function (resolve, reject) {
      var img = new Image();
      img.onload = function () {
        try {
          var max = maxSide || 1280;
          var scale = Math.min(1, max / Math.max(img.width, img.height));
          var canvas = document.createElement('canvas');
          canvas.width = Math.max(1, Math.round(img.width * scale));
          canvas.height = Math.max(1, Math.round(img.height * scale));
          canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
          canvas.toBlob(function (blob) { blob ? resolve(blob) : reject(new Error('Could not compress the picture.')); }, 'image/webp', 0.8);
        } catch (e) { reject(e); }
      };
      img.onerror = function () { reject(new Error('Could not read that picture.')); };
      if (typeof fileOrUrl === 'string') img.src = fileOrUrl;
      else {
        var r = new FileReader();
        r.onload = function () { img.src = r.result; };
        r.onerror = function () { reject(new Error('Could not read that file.')); };
        r.readAsDataURL(fileOrUrl);
      }
    });
  }
  function hydrateMedia(root) {
    if (!root) return;
    $$('img[data-media]', root).forEach(function (img) {
      var id = img.getAttribute('data-media');
      if (!id || img.dataset.v23Hydrated === '1' || img.src) return;
      img.dataset.v23Hydrated = '1';
      getMedia(id).then(function (blob) {
        if (blob) img.src = URL.createObjectURL(blob);
      }).catch(function () {});
    });
  }
  window.ThriveMediaClear = function () {
    return new Promise(function (resolve) {
      try {
        if (mediaDB) { try { mediaDB.close(); } catch (_) {} mediaDB = null; }
        var req = indexedDB.deleteDatabase('thriveMedia');
        req.onsuccess = req.onerror = req.onblocked = function () { resolve(true); };
      } catch (_) { resolve(false); }
    });
  };

  /* ============================================================
     3. Sanitizer that preserves media references
     ============================================================ */
  function sanitize(raw) {
    var t = document.createElement('template');
    t.innerHTML = String(raw || '');
    t.content.querySelectorAll('script,style,iframe,object,embed,link,meta,form,base,svg,math,noscript,video,audio').forEach(function (x) { x.remove(); });
    var allowedStyle = /^(color|background-color|background|font-size|font-family|font-weight|font-style|text-decoration|text-decoration-line|text-align)$/;
    var allowedAttr = ['href', 'src', 'alt', 'type', 'checked', 'class', 'target', 'rel', 'colspan', 'rowspan', 'width', 'height', 'title', 'face', 'size', 'color', 'data-media'];
    t.content.querySelectorAll('*').forEach(function (el) {
      Array.prototype.slice.call(el.attributes).forEach(function (a) {
        var n = a.name.toLowerCase();
        var v = String(a.value || '');
        if (n.indexOf('on') === 0) { el.removeAttribute(a.name); return; }
        if (n === 'src') {
          if (!/^(https?:|data:image\/(png|jpe?g|gif|webp);|illustrations\/)/i.test(v)) el.removeAttribute(a.name);
          return;
        }
        if (n === 'href') {
          if (!/^(https?:|mailto:|tel:)/i.test(v)) el.removeAttribute(a.name);
          return;
        }
        if (n === 'style') {
          var safe = v.split(';').map(function (x) { return x.trim(); }).filter(function (x) {
            var i = x.indexOf(':');
            return i > 0 && allowedStyle.test(x.slice(0, i).trim().toLowerCase()) && !/url\(|expression|javascript/i.test(x.slice(i + 1));
          }).join(';');
          if (safe) el.setAttribute('style', safe); else el.removeAttribute('style');
          return;
        }
        if (allowedAttr.indexOf(n) === -1) el.removeAttribute(a.name);
      });
    });
    return t.innerHTML;
  }
  window.thriveSanitizeJournalHtml = sanitize;

  /* ============================================================
     4. Journal: history, save, selection, toolbar
     ============================================================ */
  var hist = { id: null, stack: [], idx: 0 };
  var restoring = false;
  var saveTimer = null;
  var snapTimer = null;
  var aaBuilt = false;

  function jnote() {
    var d = dbx();
    if (!d || !Array.isArray(d.notes)) return null;
    var id = null;
    try { id = jn; } catch (_) {}
    return id ? d.notes.filter(function (n) { return n.id === id; })[0] || null : null;
  }
  function jdoc() { return $('#thriveJournalDoc'); }

  function caretOffset(doc) {
    try {
      var sel = window.getSelection();
      if (!sel || !sel.rangeCount) return null;
      var r = sel.getRangeAt(0);
      if (!doc.contains(r.startContainer)) return null;
      var pre = r.cloneRange();
      pre.selectNodeContents(doc);
      pre.setEnd(r.startContainer, r.startOffset);
      return pre.toString().length;
    } catch (_) { return null; }
  }
  function setCaret(doc, offset) {
    if (offset == null) return;
    try {
      var walker = document.createTreeWalker(doc, NodeFilter.SHOW_TEXT, null);
      var pos = 0, node;
      while ((node = walker.nextNode())) {
        var len = node.nodeValue.length;
        if (pos + len >= offset) {
          var r = document.createRange();
          r.setStart(node, Math.max(0, offset - pos));
          r.collapse(true);
          var sel = window.getSelection();
          sel.removeAllRanges();
          sel.addRange(r);
          return;
        }
        pos += len;
      }
      var r2 = document.createRange();
      r2.selectNodeContents(doc);
      r2.collapse(false);
      var s2 = window.getSelection();
      s2.removeAllRanges();
      s2.addRange(r2);
    } catch (_) {}
  }
  function seedHistory(force) {
    var doc = jdoc();
    if (!doc) return;
    var id = null;
    try { id = jn; } catch (_) {}
    if (!force && hist.id === id && hist.stack.length) return;
    hist = { id: id, stack: [doc.innerHTML], idx: 0 };
    paintUndoButtons();
  }
  function snapshot() {
    if (restoring) return;
    var doc = jdoc();
    if (!doc) return;
    var id = null;
    try { id = jn; } catch (_) {}
    if (hist.id !== id) seedHistory(true);
    var html = doc.innerHTML;
    if (hist.stack[hist.idx] === html) return;
    hist.stack = hist.stack.slice(0, hist.idx + 1);
    hist.stack.push(html);
    if (hist.stack.length > 60) hist.stack.shift();
    hist.idx = hist.stack.length - 1;
    paintUndoButtons();
  }
  function snapshotSoon() {
    clearTimeout(snapTimer);
    snapTimer = setTimeout(snapshot, 650);
  }
  function undo() {
    var doc = jdoc();
    if (!doc || hist.idx <= 0) return;
    var caret = caretOffset(doc);
    hist.idx--;
    restore(doc, hist.stack[hist.idx], caret);
    setStatus('Undone · ' + timeNow(), 'saved');
  }
  function redo() {
    var doc = jdoc();
    if (!doc || hist.idx >= hist.stack.length - 1) return;
    var caret = caretOffset(doc);
    hist.idx++;
    restore(doc, hist.stack[hist.idx], caret);
    setStatus('Redone · ' + timeNow(), 'saved');
  }
  function restore(doc, html, caret) {
    restoring = true;
    doc.innerHTML = html;
    restoring = false;
    hydrateMedia(doc);
    setCaret(doc, caret);
    saveJournal(false);
    paintUndoButtons();
  }
  function paintUndoButtons() {
    var u = $('#v23UndoBtn'), r = $('#v23RedoBtn');
    if (u) u.disabled = hist.idx <= 0;
    if (r) r.disabled = hist.idx >= hist.stack.length - 1;
  }
  function timeNow() {
    return new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  }
  function setStatus(text, cls) {
    var st = $('#thriveJournalStatus');
    if (!st) return;
    st.textContent = text;
    st.className = 'v23-jstatus ' + (cls || '');
  }
  function saveJournal(show) {
    clearTimeout(saveTimer);
    saveTimer = null;
    var n = jnote(), doc = jdoc();
    try {
      if (n && doc) {
        n.html = sanitize(doc.innerHTML);
        n.body = doc.innerText.replace(/\u00a0/g, ' ').trim();
        n.upd = todayStr();
      }
      save();
    } catch (e) { console.error('Journal save failed', e); }
    var when = timeNow();
    setStatus('Saved · ' + when, 'saved');
    var st = $('#thriveJournalStatus');
    if (st) st.title = (typeof cloudMode !== 'undefined' && cloudMode) ? 'Saved on this device · will sync to your account' : 'Saved on this device';
    if (show) say((typeof cloudMode !== 'undefined' && cloudMode) ? 'Journal saved. It will sync to your account.' : 'Journal saved on this device.');
  }
  window.thriveJournalSave = saveJournal;
  window.v23JournalSave = saveJournal;

  function saveSoon() {
    setStatus('Saving…', 'saving');
    clearTimeout(saveTimer);
    saveTimer = setTimeout(function () { saveJournal(false); snapshot(); }, 520);
    snapshotSoon();
  }

  function format(cmd, val) {
    var doc = jdoc();
    if (!doc) return;
    doc.focus();
    try { document.execCommand('styleWithCSS', false, cmd === 'foreColor' || cmd === 'hiliteColor'); } catch (_) {}
    try {
      if (cmd === 'formatBlock') document.execCommand(cmd, false, '<' + String(val || 'p').replace(/[<>]/g, '') + '>');
      else document.execCommand(cmd, false, val || '');
    } catch (e) { console.warn('Format', e); }
    snapshot();
    saveSoon();
    paintFormatState();
  }
  function insertHtml(html) {
    var doc = jdoc();
    if (!doc) return;
    doc.focus();
    try {
      var sel = window.getSelection();
      if (sel && sel.rangeCount && doc.contains(sel.anchorNode)) {
        var r = sel.getRangeAt(0);
        r.deleteContents();
        var t = document.createElement('template');
        t.innerHTML = html;
        var node = t.content.firstChild;
        if (node) {
          r.insertNode(node);
          r.setStartAfter(node);
          r.collapse(true);
          sel.removeAllRanges();
          sel.addRange(r);
        }
      } else {
        doc.insertAdjacentHTML('beforeend', html);
      }
    } catch (_) { doc.insertAdjacentHTML('beforeend', html); }
    doc.dispatchEvent(new Event('input', { bubbles: true }));
  }
  function insertText(text) {
    var doc = jdoc();
    if (!doc) return;
    doc.focus();
    try { document.execCommand('insertText', false, String(text || '')); }
    catch (_) { insertHtml(esc(text)); }
    doc.dispatchEvent(new Event('input', { bubbles: true }));
  }

  function paintFormatState() {
    var bar = $('#main .v23-jbar');
    if (!bar) return;
    var sel = document.getSelection();
    var doc = jdoc();
    var inside = sel && sel.anchorNode && doc && doc.contains(sel.anchorNode);
    bar.querySelectorAll('button[data-cmd]').forEach(function (b) {
      var c = b.getAttribute('data-cmd');
      if (['bold', 'italic', 'underline', 'strikeThrough', 'insertUnorderedList', 'insertOrderedList'].indexOf(c) === -1) return;
      var on = false;
      try { on = !!(inside && document.queryCommandState(c)); } catch (_) {}
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', on ? 'true' : 'false');
    });
  }

  function noteCard(n) {
    var preview = String(n.body || '').replace(/\s+/g, ' ').trim().slice(0, 90) || 'No words yet';
    return '<button type="button" class="v23-jcard ' + (n.id === jn ? 'on' : '') + '" onclick="window.noteOpen(\'' + esc(n.id) + '\')">' +
      '<b>' + (n.pin ? '<span class="pin">📌</span> ' : '') + esc(n.title || 'Untitled note') + '</b>' +
      '<span class="lock">' + (n.lock ? '🔒' : '') + '</span>' +
      '<span class="meta"><span>' + esc(n.date || '') + '</span><span>· ' + esc(n.category || 'Notes') + '</span>' + (n.tags && n.tags.length ? '<span>· ' + n.tags.slice(0, 2).map(esc).join(', ') + '</span>' : '') + '</span>' +
      (n.lock ? '' : '<p class="prev">' + esc(preview) + '</p>') + '</button>';
  }
  function jlistHtml() {
    var d = dbx();
    if (!d) return '';
    var q = String((typeof jq !== 'undefined' && jq) || '').toLowerCase();
    var f = (typeof jf !== 'undefined' && jf) || 'All';
    var list = (d.notes || []).filter(function (n) {
      if (f !== 'All' && n.category !== f) return false;
      if (v23PinnedOnly && !n.pin) return false;
      var hay = (n.title || '') + ' ' + (n.lock ? '' : (n.body || '')) + ' ' + ((n.tags || []).join(' '));
      return hay.toLowerCase().indexOf(q) >= 0;
    }).sort(function (a, b) {
      return (b.pin ? 1 : 0) - (a.pin ? 1 : 0) || String(b.upd || b.date || '').localeCompare(String(a.upd || a.date || ''));
    });
    var otd = !q && !v23PinnedOnly ? (d.notes || []).filter(function (n) {
      return n.date && n.date.slice(5) === todayStr().slice(5) && n.date.slice(0, 4) !== todayStr().slice(0, 4);
    }).slice(0, 2) : [];
    var otdHtml = otd.length ? '<div class="v23-otd"><b>📅 On this day</b>' + otd.map(noteCard).join('') + '</div>' : '';
    if (!list.length) {
      return otdHtml + '<div class="v23-jempty"><img src="illustrations/empty-journal.svg" alt=""><b>' + (v23PinnedOnly ? 'No pinned notes' : 'No notes here yet') + '</b><p class="small">A few honest lines are enough. Start with “Today I noticed…”.</p><button type="button" onclick="noteNew()">＋ New note</button></div>';
    }
    return otdHtml + list.map(noteCard).join('');
  }
  var v23PinnedOnly = false;
  window.v23TogglePinned = function () { v23PinnedOnly = !v23PinnedOnly; rerender('journal'); };
  function nbCoverSrc(name) { var d = dbx(); return d && d.nbCovers && d.nbCovers[name] || ''; }
  function v23Books() {
    var d = dbx(); if (!d) return [];
    if (!Array.isArray(d.nbs)) d.nbs = [];
    if (d.nbs.indexOf('Notes') < 0) d.nbs.unshift('Notes');
    if (d.nbs.indexOf('Goals') < 0) d.nbs.push('Goals');
    return d.nbs;
  }
  window.nbAdd = function () {
    var x = String(window.prompt('Name your new notebook') || '').trim().slice(0, 40);
    if (!x) return;
    var books = v23Books();
    if (books.indexOf(x) < 0) books.push(x);
    try { jf = x; } catch (_) {}
    save(); rerender('journal');
  };
  window.v23NbCover = function (name) {
    if (!name) return;
    var opts = [['empty-journal.svg', 'Journal'], ['welcome.svg', 'Calm'], ['budget-on-track.svg', 'Progress'], ['savings-goal.svg', 'Savings'], ['empty-finance.svg', 'Piggy bank']];
    v23Modal('<h3>Cover for ' + esc(name) + '</h3><p class="muted small">Pick a cover for this notebook. The notes list stays clear in light and dark themes.</p>' +
      '<div class="v23-covers">' + opts.map(function (o) {
        return '<button type="button" class="v23-cover-opt" data-n="' + esc(name) + '" data-s="illustrations/' + o[0] + '" onclick="v23SetNbCover(this.dataset.n,this.dataset.s)"><img src="illustrations/' + o[0] + '" alt=""><span>' + o[1] + '</span></button>';
      }).join('') + '</div>' +
      '<div class="actions"><button type="button" class="line" data-n="' + esc(name) + '" data-s="" onclick="v23SetNbCover(this.dataset.n,this.dataset.s)">Remove cover</button><button type="button" class="line" onclick="v23CloseModal()">Cancel</button></div>');
  };
  window.v23SetNbCover = function (name, src) {
    var d = dbx(); if (!d || !name) return;
    d.nbCovers = d.nbCovers || {};
    if (src) d.nbCovers[name] = src; else delete d.nbCovers[name];
    save(); v23CloseModal(); rerender('journal');
  };
  window.v23ToggleFocus = function (force) {
    var wrap = $('#main .v23-journal');
    if (!wrap) return;
    var on = typeof force === 'boolean' ? force : !wrap.classList.contains('v23-focus');
    if (on && !$('#thriveJournalDoc')) { say('Open a note first.'); return; }
    v23FocusOn = on;
    wrap.classList.toggle('v23-focus', on);
    document.body.classList.toggle('v23-focus-mode', on);
    var btn = $('#v23FocusBtn');
    if (btn) {
      btn.classList.toggle('on', on);
      btn.setAttribute('aria-pressed', on ? 'true' : 'false');
      var label = btn.querySelector('.fs-label');
      if (label) label.textContent = on ? 'Exit' : 'Full';
      btn.title = on ? 'Exit full-screen writing (Esc)' : 'Full-screen writing (Esc to exit)';
    }
    if (on) setTimeout(function () {
      var d = $('#thriveJournalDoc');
      if (d) { try { d.focus({ preventScroll: true }); } catch (_) { d.focus(); } }
    }, 50);
  };
  document.addEventListener('keydown', function (e) {
    if (e.key !== 'Escape') return;
    var wrap = $('#main .v23-journal.v23-focus');
    if (!wrap) return;
    if ($('#v23AaSheet.open') || $('#thriveAIWritePanel.open')) return;
    window.v23ToggleFocus(false);
  });
  window.v23AddTag = function () {
    var n = jnote();
    if (!n) return;
    var t = prompt('Tag this note (for example: work, family, idea)');
    t = String(t || '').trim().replace(/^#/, '');
    if (!t) return;
    n.tags = Array.isArray(n.tags) ? n.tags : [];
    if (n.tags.indexOf(t) < 0) n.tags.push(t.slice(0, 24));
    save();
    rerender('journal');
  };
  window.v23JList = jlistHtml;
  window.jlist = jlistHtml;

  function streak() {
    var d = dbx();
    if (!d) return 0;
    var set = {};
    (d.notes || []).forEach(function (n) { if (n.date) set[n.date] = 1; });
    var n = 0;
    for (var i = 0; i < 400; i++) {
      var k = day(-i);
      if (set[k]) n++;
      else if (i > 0) break;
    }
    return n;
  }
  function wordsToday() {
    var d = dbx(), k = todayStr(), total = 0;
    if (!d) return 0;
    (d.notes || []).forEach(function (n) {
      if (n.date !== k) return;
      var t = String((n.body || '') + ' ' + (n.body ? '' : (n.title || ''))).trim();
      if (t) total += t.split(/\s+/).length;
    });
    return total;
  }
  function wordGoal() { var d = dbx(); return Math.max(50, num(d && d.set && d.set.journalGoal) || 200); }
  function moodHtml(n) {
    var moods = ['😊', '🙂', '😐', '😔', '😤', '😴'];
    return '<span class="moods" aria-label="Mood">' + moods.map(function (m) {
      return '<button type="button" class="' + (n.mood === m ? 'on' : '') + '" onclick="v23SetMood(\'' + m + '\')" aria-label="Mood ' + m + '">' + m + '</button>';
    }).join('') + '</span>';
  }
  window.v23SetMood = function (m) {
    var n = jnote();
    if (!n) return;
    n.mood = n.mood === m ? '' : m;
    save();
    rerender('journal');
  };

  function aiPanelHtml() {
    var actions = [['continue', '✍ Continue writing'], ['improve', '✨ Improve'], ['grammar', '✓ Fix grammar'], ['shorten', 'Shorten'], ['expand', 'Expand'], ['summarise', 'Summarise'], ['keypoints', 'Key points & actions'], ['title', 'Suggest title'], ['brainstorm', 'Brainstorm'], ['reflect', 'Reflect with me']];
    return '<section id="thriveAIWritePanel" class="thrive-ai-write v23-ai-sheet v23-panel hidden">' +
      '<div class="grab"></div><div class="v23-ai-head"><h3>✦ AI writing tools</h3><button type="button" class="v23-ai-close" onclick="thriveToggleAIWrite(false)" aria-label="Close AI tools">×</button></div>' +
      '<p class="muted small" style="margin:0 0 8px">Works on selected text, or the whole note if nothing is selected.</p>' +
      '<div class="thrive-ai-actions">' + actions.map(function (a) { return '<button type="button" class="chip" onclick="thrivePreviewAI(\'' + a[0] + '\')">' + a[1] + '</button>'; }).join('') + '</div>' +
      '<div class="row thrive-ai-selects" style="margin-top:8px"><select id="thriveAiTone"><option value="">Change tone…</option><option>Friendly</option><option>Professional</option><option>Confident</option><option>Simple</option><option>Encouraging</option></select><select id="thriveAiLanguage"><option value="">Translate to…</option><option>English</option><option>Kiswahili</option><option>French</option><option>Spanish</option><option>Arabic</option></select></div>' +
      '<div class="row" style="margin-top:6px"><input id="thriveAiCustom" placeholder="Tell AI what to do…"><button type="button" onclick="thrivePreviewAI(\'custom\')">Go</button><button type="button" class="alt" onclick="v23OpenPic()">✦ Picture</button></div>' +
      '<div class="v23-pic-box" id="v23PicBox"><textarea id="v23PicPrompt" placeholder="Describe a picture for this note, e.g. a calm morning desk with coffee and a notebook."></textarea><div class="row"><button type="button" onclick="v23GeneratePic()">✦ Generate picture</button><button type="button" class="alt" onclick="v23PickImage()">Upload photo</button><button type="button" class="line" onclick="v23ClosePic()">Close</button></div><div class="v23-pic-presets">' +
      [['savings-goal.svg', 'Savings'], ['budget-on-track.svg', 'Progress'], ['empty-journal.svg', 'Journal'], ['welcome.svg', 'Calm']].map(function (p) {
        return '<button type="button" onclick="v23InsertIllustration(\'illustrations/' + p[0] + '\',\'' + p[1] + '\')"><img src="illustrations/' + p[0] + '" alt="">' + p[1] + '</button>';
      }).join('') + '</div><div id="v23PicStatus" class="muted small"></div></div>' +
      '<div id="thriveAiSuggestion" class="thrive-ai-suggestion hidden"><div class="eyebrow">SUGGESTION</div><div id="thriveAiSuggestionText"></div><div class="row"><button type="button" onclick="thriveApplyAISuggestion(\'replace\')">Replace selection</button><button type="button" class="alt" onclick="thriveApplyAISuggestion(\'insert\')">Insert below</button><button type="button" class="line" onclick="thriveApplyAISuggestion(\'copy\')">Copy</button><button type="button" class="line" onclick="thriveToggleAIWrite(false)">Dismiss</button></div></div></section>';
  }

  function journalHtml() {
    var d = dbx();
    if (!d) return '<div class="v23-journal"><p class="muted">Journal is loading…</p></div>';
    d.notes = Array.isArray(d.notes) ? d.notes : [];
    var n = jnote();
    var books = ['All'].concat(v23Books()).map(function (c) {
      var cov = c !== 'All' ? nbCoverSrc(c) : '';
      return '<button type="button" class="chip ' + (c === (typeof jf !== 'undefined' ? jf : 'All') ? 'on' : '') + '" data-c="' + esc(c) + '" onclick="jf=this.dataset.c;render(\'journal\')">' + (cov ? '<img class="nb-cover" src="' + esc(cov) + '" alt="">' : '') + esc(c) + '</button>';
    }).join('') + ((typeof jf !== 'undefined' && jf && jf !== 'All') ? '<button type="button" class="chip" data-c="' + esc(jf) + '" onclick="v23NbCover(this.dataset.c)">🖼 Cover</button>' : '') + '<button type="button" class="chip ' + (v23PinnedOnly ? 'on' : '') + '" onclick="v23TogglePinned()">📌 Pinned</button><button type="button" class="chip" onclick="nbAdd()">+ Notebook</button>';
    var w = wordsToday(), goal = wordGoal();
    var trash = (d.notesTrash || []).length;
    var list = '<aside class="v23-jnotes tj-side">' +
      '<div class="v23-jnotes-top"><h1>Journal</h1><span class="v23-jhead-actions"><button type="button" class="line" onclick="v23Tutorial(\'journal\')" aria-label="Journal tutorial" title="How the journal works">?</button><button type="button" class="v23-jnew" onclick="noteNew()">＋ New</button></span></div>' +
      '<input class="v23-jsearch" type="search" placeholder="Search notes" aria-label="Search notes" value="' + esc((typeof jq !== 'undefined' && jq) || '') + '" oninput="jq=this.value;var l=document.querySelector(\'#jl\');if(l)l.innerHTML=v23JList()">' +
      '<div class="v23-jgoal"><span><b>' + w + '</b> / ' + goal + ' words today · 🔥 ' + streak() + '-day streak</span><button type="button" class="line" onclick="v23SetWordGoal()">Goal</button></div>' +
      '<div class="v23-jchips">' + books + '</div>' +
      '<div id="jl" class="v23-jlist">' + jlistHtml() + '</div>' +
      '<div class="row" style="gap:5px"><button type="button" class="line" style="min-height:40px;flex:1" onclick="v23Templates()">Templates</button><button type="button" class="line" style="min-height:40px;flex:1" onclick="v23ToggleTrash()">🗑 Trash' + (trash ? ' (' + trash + ')' : '') + '</button></div>' +
      (typeof v23TrashOpen !== 'undefined' && v23TrashOpen ? trashHtml() : '') +
      '</aside>';
    var editor;
    if (!n) {
      editor = '<section class="v23-jeditor tj-main"><div class="v23-empty" style="margin:auto;border:0"><img class="v23-illus" src="illustrations/empty-journal.svg" alt=""><h2>Pick a note or start a new one</h2><p class="muted">Your journal stays private and searchable. Locked notes need your PIN.</p><button type="button" onclick="noteNew()">＋ New note</button></div></section>';
    } else {
      var tags = (n.tags || []).map(function (t) { return '<span class="tag">' + esc(t) + '</span>'; }).join('');
      var content = n.html ? sanitize(n.html) : esc(n.body || '').replace(/\n/g, '<br>');
      editor = '<section class="v23-jeditor tj-main"><header class="v23-jtop">' +
        '<button type="button" class="line back" onclick="if(window.v23ToggleFocus)v23ToggleFocus(false);(window.v102&&v102.closeNote?v102.closeNote():window.closeNote())" aria-label="Back to notes">←</button>' +
        '<input class="v23-jtitle" aria-label="Note title" placeholder="Name this note" value="' + esc(n.title || '') + '" oninput="thriveJournalEdit(\'title\',this.value)">' +
        '<span id="thriveJournalStatus" class="v23-jstatus saved" aria-live="polite">Saved</span>' +
        '<div class="v23-jactions"><button type="button" class="line v23-fs-btn' + (v23FocusOn ? ' on' : '') + '" id="v23FocusBtn" onclick="v23ToggleFocus()" title="Full-screen writing (Esc to exit)" aria-label="Full-screen writing" aria-pressed="' + (v23FocusOn ? 'true' : 'false') + '">⤢ <span class="fs-label">' + (v23FocusOn ? 'Exit' : 'Full') + '</span></button><button type="button" class="line" onclick="thriveJournalSave(true)" title="Save now" aria-label="Save now">💾</button><span id="tjLockSlot"></span><button type="button" class="line ' + (n.pin ? 'on' : '') + '" onclick="notePin()" title="Pin note" aria-label="Pin note">📍</button><button type="button" class="line" onclick="thriveExportJournalWord()" title="Export note" aria-label="Export note">⬇</button><button type="button" class="line" onclick="noteDel()" title="Delete note" aria-label="Delete note">🗑</button></div></header>' +
        '<div class="v23-jmeta"><span>' + esc(n.date || todayStr()) + '</span><span>· ' + esc(n.category || 'Notes') + '</span>' + moodHtml(n) + tags + '<button type="button" class="tag" style="cursor:pointer" onclick="v23AddTag()">＋ Tag</button><span id="thriveJournalWC"></span></div>' +
        '<div class="tj-col"><div id="thriveJournalEditorArea"><div class="v23-jdoc-wrap"><div id="thriveJournalDoc" class="thrive-word-page tj-page" contenteditable="true" role="textbox" aria-label="Journal document" aria-multiline="true" data-placeholder="Start writing…">' + content + '</div></div></div></div>' +
        '<div class="v23-jbar" role="toolbar" aria-label="Writing tools">' +
        '<button type="button" id="v23UndoBtn" onclick="v23Undo()" title="Undo" aria-label="Undo">↶</button>' +
        '<button type="button" id="v23RedoBtn" onclick="v23Redo()" title="Redo" aria-label="Redo">↷</button><span class="sep"></span>' +
        '<button type="button" data-cmd="bold" onclick="v23Format(\'bold\')" title="Bold" aria-label="Bold"><b>B</b></button>' +
        '<button type="button" data-cmd="italic" onclick="v23Format(\'italic\')" title="Italic" aria-label="Italic"><i>I</i></button>' +
        '<button type="button" data-cmd="insertUnorderedList" onclick="v23Format(\'insertUnorderedList\')" title="Bulleted list" aria-label="Bulleted list">• List</button>' +
        '<button type="button" onclick="v23InsertChecklist()" title="Checklist" aria-label="Checklist">☑</button>' +
        '<button type="button" onclick="v23PickImage()" title="Insert picture" aria-label="Insert picture">🖼</button>' +
        '<button type="button" id="tjVoice" onclick="thriveVoiceDictate()" title="Voice typing" aria-label="Voice typing">🎤</button>' +
        '<button type="button" id="tjAI" onclick="thriveJournalAI()" title="AI writing tools" aria-label="AI writing tools">✦ AI</button>' +
        '<button type="button" onclick="v23OpenAa()" title="Formatting" aria-label="Formatting">Aa</button>' +
        '</div>' + aiPanelHtml() + '</section>';
    }
    return '<div class="v23-journal tj-wrap ' + (n ? 'open' : '') + (v23FocusOn && n ? ' v23-focus' : '') + '" data-tv20-side="1">' + list + editor + '</div>';
  }
  try { window.journal = function () { return journalHtml(); }; } catch (_) {}
  try { journal = window.journal; } catch (_) {}

  function trashHtml() {
    var d = dbx();
    var list = (d && d.notesTrash) || [];
    if (!list.length) return '<div class="muted small" style="padding:6px">Trash is empty.</div>';
    return '<div class="v23-jlist" style="margin-top:4px">' + list.map(function (n) {
      return '<div class="v23-jcard" style="cursor:default"><b>' + esc(n.title || 'Untitled note') + '</b><span class="meta"><span>' + esc(n.date || '') + '</span><span>· deleted</span></span><div class="row" style="grid-column:1/-1;gap:5px"><button type="button" class="line" onclick="v23RestoreTrash(\'' + esc(n.id) + '\')">Restore</button><button type="button" class="line" onclick="v23PurgeTrash(\'' + esc(n.id) + '\')">Delete forever</button></div></div>';
    }).join('') + '</div>';
  }
  var v23TrashOpen = false;
  window.v23ToggleTrash = function () { v23TrashOpen = !v23TrashOpen; var l = $('#jl'); if (l) { var p = l.parentElement; if (p) p.innerHTML = '<div id="jl" class="v23-jlist">' + jlistHtml() + '</div><button type="button" class="line" onclick="v23ToggleTrash()" style="min-height:40px">🗑 Trash</button>' + (v23TrashOpen ? trashHtml() : ''); } };
  window.v23RestoreTrash = function (id) {
    var d = dbx(); if (!d) return;
    var i = (d.notesTrash || []).findIndex(function (n) { return n.id === id; });
    if (i < 0) return;
    var n = d.notesTrash.splice(i, 1)[0];
    delete n.deletedAt;
    d.notes.unshift(n);
    save(); rerender('journal'); say('Note restored.');
  };
  window.v23PurgeTrash = function (id) {
    var d = dbx(); if (!d) return;
    if (!confirm('Delete this note forever? This cannot be undone.')) return;
    d.notesTrash = (d.notesTrash || []).filter(function (n) { return n.id !== id; });
    save(); rerender('journal');
  };
  window.v23SetWordGoal = function () {
    var d = dbx(); if (!d) return;
    var v = prompt('Daily journal word goal', String(wordGoal()));
    if (v === null) return;
    var n = parseInt(v, 10);
    if (!(n > 0)) return say('Enter a number above 0.');
    d.set = d.set || {}; d.set.journalGoal = Math.min(5000, n); save(); rerender('journal');
  };

  var V23_TEMPLATES = [
    ['Daily reflection', 'Daily reflection', 'What happened today?\n\nWhat went well?\n\nWhat felt hard?\n\nOne small thing I am grateful for:\n\nTomorrow I will…'],
    ['Gratitude', 'Gratitude', 'Three things I am grateful for today:\n1. \n2. \n3. \n\nWho made today better, and why?'],
    ['Weekly review', 'Weekly review', 'This week in one sentence:\n\nWhat I finished:\n\nWhat I learned:\n\nWhat I will carry into next week:\n\nNext week’s one priority:'],
    ['Idea capture', 'Ideas', 'The idea:\n\nWhy it matters to me:\n\nSmallest first step I can take this week:\n\nWho could help?'],
    ['Hard day', 'Hard day', 'What is heavy right now?\n\nWhat is inside my control?\n\nWhat would I say to a friend feeling this?\n\nOne kind thing I can do for myself today:']
  ];
  window.v23Templates = function () {
    var rows = V23_TEMPLATES.map(function (t, i) {
      return '<button type="button" class="v23-tpl" onclick="v23UseTemplate(' + i + ')"><b>' + esc(t[0]) + '</b><small>' + esc(t[2].split('\n')[0]) + '</small></button>';
    }).join('');
    v23Modal('<h3>Start from a template</h3><p class="muted small">Pick a starting point, then make it yours.</p><div class="v23-tpls">' + rows + '</div><div class="actions"><button type="button" class="line" onclick="v23CloseModal()">Cancel</button></div>');
  };
  window.v23UseTemplate = function (i) {
    var t = V23_TEMPLATES[i]; if (!t) return;
    var d = dbx(); if (!d) return;
    var id = uidv();
    d.notes.unshift({ id: id, title: t[1], body: t[2], date: todayStr(), upd: todayStr(), category: (typeof jf !== 'undefined' && jf !== 'All') ? jf : t[1], pin: false, tags: [] });
    try { jn = id; } catch (_) {}
    save();
    v23CloseModal();
    rerender('journal');
    say('Template ready. Write below it or replace it.');
  };
  window.v23Tutorial = function (kind) {
    var finance = kind === 'finance';
    var title = finance ? 'Money in two minutes' : 'Journal in two minutes';
    var steps = finance ? [
      ['Add anything', 'Tap + Add entry. Start with amount, category and date. Everything else is under More details.'],
      ['Understand the big number', '“Left to spend” is what remains after spending and saving this month. It is not a target.'],
      ['Plan, do not guess', 'In Plan, set a monthly limit per category. Thrive shows what is left, days remaining and a safe daily amount.'],
      ['Fix mistakes safely', 'Delete an entry, goal, budget or repeating item and an Undo bar appears. Undo works for all of them.'],
      ['Savings are not spending', 'Money moved into a savings goal is treated as a transfer, so it does not inflate your spending.']
    ] : [
      ['Write without fuss', 'Tap New. The editor opens full screen on a phone. Title is optional.'],
      ['Undo really works', 'Use the toolbar arrows or Ctrl/Cmd+Z. Shift+Z redoes. Thrive keeps its own snapshots, so phone keyboards cannot break it.'],
      ['Use Aa for layout', 'Aa holds headings, fonts, sizes, colours, alignment, tables, pictures and drawing.'],
      ['Find it later', 'Search, notebooks, tags, pinned notes and “On this day” are in the notes list.'],
      ['Lock private notes', 'Tap the lock on a note. It shows only a 🔒 badge and no preview until you unlock it with your PIN.']
    ];
    var html = '<div style="display:flex;gap:12px;align-items:flex-start"><img src="illustrations/welcome.svg" alt="" style="width:88px;height:auto;flex:0 0 auto"><div><h3 style="margin:0">' + esc(title) + '</h3><p class="muted small">Five short ideas. Close this any time.</p></div></div><ol class="v23-steps">' + steps.map(function (s) { return '<li><b>' + esc(s[0]) + '</b><span>' + esc(s[1]) + '</span></li>'; }).join('') + '</ol><div class="actions"><button type="button" onclick="v23CloseModal()">Got it</button></div>';
    v23Modal(html);
  };

  window.v23Undo = undo;
  window.v23Redo = redo;
  window.v23Format = format;
  window.v23InsertChecklist = function () { insertHtml('<div>☐ </div>'); };
  window.v23JournalInsertImage = function () { window.v23PickImage(); };
  window.v23JournalInsertTable = function () {
    var cell = '<td><br></td>';
    insertHtml('<table><tbody>' + ('<tr>' + cell + cell + cell + '</tr>').repeat(3) + '</tbody></table><p><br></p>');
  };

  function bindJournal() {
    var doc = jdoc();
    if (!doc) return;
    seedHistory(false);
    hydrateMedia(doc);
    if (doc.dataset.v23Wired !== '1') {
      doc.dataset.v23Wired = '1';
      doc.addEventListener('input', function () {
        if (doc.dataset.composing === '1') return;
        saveSoon();
        var wc = $('#thriveJournalWC');
        if (wc) {
          var t = (doc.innerText || '').replace(/\u00a0/g, ' ').trim();
          var w = t ? t.split(/\s+/).length : 0;
          wc.textContent = w + ' words · ' + t.length + ' characters';
        }
      });
      doc.addEventListener('compositionstart', function () { doc.dataset.composing = '1'; });
      doc.addEventListener('compositionend', function () { doc.dataset.composing = '0'; saveSoon(); snapshotSoon(); });
      doc.addEventListener('paste', function () { setTimeout(function () { snapshot(); saveJournal(false); hydrateMedia(doc); }, 30); });
      doc.addEventListener('blur', function () { saveJournal(false); }, true);
      doc.addEventListener('keydown', function (e) {
        var mod = e.ctrlKey || e.metaKey;
        if (mod && e.key.toLowerCase() === 's') { e.preventDefault(); saveJournal(true); return; }
        if (mod && !e.altKey && e.key.toLowerCase() === 'z') {
          e.preventDefault();
          if (e.shiftKey) redo(); else undo();
          return;
        }
        if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); }
      });
    }
    var wc = $('#thriveJournalWC');
    if (wc) {
      var t = (doc.innerText || '').replace(/\u00a0/g, ' ').trim();
      wc.textContent = (t ? t.split(/\s+/).length : 0) + ' words · ' + t.length + ' characters';
    }
    var slot = $('#tjLockSlot');
    if (slot && !slot.querySelector('#tjLock') && typeof window.thriveNoteLockButton === 'function') {
      slot.appendChild(window.thriveNoteLockButton());
    }
    paintUndoButtons();
    paintFormatState();
    syncKeyboard();
  }
  function bindJournalBar() {
    var bar = $('#main .v23-jbar');
    if (!bar || bar.dataset.v23 === '1') return;
    bar.dataset.v23 = '1';
    bar.addEventListener('mousedown', function (e) { if (e.target.closest('button')) e.preventDefault(); });
    bar.addEventListener('click', function () { setTimeout(paintFormatState, 0); });
  }
  document.addEventListener('selectionchange', function () {
    if (document.activeElement && document.activeElement.id === 'thriveJournalDoc') paintFormatState();
  });

  /* Aa formatting sheet */
  function buildAa() {
    if (aaBuilt) return;
    aaBuilt = true;
    var sheet = document.createElement('section');
    sheet.id = 'v23AaSheet';
    sheet.className = 'v23-aa-sheet';
    sheet.setAttribute('role', 'dialog');
    sheet.setAttribute('aria-label', 'Text formatting');
    var styles = [['p', 'Normal'], ['h1', 'Title'], ['h2', 'Heading'], ['h3', 'Subheading'], ['blockquote', 'Quote']];
    var fonts = [['system-ui', 'Default'], ['Arial', 'Arial'], ['Georgia', 'Georgia'], ['Courier New', 'Courier']];
    var sizes = [['2', '12'], ['3', '14'], ['4', '16'], ['5', '18'], ['6', '24'], ['7', '32']];
    sheet.innerHTML = '<div class="grab"></div><div class="v23-aa-head"><h3>Aa · Text & layout</h3><button type="button" class="v23-aa-close" onclick="v23CloseAa()" aria-label="Close formatting">×</button></div>' +
      '<div class="v23-aa-group"><div class="eyebrow">STYLE</div><div class="v23-aa-grid">' + styles.map(function (s) { return '<button type="button" onclick="v23Format(\'formatBlock\',\'' + s[0] + '\');v23CloseAa()">' + s[1] + '</button>'; }).join('') + '</div></div>' +
      '<div class="v23-aa-group"><div class="eyebrow">FONT</div><div class="v23-aa-grid">' + fonts.map(function (f) { return '<button type="button" onclick="v23Format(\'fontName\',\'' + f[0] + '\');v23CloseAa()">' + f[1] + '</button>'; }).join('') + '</div></div>' +
      '<div class="v23-aa-group"><div class="eyebrow">SIZE</div><div class="v23-aa-grid">' + sizes.map(function (s) { return '<button type="button" onclick="v23Format(\'fontSize\',\'' + s[0] + '\');v23CloseAa()">' + s[1] + '</button>'; }).join('') + '</div></div>' +
      '<div class="v23-aa-group"><div class="eyebrow">COLOUR</div><div class="v23-aa-row"><input type="color" value="#18263d" aria-label="Text colour" onchange="v23Format(\'foreColor\',this.value)"><input type="color" value="#ffe58a" aria-label="Highlight colour" onchange="v23Format(\'hiliteColor\',this.value)"></div></div>' +
      '<div class="v23-aa-group"><div class="eyebrow">ALIGN</div><div class="v23-aa-grid"><button type="button" onclick="v23Format(\'justifyLeft\')">Left</button><button type="button" onclick="v23Format(\'justifyCenter\')">Centre</button><button type="button" onclick="v23Format(\'justifyRight\')">Right</button><button type="button" onclick="v23Format(\'justifyFull\')">Justify</button></div></div>' +
      '<div class="v23-aa-group"><div class="eyebrow">LISTS & INSERT</div><div class="v23-aa-grid"><button type="button" onclick="v23Format(\'insertUnorderedList\')">• Bullets</button><button type="button" onclick="v23Format(\'insertOrderedList\')">1. Numbers</button><button type="button" onclick="v23InsertChecklist()">☑ Checklist</button><button type="button" onclick="v23JournalInsertTable()">▦ Table</button><button type="button" onclick="thriveInsertLink()">🔗 Link</button><button type="button" onclick="v23Format(\'insertHorizontalRule\')">— Divider</button><button type="button" onclick="v23PickImage()">🖼 Picture</button><button type="button" onclick="thriveJournalDraw()">✍ Draw</button></div></div>';
    document.body.appendChild(sheet);
  }
  window.v23OpenAa = function () {
    buildAa();
    var s = $('#v23AaSheet');
    if (!s) return;
    syncKeyboard();
    s.classList.add('open');
    keepCaretVisible(true);
  };
  window.v23CloseAa = function () { var s = $('#v23AaSheet'); if (s) s.classList.remove('open'); };
  document.addEventListener('click', function (e) {
    var s = $('#v23AaSheet');
    if (s && s.classList.contains('open') && !e.target.closest('#v23AaSheet') && !e.target.closest('[onclick*="v23OpenAa"]')) s.classList.remove('open');
  }, true);

  /* AI sheet open/close */
  function bindAi() {
    var prev = window.thriveToggleAIWrite;
    if (typeof prev !== 'function' || prev.__v23) return;
    var wrapped = function (force) {
      var out = prev.apply(this, arguments);
      var p = $('#thriveAIWritePanel');
      if (p) {
        var open = !p.classList.contains('hidden');
        p.classList.toggle('open', open);
        if (open) { syncKeyboard(); keepCaretVisible(true); }
      }
      return out;
    };
    wrapped.__v23 = true;
    window.thriveToggleAIWrite = wrapped;
  }
  window.v23OpenPic = function () {
    var box = $('#v23PicBox');
    if (box) box.classList.toggle('open');
  };
  window.v23ClosePic = function () { var b = $('#v23PicBox'); if (b) b.classList.remove('open'); };
  window.v23InsertIllustration = function (src, alt) {
    insertHtml('<img src="' + esc(src) + '" alt="' + esc(alt || 'Illustration') + '">');
    say('Illustration added.');
  };
  window.v23PickImage = function () {
    var inp = Object.assign(document.createElement('input'), { type: 'file', accept: 'image/png,image/jpeg,image/gif,image/webp' });
    inp.onchange = function () {
      var f = inp.files && inp.files[0];
      if (!f) return;
      window.v23InsertPicture(f);
    };
    inp.click();
  };
  window.v23InsertPicture = function (fileOrUrl, alt) {
    var status = $('#v23PicStatus');
    if (status) status.textContent = 'Preparing picture…';
    compressImage(fileOrUrl, 1280).then(function (blob) {
      return putMedia(blob).then(function (id) {
        insertHtml('<img data-media="' + id + '" alt="' + esc(alt || 'Journal picture') + '">');
        hydrateMedia(jdoc());
        if (status) status.textContent = 'Picture added and stored on this device.';
        say('Picture added.');
      });
    }).catch(function (e) { console.error(e); if (status) status.textContent = e.message || 'Could not add the picture.'; say(e.message || 'Could not add the picture.'); });
  };

  function geminiKey() {
    try {
      var k = localStorage.getItem('thrive_ai_key_gemini');
      if (k) return String(k).replace(/\s+/g, '');
      if (typeof aiKey === 'function') return String(aiKey() || '').replace(/\s+/g, '');
    } catch (_) {}
    return '';
  }
  window.v23GeneratePic = async function () {
    var promptEl = $('#v23PicPrompt');
    var status = $('#v23PicStatus');
    var prompt = promptEl ? promptEl.value.trim() : '';
    if (!prompt) {
      var n = jnote();
      prompt = n ? ('A calm, hopeful illustration for this journal entry: ' + ((n.title || '') + ' ' + (n.body || '')).slice(0, 600)) : '';
    }
    if (!prompt) { if (status) status.textContent = 'Describe the picture first.'; return; }
    var key = geminiKey();
    if (!key) { if (status) status.textContent = 'Add your Gemini key in Settings → AI assistant to generate pictures, or choose a preset illustration below.'; return; }
    if (status) status.textContent = 'Generating picture…';
    var models = ['gemini-2.5-flash-image', 'gemini-3.1-flash-image', 'gemini-2.5-flash-image-preview'];
    var lastErr = '';
    for (var i = 0; i < models.length; i++) {
      try {
        var res = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + models[i] + ':generateContent?key=' + encodeURIComponent(key), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ contents: [{ parts: [{ text: prompt }] }], generationConfig: { responseModalities: ['TEXT', 'IMAGE'] } })
        });
        var data = await res.json().catch(function () { return {}; });
        if (!res.ok) { lastErr = (data && data.error && data.error.message) || ('Image model returned ' + res.status + '.'); continue; }
        var parts = (data.candidates && data.candidates[0] && data.candidates[0].content && data.candidates[0].content.parts) || [];
        var inline = parts.map(function (p) { return p.inlineData || p.inline_data; }).filter(Boolean)[0];
        if (!inline || !inline.data) { lastErr = 'The model returned no image. It may not support image output with this key.'; continue; }
        var url = 'data:' + (inline.mimeType || inline.mime_type || 'image/png') + ';base64,' + inline.data;
        await window.v23InsertPicture(url, 'AI picture');
        if (status) status.textContent = 'Picture generated and stored on this device.';
        return;
      } catch (e) { lastErr = e.message || String(e); }
    }
    if (status) status.textContent = 'Could not generate a picture: ' + (lastErr || 'try a preset illustration below.') + ' You can still choose a preset below.';
  };

  /* Keep fixed sheets above the keyboard without covering the caret. */
  function syncKeyboard() {
    try {
      var vv = window.visualViewport;
      var kb = vv ? Math.max(0, window.innerHeight - vv.height - (vv.offsetTop || 0)) : 0;
      document.documentElement.style.setProperty('--v23-kb', Math.round(kb) + 'px');
    } catch (_) {}
  }
  function keepCaretVisible(high) {
    var doc = jdoc();
    if (!doc) return;
    try {
      var sel = window.getSelection();
      if (!sel || !sel.rangeCount) return;
      var r = sel.getRangeAt(0).cloneRange();
      var rect = r.getBoundingClientRect();
      var dr = doc.getBoundingClientRect();
      var limit = high ? Math.round(dr.height * 0.35) : 110;
      if (rect.bottom > dr.top + doc.clientHeight - 130) {
        doc.scrollTop += Math.min(280, rect.bottom - (dr.top + doc.clientHeight - 150));
      }
      if (high && rect.top > dr.top + limit) {
        doc.scrollTop += rect.top - (dr.top + limit);
      } else if (rect.top < dr.top + 30) {
        doc.scrollTop -= Math.min(220, dr.top + 40 - rect.top);
      }
      var vv = window.visualViewport;
      var top = vv ? vv.offsetTop : 0;
      var bottom = vv ? vv.offsetTop + vv.height : window.innerHeight;
      var sheet = document.querySelector('.v23-aa-sheet.open, .v23-ai-sheet.open, #thriveAIWritePanel.open');
      var sheetTop = sheet ? sheet.getBoundingClientRect().top : bottom;
      if (sheet && rect.bottom > sheetTop - 18) {
        var room = Math.min(420, rect.bottom - sheetTop + 34);
        doc.scrollTop += room;
        try { doc.scrollIntoView({ block: 'nearest' }); } catch (_) {}
      }
      if (rect.bottom > bottom - 90) window.scrollBy(0, Math.min(220, rect.bottom - bottom + 110));
      else if (rect.top < top + 80) window.scrollBy(0, Math.max(-220, rect.top - top - 100));
    } catch (_) {}
  }
  if (window.visualViewport) {
    window.visualViewport.addEventListener('resize', syncKeyboard);
    window.visualViewport.addEventListener('scroll', syncKeyboard);
  }
  window.addEventListener('resize', syncKeyboard);

  /* ============================================================
     5. Finance
     ============================================================ */
  var v23AddOpen = false;
  var v23FilterType = 'All';
  var v23FilterCat = 'All';
  var v23FilterAcct = 'All';

  /* The finance engine lives inside the v11 closure, so the newer layer reaches
     its tab, month, edit target and form state through this small bridge. */
  function finBridge() { return window.ThriveFin || null; }
  function finTabGet() { var b = finBridge(); return b ? b.tab : 'over'; }
  function finTabSet(v) { var b = finBridge(); if (b) b.tab = v; }
  function finMonthGet() { var b = finBridge(); return b && b.month ? b.month : todayStr().slice(0, 7); }
  function finMonthSet(v) { var b = finBridge(); if (b && v) b.month = v; }
  function finEditGet() { var b = finBridge(); return b ? b.edit : null; }
  function finEditSet(v) { var b = finBridge(); if (b) b.edit = v; }
  function finForm() { var b = finBridge(); return (b && b.form) || {}; }
  function finCats(type) { var b = finBridge(); try { return b ? b.cats(type) : []; } catch (_) { return []; } }
  function finAccts() { var b = finBridge(); try { return b ? b.accts() : []; } catch (_) { return []; } }
  function finFreq() { var b = finBridge(); return (b && b.freq) || {}; }
  function finGoalName(id) { var b = finBridge(); try { return b ? b.goalName(id) : ''; } catch (_) { return ''; } }

  function ensureMoney() {
    var d = dbx();
    if (!d) return;
    d.finance = Array.isArray(d.finance) ? d.finance : [];
    d.sg = Array.isArray(d.sg) ? d.sg : [];
    d.finRec = Array.isArray(d.finRec) ? d.finRec : [];
    d.bud = d.bud && typeof d.bud === 'object' ? d.bud : {};
    d.budMeta = d.budMeta && typeof d.budMeta === 'object' ? d.budMeta : {};
    d.set = d.set && typeof d.set === 'object' ? d.set : {};
    d.accounts = Array.isArray(d.accounts) ? d.accounts : [];
    if (!d.accounts.length) {
      d.accounts = [
        { id: 'acct-mpesa', name: 'M-Pesa', kind: 'Mobile money', opening: 0 },
        { id: 'acct-cash', name: 'Cash', kind: 'Cash', opening: 0 },
        { id: 'acct-bank', name: 'Bank', kind: 'Bank', opening: 0 }
      ];
    }
    try { if (typeof migrate === 'function') migrate(); } catch (_) {}
  }
  function budBase(c) {
    var d = dbx();
    var v = d && d.bud ? d.bud[c] : 0;
    return typeof v === 'object' && v ? num(v.limit) : num(v);
  }
  function budMeta(c) { var d = dbx(); return (d && d.budMeta && d.budMeta[c]) || {}; }
  function prevMonth(m) {
    var y = +m.slice(0, 4), mm = +m.slice(5, 7) - 1;
    if (mm < 1) { mm = 12; y--; }
    return y + '-' + String(mm).padStart(2, '0');
  }
  function budCarry(c) {
    var m = finMonthGet();
    if (!budMeta(c).rollover) return 0;
    var base = budBase(c);
    if (!(base > 0)) return 0;
    var spentPrev = (dbx().finance || []).filter(function (x) {
      return x.type === 'Expense' && x.cat === c && String(x.date || '').slice(0, 7) === prevMonth(m);
    }).reduce(function (s, x) { return s + num(x.amount); }, 0);
    return Math.max(0, base - spentPrev);
  }
  function budLimit(c) { return budBase(c) + budCarry(c); }
  function catSpent(c, m) {
    m = m || (finMonthGet());
    return (dbx().finance || []).filter(function (x) { return x.type === 'Expense' && x.cat === c && String(x.date || '').slice(0, 7) === m; }).reduce(function (s, x) { return s + num(x.amount); }, 0);
  }
  function monthName(m) { try { return new Date(m + '-01T12:00').toLocaleDateString(undefined, { month: 'short', year: 'numeric' }); } catch (_) { return m; } }
  function dayLabel(d) {
    if (d === todayStr()) return 'Today';
    if (d === day(-1)) return 'Yesterday';
    try { return new Date(d + 'T12:00').toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' }); } catch (_) { return d; }
  }
  function goalSaved(g) {
    return (dbx().finance || []).filter(function (x) { return x.goal === g.id; }).reduce(function (s, x) { return s + num(x.amount); }, 0);
  }
  function accountBalance(name) {
    var d = dbx();
    var a = (d.accounts || []).filter(function (x) { return x.name === name; })[0];
    var bal = a ? num(a.opening) : 0;
    (d.finance || []).forEach(function (x) {
      var amt = num(x.amount);
      if (x.type === 'Transfer') {
        if (x.from === name) bal -= amt;
        if (x.to === name) bal += amt;
        return;
      }
      if (x.acct !== name) return;
      if (x.type === 'Income') bal += amt; else bal -= amt;
    });
    return bal;
  }
  function emptyIll(src, title, text, btn) {
    return '<div class="v23-empty"><img src="' + src + '" alt=""><b>' + esc(title) + '</b><p class="small">' + esc(text || '') + '</p>' + (btn || '') + '</div>';
  }
  function donut(cats) {
    var entries = Object.keys(cats).map(function (c) { return [c, cats[c]]; }).filter(function (x) { return x[1] > 0; }).sort(function (a, b) { return b[1] - a[1]; });
    var total = entries.reduce(function (s, x) { return s + x[1]; }, 0);
    if (!total) return emptyIll('illustrations/empty-finance.svg', 'No spending yet', 'Add an expense and you will see where your money goes.', '<button type="button" onclick="v23OpenAdd()">Add an expense</button>');
    var colors = ['#3569e8', '#087f8c', '#c2410c', '#7c3aed', '#187451', '#b7791f', '#db2777', '#0e7490'];
    var r = 54, C = 2 * Math.PI * r, off = 0;
    var segs = entries.map(function (x, i) {
      var frac = x[1] / total, len = frac * C;
      var s = '<circle r="' + r + '" cx="70" cy="70" fill="none" stroke="' + colors[i % colors.length] + '" stroke-width="24" stroke-dasharray="' + len + ' ' + (C - len) + '" stroke-dashoffset="' + (-off) + '" transform="rotate(-90 70 70)" style="cursor:pointer" onclick="v23CatDetail(\'' + esc(x[0]).replace(/'/g, '&#39;') + '\')"><title>' + esc(x[0]) + ': ' + money(x[1]) + '</title></circle>';
      off += len;
      return s;
    }).join('');
    var legend = entries.slice(0, 6).map(function (x, i) {
      return '<button type="button" onclick="v23CatDetail(\'' + esc(x[0]).replace(/'/g, '&#39;') + '\')"><span><i style="background:' + colors[i % colors.length] + '"></i>' + esc(x[0]) + '</span><b>' + cash(x[1]) + '</b></button>';
    }).join('');
    return '<div class="v23-donut"><svg viewBox="0 0 140 140" role="img" aria-label="Spending by category">' + segs + '<text x="70" y="68" text-anchor="middle" font-size="10" fill="var(--muted)">SPENT</text><text x="70" y="84" text-anchor="middle" font-size="12" font-weight="800" fill="var(--ink)">' + cash(total) + '</text></svg><div class="legend">' + legend + '</div></div>';
  }
  function categoryRows(cats, exp) {
    var entries = Object.keys(cats).sort(function (a, b) { return cats[b] - cats[a]; });
    if (!entries.length) return emptyIll('illustrations/empty-finance.svg', 'No spending recorded', 'Expenses you add this month will be grouped here.', '<button type="button" onclick="v23OpenAdd()">Add an expense</button>');
    var colors = ['#3569e8', '#087f8c', '#c2410c', '#7c3aed', '#187451', '#b7791f', '#db2777', '#0e7490'];
    return entries.map(function (c, i) {
      return '<div class="v23-catrow" onclick="v23CatDetail(\'' + esc(c).replace(/'/g, '&#39;') + '\')"><b>' + esc(c) + '</b><span>' + cash(cats[c]) + ' <span class="muted small">' + (exp ? Math.round(cats[c] / exp * 100) : 0) + '%</span></span><div class="bar"><i style="width:' + (exp ? Math.min(100, cats[c] / exp * 100) : 0) + '%;background:' + colors[i % colors.length] + '"></i></div></div>';
    }).join('');
  }
  function budgetRows(cats) {
    var d = dbx();
    var list = Object.keys(d.bud || {}).filter(function (c) { return budLimit(c) > 0; }).map(function (c) {
      var base = budBase(c), carry = budCarry(c), limit = base + carry, spent = cats[c] || 0, pct = limit ? spent / limit * 100 : 0;
      return { c: c, base: base, carry: carry, limit: limit, spent: spent, pct: pct, left: limit - spent };
    }).sort(function (a, b) { return b.pct - a.pct; });
    if (!list.length) return emptyIll('illustrations/budget-on-track.svg', 'No budgets yet', 'Set a monthly limit and Thrive shows what is left and what is safe to spend each day.', '<button type="button" onclick="document.getElementById(\'bc\')?.focus()">Set a budget</button>');
    var date = new Date();
    var daysLeft = Math.max(1, new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate() - date.getDate() + 1);
    return list.map(function (x) {
      var color = x.pct > 100 ? '#c2410c' : x.pct >= 80 ? '#b7791f' : '#187451';
      var C = 113, off = C * (1 - Math.min(1, x.pct / 100));
      var perDay = x.left > 0 ? x.left / daysLeft : 0;
      return '<div class="v23-bud"><div class="v23-bud-head"><svg class="ring" viewBox="0 0 46 46"><circle class="track" cx="23" cy="23" r="18"/><circle cx="23" cy="23" r="18" stroke="' + color + '" stroke-dasharray="' + C + '" stroke-dashoffset="' + off + '" transform="rotate(-90 23 23)" stroke-linecap="round"/></svg><div class="txt"><b>' + esc(x.c) + '</b><small>' + cash(x.spent) + ' of ' + cash(x.limit) + ' · ' + Math.round(x.pct) + '%' + (x.carry > 0 ? ' · ' + cash(x.carry) + ' carried from ' + esc(monthName(prevMonth(fm))) : '') + '</small></div></div><div class="foot"><span>' + (x.left >= 0 ? cash(x.left) + ' left · about ' + cash(perDay) + '/day for ' + daysLeft + ' days' : cash(Math.abs(x.left)) + ' over budget') + '</span><label><input type="checkbox" ' + (budMeta(x.c).rollover ? 'checked' : '') + ' onchange="v23BudRollover(\'' + esc(x.c).replace(/'/g, '&#39;') + '\',this.checked)"> Carry over</label><button type="button" class="line" style="min-height:32px;padding:0 8px" onclick="v23BudRemove(\'' + esc(x.c).replace(/'/g, '&#39;') + '\')">Remove</button></div></div>';
    }).join('');
  }
  function goalsHtml(sg) {
    if (!sg.length) return emptyIll('illustrations/savings-goal.svg', 'No savings goals yet', 'Create a goal, then move money into it. Savings are treated as a transfer, not spending.', '<button type="button" onclick="document.getElementById(\'gn\')?.focus()">Create a goal</button>');
    return sg.map(function (g) {
      var v = goalSaved(g), pct = g.n ? Math.min(100, v / g.n * 100) : 0, rem = Math.max(0, num(g.n) - v), done = v >= num(g.n);
      var by = '';
      if (g.by && !done) {
        var days = Math.round((new Date(g.by + 'T12:00') - new Date(todayStr() + 'T12:00')) / 864e5);
        by = days < 0 ? '<span class="tag over">Target date passed</span>' : 'Save about <b>' + cash(rem / Math.max(1, days / 30.4)) + '</b>/month to finish by ' + esc(g.by) + '.';
      }
      var cover = g.cover || 'illustrations/savings-goal.svg';
      return '<div class="v23-goal"><img class="cover" src="' + esc(cover) + '" alt=""><div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap"><b>' + (done ? '🎉 ' : '') + esc(g.t) + '</b><span class="small muted">' + cash(v) + ' of ' + cash(g.n) + ' · ' + Math.round(pct) + '%</span></div><div class="bar"><i style="width:' + pct + '%"></i></div><div class="small muted">' + (done ? 'Goal reached!' : cash(rem) + ' to go. ') + by + '</div><div class="row"><input id="ga-' + esc(g.id) + '" inputmode="decimal" placeholder="Add money" onkeydown="if(event.key===\'Enter\')finGoalAdd(\'' + esc(g.id) + '\')"><button type="button" class="alt" onclick="finGoalAdd(\'' + esc(g.id) + '\')">Add</button><button type="button" class="line" onclick="finGoalEdit(\'' + esc(g.id) + '\')">Edit</button><button type="button" class="line" onclick="sgDel(\'' + esc(g.id) + '\')" aria-label="Delete goal">×</button></div></div>';
    }).join('');
  }
  function recurringHtml(R) {
    if (!R.length) return '<div class="v23-empty">No repeating entries yet. Use “Repeat” when saving rent, salary, airtime or subscriptions.</div>';
    return R.map(function (r) {
      return '<div class="v23-acct"><div class="line"><b>' + esc(r.description || r.cat || r.type) + '</b><span>' + cash(r.amount) + '</span></div><small>' + esc(r.type) + ' · ' + esc((typeof FREQ !== 'undefined' && FREQ[r.freq]) || r.freq) + ' · ' + (r.paused ? 'Paused' : 'next ' + esc(typeof nextDue === 'function' ? nextDue(r) || '' : '')) + '</small><div class="row" style="gap:5px;margin-top:4px"><button type="button" class="line" style="min-height:34px;padding:0 9px" onclick="finRecToggle(\'' + esc(r.id) + '\')">' + (r.paused ? 'Resume' : 'Pause') + '</button><button type="button" class="line" style="min-height:34px;padding:0 9px" onclick="finRecDel(\'' + esc(r.id) + '\')">Delete</button></div></div>';
    }).join('');
  }
  function accountsHtml() {
    var d = dbx();
    return (d.accounts || []).map(function (a) {
      return '<div class="v23-acct"><div class="line"><b>' + esc(a.name) + '</b><span>' + cash(accountBalance(a.name)) + '</span></div><small>' + esc(a.kind || 'Account') + ' · opening ' + cash(a.opening) + '</small></div>';
    }).join('') + '<details style="margin-top:8px"><summary style="cursor:pointer;font-weight:750;min-height:34px">＋ Add account</summary><div class="fields" style="display:grid;gap:6px;margin-top:6px"><input id="v23AcctName" placeholder="Account name, e.g. Equity Bank"><input id="v23AcctKind" placeholder="Type, e.g. Bank"><input id="v23AcctOpening" inputmode="decimal" placeholder="Opening balance"><button type="button" onclick="v23AddAccount()">Add account</button></div></details>';
  }
  function transferHtml() {
    var d = dbx();
    var opts = (d.accounts || []).map(function (a) { return '<option>' + esc(a.name) + '</option>'; }).join('');
    return '<form id="v23Transfer" onsubmit="event.preventDefault();v23Transfer()"><div class="v23-transfer"><select id="v23From" aria-label="From account">' + opts + '</select><select id="v23To" aria-label="To account">' + opts + '</select><input id="v23Amt" inputmode="decimal" placeholder="Amount" aria-label="Transfer amount"><input id="v23TDate" type="date" value="' + todayStr() + '" aria-label="Transfer date"><button type="submit">Move money between accounts</button></div></form>';
  }
  function compareHtml() {
    var m = finMonthGet();
    var prev = prevMonth(m);
    var all = dbx().finance || [];
    var row = function (label, cur, old) {
      var diff = cur - old;
      return '<div class="line"><span>' + label + '</span><span><b>' + cash(cur) + '</b> <span class="muted small">' + (diff >= 0 ? '+' : '') + cash(diff) + ' vs ' + esc(monthName(prev)) + '</span></span></div>';
    };
    var f = function (rows, t) { return rows.filter(function (x) { return x.type === t; }).reduce(function (s, x) { return s + num(x.amount); }, 0); };
    var cur = all.filter(function (x) { return String(x.date || '').slice(0, 7) === m; });
    var old = all.filter(function (x) { return String(x.date || '').slice(0, 7) === prev; });
    return '<div class="v23-compare">' + row('Earned', f(cur, 'Income'), f(old, 'Income')) + row('Spent', f(cur, 'Expense'), f(old, 'Expense')) + row('Saved', f(cur, 'Savings'), f(old, 'Savings')) + '</div>';
  }
  function addFormHtml() {
    var d = dbx();
    var form = finForm();
    var type = form.type || 'Expense';
    var editing = !!finEditGet();
    var seg = (typeof FT !== 'undefined' ? FT : ['Income', 'Expense', 'Savings', 'Debt payment']).map(function (t) {
      return '<button type="button" data-t="' + t + '" class="' + (type === t ? 'on' : '') + '" onclick="finType(\'' + t + '\')">' + t + '</button>';
    }).join('');
    var cats = finCats(type);
    var accs = finAccts();
    var chips = cats.map(function (c) {
      var on = form.cat === c;
      return '<button type="button" class="' + (on ? 'on' : '') + '" data-v="' + esc(c) + '" onclick="finPick(\'c\',this.dataset.v)">' + esc(c) + '</button>';
    }).join('');
    var achips = accs.map(function (c) {
      var on = form.acct === c;
      return '<button type="button" class="' + (on ? 'on' : '') + '" data-v="' + esc(c) + '" onclick="finPick(\'x\',this.dataset.v)">' + esc(c) + '</button>';
    }).join('');
    var goals = (d.sg || []).map(function (g) { return '<option value="' + esc(g.id) + '">' + esc(g.t) + '</option>'; }).join('');
    return '<section class="v23-card v23-addform" id="v23AddCard"><div style="display:flex;justify-content:space-between;gap:8px;align-items:center"><h3 style="margin:0">' + (editing ? 'Edit entry' : 'Add money') + '</h3><button type="button" class="line" onclick="v23CloseAdd()">Close</button></div>' +
      '<div class="seg" id="fseg">' + seg + '</div>' +
      '<div class="first"><label class="small muted" for="fa">Amount (' + esc((d.profile && d.profile.currency) || 'KES') + ')</label><input id="fa" class="amt" inputmode="decimal" autocomplete="off" placeholder="0" onkeydown="finKey(event)"><div class="qc">' + [100, 500, 1000, 5000].map(function (n) { return '<button type="button" onclick="finAmt(' + n + ')">+' + n + '</button>'; }).join('') + '</div></div>' +
      '<div><label class="small muted" for="fc">Category</label><div class="qc" id="fchips">' + chips + '</div><input id="fc" placeholder="Or type your own" value="' + esc(form.cat || '') + '" oninput="finChips()" onkeydown="finKey(event)"></div>' +
      '<div><label class="small muted" for="fd">Date</label><input id="fd" type="date" value="' + todayStr() + '"><div class="qc" style="margin-top:5px"><button type="button" onclick="finDate(0)">Today</button><button type="button" onclick="finDate(-1)">Yesterday</button></div></div>' +
      '<details id="v23More" ' + (editing ? 'open' : '') + '><summary>More details</summary><div style="display:grid;gap:7px;padding-top:6px"><div><label class="small muted" for="fx">Paid with / account</label><div class="qc" id="fachips">' + achips + '</div><input id="fx" placeholder="M-Pesa, Cash…" value="' + esc(form.acct || '') + '" oninput="finChips()" onkeydown="finKey(event)"></div><div id="fgwrap" style="display:' + (type === 'Savings' ? 'grid' : 'none') + ';gap:4px"><label class="small muted" for="fg">Savings goal</label><select id="fg"><option value="">No goal (general savings)</option>' + goals + '</select></div><div><label class="small muted" for="fn">Description</label><input id="fn" placeholder="What was it for?" onkeydown="finKey(event)"></div><div><label class="small muted" for="fr">Repeat</label><select id="fr"><option value="">Does not repeat</option>' + Object.keys(finFreq()).map(function (k) { return '<option value="' + k + '">' + finFreq()[k] + '</option>'; }).join('') + '</select></div><div><label class="small muted" for="fo">Note (optional)</label><input id="fo" onkeydown="finKey(event)"></div></div></details>' +
      '<div class="row"><button type="button" onclick="finSave()">' + (editing ? 'Update entry' : 'Save entry') + '</button>' + (editing ? '<button type="button" class="line" onclick="finCancel()">Cancel</button>' : '<button type="button" class="alt" onclick="finSave(true)">Save &amp; add another</button>') + '</div></section>';
  }
  function entryHtml(x) {
    var icon = x.type === 'Income' ? '⬇' : x.type === 'Savings' ? '🐷' : x.type === 'Transfer' ? '⇄' : x.type === 'Debt payment' ? '💳' : '⬆';
    var sign = x.type === 'Income' ? '+' : x.type === 'Savings' || x.type === 'Transfer' ? '→' : '−';
    var label = x.description || x.cat || (x.type === 'Transfer' ? 'Transfer' : 'Entry');
    var meta = x.type === 'Transfer' ? (x.from || '?') + ' → ' + (x.to || '?') : [x.type, x.cat, x.acct, x.goal ? '🎯 ' + finGoalName(x.goal) : '', x.rid ? '🔁 repeats' : ''].filter(Boolean).join(' · ');
    return '<div class="v23-entry" data-id="' + esc(x.id) + '"><div class="ic" aria-hidden="true">' + icon + '</div><div class="body" role="button" tabindex="0" onclick="v23ToggleMore(this)" onkeydown="if(event.key===\'Enter\'||event.key===\' \'){event.preventDefault();v23ToggleMore(this)}"><b>' + esc(label) + '</b><small>' + esc(x.date) + ' · ' + esc(meta) + '</small></div><div class="amt ' + (x.type === 'Income' ? 'in' : 'out') + '">' + sign + cash(x.amount) + '</div><div class="more"><button type="button" class="line" onclick="v23ToggleMore(this)">Less details</button>' + (x.type !== 'Transfer' ? '<button type="button" class="line" onclick="finEdit(\'' + esc(x.id) + '\')">Edit</button>' : '') + '<button type="button" class="line" onclick="finDup(\'' + esc(x.id) + '\')">Copy</button><button type="button" class="line" onclick="finMakeRec(\'' + esc(x.id) + '\')">Repeat</button><button type="button" class="line" onclick="finDel(\'' + esc(x.id) + '\')">Delete</button></div><div class="swipe"><button type="button" class="line" onclick="finEdit(\'' + esc(x.id) + '\')">Edit</button><button type="button" class="line" onclick="finDel(\'' + esc(x.id) + '\')">Delete</button></div></div>';
  }
  window.v23ToggleMore = function (btn) {
    var row = btn.closest('.v23-entry');
    if (row) row.classList.toggle('moreopen');
  };
  function flistHtml() {
    var d = dbx();
    var q = String((typeof fq !== 'undefined' && fq) || '').toLowerCase();
    var m = finMonthGet();
    var rows = (d.finance || []).filter(function (x) {
      if (String(x.date || '').slice(0, 7) !== m) return false;
      if (v23FilterType !== 'All' && x.type !== v23FilterType) return false;
      if (v23FilterCat !== 'All' && x.cat !== v23FilterCat) return false;
      if (v23FilterAcct !== 'All' && x.acct !== v23FilterAcct && x.from !== v23FilterAcct && x.to !== v23FilterAcct) return false;
      return ((x.description || '') + ' ' + (x.cat || '') + ' ' + (x.acct || '') + ' ' + (x.note || '')).toLowerCase().indexOf(q) >= 0;
    }).sort(function (a, b) { return String(b.date).localeCompare(String(a.date)); });
    if (!rows.length) return emptyIll('illustrations/empty-finance.svg', q ? 'No matches' : 'No entries this month', q ? 'Try a different word.' : 'Add income, spending or savings and it will appear here.', '<button type="button" onclick="v23OpenAdd()">Add an entry</button>');
    var html = '', last = '';
    rows.forEach(function (x) {
      if (x.date !== last) { last = x.date; html += '<div class="dayhead" style="grid-column:1/-1">' + esc(dayLabel(x.date)) + '</div>'; }
      html += entryHtml(x);
    });
    return html;
  }
  window.v23Flist = flistHtml;
  window.v23SetFilter = function (k, v) {
    if (k === 'type') v23FilterType = v;
    if (k === 'cat') v23FilterCat = v;
    if (k === 'acct') v23FilterAcct = v;
    rerender('finance');
  };
  window.v23CatDetail = function (cat) {
    var d = dbx();
    var m = finMonthGet();
    var rows = (d.finance || []).filter(function (x) { return x.type === 'Expense' && x.cat === cat && String(x.date || '').slice(0, 7) === m; });
    var total = rows.reduce(function (s, x) { return s + num(x.amount); }, 0);
    var html = '<h3>' + esc(cat) + '</h3><p class="muted small">' + cash(total) + ' this month across ' + rows.length + ' entr' + (rows.length === 1 ? 'y' : 'ies') + '.</p><div class="v23-jlist">' + rows.map(function (x) { return '<div class="v23-acct"><div class="line"><b>' + esc(x.description || x.cat) + '</b><span>' + cash(x.amount) + '</span></div><small>' + esc(x.date) + ' · ' + esc(x.acct || 'No account') + '</small></div>'; }).join('') + '</div><div class="actions"><button type="button" onclick="v23CloseModal()">Close</button></div>';
    v23Modal(html);
  };
  function v23Modal(html) {
    var old = $('#v23Modal'); if (old) old.remove();
    var box = document.createElement('div');
    box.id = 'v23Modal';
    box.className = 'v23-modal';
    box.innerHTML = '<div class="v23-modal-card">' + html + '</div>';
    box.addEventListener('click', function (e) { if (e.target === box) box.remove(); });
    document.body.appendChild(box);
    return box;
  }
  window.v23Modal = v23Modal;
  window.v23CloseModal = function () { var m = $('#v23Modal'); if (m) m.remove(); };

  window.v23Finance = function () {
    ensureMoney();
    if (finEditGet()) v23AddOpen = true;
    var tabNow = finTabGet();
    if (['over', 'list', 'plan'].indexOf(tabNow) === -1) {
      tabNow = (tabNow === 'bud' || tabNow === 'goals') ? 'plan' : (tabNow === 'add' ? 'list' : 'over');
      finTabSet(tabNow);
    }
    var d = dbx();
    var m = finMonthGet();
    var all = d.finance || [];
    var rows = all.filter(function (x) { return String(x.date || '').slice(0, 7) === m; });
    var f = function (t) { return rows.filter(function (x) { return x.type === t; }).reduce(function (s, x) { return s + num(x.amount); }, 0); };
    var inc = f('Income'), exp = f('Expense'), sav = f('Savings'), dbt = f('Debt payment');
    var cats = {};
    rows.filter(function (x) { return x.type === 'Expense'; }).forEach(function (x) { var c = x.cat || 'Other'; cats[c] = (cats[c] || 0) + num(x.amount); });
    var leftAfterSpending = inc - exp - dbt;
    var leftAfterSaving = leftAfterSpending - sav;
    var date = new Date();
    var daysLeft = Math.max(1, new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate() - date.getDate() + 1);
    var perDay = leftAfterSaving / daysLeft;
    var budgetList = Object.keys(d.bud || {}).map(function (c) {
      var limit = budLimit(c), spent = cats[c] || 0;
      return { c: c, limit: limit, spent: spent, pct: limit ? spent / limit * 100 : 0 };
    });
    var over = budgetList.filter(function (x) { return x.limit > 0 && x.spent > x.limit; });
    var warn = budgetList.filter(function (x) { return x.limit > 0 && x.spent <= x.limit && x.pct >= 80; });
    var alert = over.length ? '<div class="v23-alert over">⚠ <b>' + over.length + ' budget' + (over.length > 1 ? 's' : '') + ' over:</b> ' + over.map(function (x) { return esc(x.c) + ' (+' + cash(x.spent - x.limit) + ')'; }).join(', ') + '</div>' : warn.length ? '<div class="v23-alert">⚡ Close to the limit: ' + warn.map(function (x) { return esc(x.c); }).join(', ') + '</div>' : budgetList.length ? '<div class="v23-alert good"><img src="illustrations/budget-on-track.svg" alt="" width="34" height="26">✓ All budgets are on track this month.</div>' : '';
    var tabs = [['over', 'Overview'], ['list', 'Entries'], ['plan', 'Plan']];
    var tabHtml = '<div class="v23-tabs fn-tabs" role="tablist">' + tabs.map(function (t) { return '<button type="button" role="tab" aria-selected="' + (tabNow === t[0]) + '" class="' + (tabNow === t[0] ? 'on' : '') + '" onclick="finTab(\'' + t[0] + '\')">' + t[1] + '</button>'; }).join('') + '</div>';
    var hero = '<section class="v23-hero"><div><span class="eyebrow">LEFT TO SPEND · ' + esc(monthName(m)).toUpperCase() + '</span><b class="big">' + cash(leftAfterSaving) + '</b><span class="sub">' + (leftAfterSaving >= 0 ? 'About ' + cash(perDay) + ' a day for ' + daysLeft + ' days, after saving.' : 'You have spent ' + cash(Math.abs(leftAfterSaving)) + ' more than you earned this month.') + '</span><div class="v23-hero-actions"><button type="button" onclick="v23OpenAdd()">+ Add entry</button><button type="button" class="ghost" onclick="v21ExportJSON()">Backup</button></div></div><div class="v23-hero-stats"><div class="v23-hero-stat"><span>Earned</span><b>' + cash(inc) + '</b></div><div class="v23-hero-stat"><span>Spent</span><b>' + cash(exp) + '</b></div><div class="v23-hero-stat"><span>Saved</span><b>' + cash(sav) + '</b></div></div></section>';
    var summary = '<div class="v23-summary"><div class="cell"><span>Left after spending</span><b>' + cash(leftAfterSpending) + '</b></div><div class="cell"><span>Left after saving</span><b>' + cash(leftAfterSaving) + '</b></div></div>';
    var backup = (d.finance || []).length && !(d.set && d.set.backupPrompted) ? '<div class="v23-alert">Your money data is only on this device until you back it up. <button type="button" class="line" style="min-height:34px;padding:0 9px" onclick="v21ExportJSON()">Download backup</button><button type="button" class="line" style="min-height:34px;padding:0 9px" onclick="v23DismissBackup()">Later</button></div>' : '';
    var overview = '<div class="v23-grid2"><section class="v23-card"><h3>Spending by category</h3>' + donut(cats) + '</section><section class="v23-card"><h3>This month</h3>' + categoryRows(cats, exp) + '</section></div><div class="v23-grid2"><section class="v23-card"><h3>Budgets</h3>' + budgetRows(cats) + '</section><section class="v23-card"><h3>This month vs last month</h3>' + compareHtml() + '</section></div>';
    var list = (tabNow === 'list' ? '<div id="v23MpesaMount" class="v23-mpesa-mount"></div>' : '') + (v23AddOpen || finEditGet() ? addFormHtml() : '') + '<section class="v23-card"><h3>Entries in ' + esc(monthName(m)) + '</h3><div class="v23-filters"><input type="search" placeholder="Search entries" aria-label="Search entries" value="' + esc((typeof fq !== 'undefined' && fq) || '') + '" oninput="fq=this.value;var e=document.querySelector(\'#v23Entries\');if(e)e.innerHTML=v23Flist()"><select id="v23FilterType" onchange="v23SetFilter(\'type\',this.value)"><option>All</option>' + ['Income', 'Expense', 'Savings', 'Debt payment', 'Transfer'].map(function (t) { return '<option ' + (v23FilterType === t ? 'selected' : '') + '>' + t + '</option>'; }).join('') + '</select><select id="v23FilterCat" onchange="v23SetFilter(\'cat\',this.value)"><option>All</option>' + Object.keys(cats).map(function (c) { return '<option ' + (v23FilterCat === c ? 'selected' : '') + '>' + esc(c) + '</option>'; }).join('') + '</select><select id="v23FilterAcct" onchange="v23SetFilter(\'acct\',this.value)"><option>All</option>' + (d.accounts || []).map(function (a) { return '<option ' + (v23FilterAcct === a.name ? 'selected' : '') + '>' + esc(a.name) + '</option>'; }).join('') + '</select></div><div id="v23Entries">' + flistHtml() + '</div></section><section class="v23-card"><h3>Repeating entries</h3>' + recurringHtml(d.finRec || []) + '</section>';
    var plan = '<div class="v23-grid2"><section class="v23-card"><h3>Budgets for ' + esc(monthName(m)) + '</h3>' + budgetRows(cats) + '<div class="fn-inline" style="display:flex;gap:5px;flex-wrap:wrap;margin-top:8px"><input id="bc" list="v23CatList" placeholder="Category" aria-label="Budget category"><input id="bv" inputmode="decimal" placeholder="Monthly limit" aria-label="Monthly limit"><button type="button" onclick="finBud()">Set</button></div><datalist id="v23CatList">' + Object.keys(cats).map(function (c) { return '<option value="' + esc(c) + '">'; }).join('') + '</datalist><p class="muted small">Set a limit of 0 to remove a budget. Turn on “Carry over” to move unspent money into next month.</p></section><section class="v23-card"><h3>Savings goals</h3>' + goalsHtml(d.sg || []) + '<div class="fn-inline" style="display:grid;gap:5px;margin-top:8px"><input id="gn" placeholder="Goal name, e.g. Laptop" aria-label="Goal name"><input id="gv" inputmode="decimal" placeholder="Target" aria-label="Target amount"><input id="gd" type="date" title="Target date (optional)" aria-label="Target date"><select id="gc" aria-label="Goal cover"><option value="illustrations/savings-goal.svg">Cover: Savings</option><option value="illustrations/budget-on-track.svg">Cover: Progress</option><option value="illustrations/welcome.svg">Cover: Calm</option><option value="illustrations/empty-finance.svg">Cover: Piggy bank</option></select><button type="button" onclick="sgAdd()">Add goal</button></div></section></div><div class="v23-grid2"><section class="v23-card"><h3>Accounts</h3>' + accountsHtml() + '</section><section class="v23-card"><h3>Move money</h3><p class="muted small">Transfers do not count as income or spending.</p>' + transferHtml() + '</section></div><section class="v23-card"><h3>Repeating entries</h3>' + recurringHtml(d.finRec || []) + '</section>';
    return '<div class="fx v23-fin"><div class="v23-fin-top"><div><h1>Money</h1><p>' + esc(monthName(m)) + ' · plain numbers, no judgement.</p></div><div class="v23-fin-tools"><div class="fn-month"><button type="button" class="fn-ic" aria-label="Previous month" onclick="finMonth(-1)">‹</button><input type="month" aria-label="Month" value="' + esc(m) + '" onchange="v23SetMonth(this.value)"><button type="button" class="fn-ic" aria-label="Next month" onclick="finMonth(1)">›</button></div><button type="button" class="v23-eye" onclick="v23ToggleHide()">' + (hideMoney() ? '👁 Show amounts' : '🙈 Hide amounts') + '</button><button type="button" class="v23-eye" onclick="v23Tutorial(\'finance\')" aria-label="Money tutorial" title="How money works">?</button></div></div>' + tabHtml + hero + summary + backup + alert + (tabNow === 'over' ? overview : tabNow === 'plan' ? plan : list) + '<button type="button" class="v23-fab" onclick="v23OpenAdd()">+ Add entry</button></div>';
  };
  window.v23SetMonth = function (v) { if (v) { finMonthSet(v); rerender('finance'); } };
  try { window.finance = window.v23Finance; } catch (_) {}
  try { finance = window.v23Finance; } catch (_) {}

  window.v23OpenAdd = function () {
    v23AddOpen = true;
    finTabSet('list');
    rerender('finance');
    setTimeout(function () { var a = $('#fa'); if (a) { a.focus(); a.scrollIntoView({ behavior: 'smooth', block: 'center' }); } }, 80);
  };
  window.v23CloseAdd = function () { v23AddOpen = false; finEditSet(null); rerender('finance'); };
  window.finEdit = function (id) {
    var d = dbx(); if (!d) return;
    var x = (d.finance || []).filter(function (r) { return r.id === id; })[0];
    if (!x) return;
    finEditSet(id);
    var b = finBridge();
    if (b && b.setForm) b.setForm(x.type || 'Expense', x.cat || '', x.acct || '');
    finTabSet('list');
    v23AddOpen = true;
    rerender('finance');
    setTimeout(function () {
      var set = function (sel, val) { var el = $(sel); if (el && val != null) el.value = val; };
      set('#fa', x.amount);
      set('#fd', x.date || todayStr());
      set('#fc', x.cat || '');
      set('#fx', x.acct || '');
      set('#fn', x.description || '');
      set('#fo', x.note || '');
      var fg = $('#fg'); if (fg) fg.value = x.goal || '';
      var more = $('#v23More'); if (more) more.open = true;
      var a = $('#fa');
      if (a) { a.focus(); a.scrollIntoView({ behavior: 'smooth', block: 'center' }); }
    }, 90);
  };
  window.v23ToggleHide = function () {
    var d = dbx(); if (!d) return;
    d.set = d.set || {}; d.set.hideAmounts = !d.set.hideAmounts; save(); rerender('finance');
  };
  window.v23DismissBackup = function () { var d = dbx(); if (!d) return; d.set = d.set || {}; d.set.backupPrompted = true; save(); rerender('finance'); };
  window.v23BudRollover = function (c, on) {
    var d = dbx(); if (!d) return;
    d.budMeta = d.budMeta || {}; d.budMeta[c] = Object.assign({}, d.budMeta[c] || {}, { rollover: !!on });
    save(); rerender('finance');
  };
  window.v23BudRemove = function (c) {
    var d = dbx(); if (!d || !(c in d.bud)) return;
    var old = d.bud[c], meta = (d.budMeta || {})[c];
    delete d.bud[c]; if (d.budMeta) delete d.budMeta[c];
    save(); rerender('finance');
    offerUndo('Budget removed', function () { d.bud[c] = old; if (meta) { d.budMeta = d.budMeta || {}; d.budMeta[c] = meta; } save(); rerender('finance'); });
  };
  window.v23AddAccount = function () {
    var d = dbx(); if (!d) return;
    var name = ($('#v23AcctName') || {}).value; name = String(name || '').trim();
    if (!name) return say('Enter an account name.');
    if ((d.accounts || []).some(function (a) { return a.name.toLowerCase() === name.toLowerCase(); })) return say('That account already exists.');
    d.accounts.push({ id: uidv(), name: name, kind: String(($('#v23AcctKind') || {}).value || 'Account').trim(), opening: num(($('#v23AcctOpening') || {}).value) });
    save(); rerender('finance'); say('Account added.');
  };
  window.v23Transfer = function () {
    var d = dbx(); if (!d) return;
    var from = ($('#v23From') || {}).value, to = ($('#v23To') || {}).value, amt = num(($('#v23Amt') || {}).value), date = ($('#v23TDate') || {}).value || todayStr();
    if (!from || !to || from === to) return say('Choose two different accounts.');
    if (!(amt > 0)) return say('Enter an amount above 0.');
    d.finance.push({ id: uidv(), type: 'Transfer', amount: amt, date: date, cat: 'Transfer', acct: from, from: from, to: to, description: 'Transfer to ' + to, note: '' });
    save(); rerender('finance'); say('Money moved from ' + from + ' to ' + to + '.');
  };

  /* Finance wrappers */
  window.finTab = function (t) {
    if (t === 'add') return window.v23OpenAdd();
    if (t === 'bud' || t === 'goals') t = 'plan';
    if (['over', 'list', 'plan'].indexOf(t) === -1) t = 'over';
    finTabSet(t);
    if (t !== 'list') v23AddOpen = false;
    rerender('finance');
  };
  window.finFocus = window.v23OpenAdd;
  window.finCancel = function () { finEditSet(null); v23AddOpen = false; rerender('finance'); };
  window.finBud = function () {
    var d = dbx(); if (!d) return;
    var c = String(($('#bc') || {}).value || '').trim();
    var v = num(($('#bv') || {}).value);
    if (!c) return say('Enter a category.');
    if (v > 0) { d.bud[c] = v; save(); rerender('finance'); say('Budget set for ' + c + '.'); }
    else {
      if (!(c in d.bud)) return say('That category had no budget.');
      var old = d.bud[c], meta = (d.budMeta || {})[c];
      delete d.bud[c]; if (d.budMeta) delete d.budMeta[c];
      save(); rerender('finance');
      offerUndo('Budget removed', function () { d.bud[c] = old; if (meta) { d.budMeta = d.budMeta || {}; d.budMeta[c] = meta; } save(); rerender('finance'); });
    }
  };
  window.finBudSet = function (c) {
    finTabSet('plan');
    rerender('finance');
    setTimeout(function () { var bc = $('#bc'), bv = $('#bv'); if (bc) { bc.value = c; if (bv) bv.focus(); bc.scrollIntoView({ block: 'center' }); } }, 60);
  };
  window.sgAdd = function () {
    var d = dbx(); if (!d) return;
    var t = String(($('#gn') || {}).value || '').trim();
    var n = num(($('#gv') || {}).value);
    var by = ($('#gd') || {}).value || '';
    if (!t || !(n > 0)) return say('Give the goal a name and a target amount.');
    d.sg.push({ id: uidv(), t: t, n: n, by: by, cover: ($('#gc') || {}).value || 'illustrations/savings-goal.svg' });
    save(); rerender('finance'); say('Savings goal added.');
  };
  window.finSave = function (again) {
    var d = dbx(); if (!d) return;
    var a = num((($('#fa') || {}).value || '').replace(/,/g, ''));
    if (!(a > 0)) { say('Enter an amount above 0.'); var fa = $('#fa'); if (fa) fa.focus(); return; }
    var type = finForm().type || 'Expense';
    var o = {
      type: type, amount: a, date: ($('#fd') || {}).value || todayStr(),
      cat: String(($('#fc') || {}).value || '').trim() || (type === 'Expense' ? 'Other' : ''),
      acct: String(($('#fx') || {}).value || '').trim(),
      description: String(($('#fn') || {}).value || '').trim(),
      note: String(($('#fo') || {}).value || ''),
      goal: type === 'Savings' ? String(($('#fg') || {}).value || '') : ''
    };
    var editId = finEditGet();
    var editing = !!editId;
    var id;
    if (editing) { Object.assign(d.finance.filter(function (x) { return x.id === editId; })[0] || {}, o); id = editId; finEditSet(null); }
    else { id = uidv(); d.finance.push(Object.assign({ id: id }, o)); }
    var rep = ($('#fr') || {}).value;
    var extra = '';
    if (rep && !editing) {
      var r = { id: uidv(), type: type, amount: a, cat: o.cat, acct: o.acct, description: o.description, freq: rep, dom: +o.date.slice(8, 10), last: o.date, goal: o.goal, paused: false };
      d.finRec = d.finRec || []; d.finRec.push(r);
      var entry = d.finance.filter(function (x) { return x.id === id; })[0]; if (entry) entry.rid = r.id;
      extra = ' It will repeat ' + (finFreq()[rep] ? finFreq()[rep].toLowerCase() : rep) + '.';
    }
    var b = finBridge();
    if (b && b.setForm) b.setForm(type, o.cat, o.acct);
    finMonthSet(o.date.slice(0, 7));
    save();
    v23AddOpen = !!again;
    var warn = '';
    if (type === 'Expense' && o.cat) {
      var limit = budBase(o.cat);
      if (limit > 0) {
        var sp = catSpent(o.cat);
        if (sp > limit) warn = ' ⚠ ' + o.cat + ' is now over budget by ' + money(sp - limit) + '.';
        else if (sp / limit >= 0.8) warn = ' ⚡ ' + Math.round(sp / limit * 100) + '% of your ' + o.cat + ' budget used.';
      }
    }
    rerender('finance');
    say((editing ? 'Entry updated.' : 'Entry saved.') + extra + warn);
    if (again) setTimeout(function () { var fa = $('#fa'); if (fa) fa.focus(); }, 80);
  };
  window.finDel = function (id) {
    var d = dbx(); if (!d) return;
    var i = (d.finance || []).findIndex(function (x) { return x.id === id; });
    if (i < 0) return;
    var removed = d.finance.splice(i, 1)[0];
    save(); rerender('finance');
    offerUndo('Entry deleted', function () { d.finance.splice(Math.min(i, d.finance.length), 0, removed); save(); rerender('finance'); });
  };
  window.finRecDel = function (id) {
    var d = dbx(); if (!d) return;
    var i = (d.finRec || []).findIndex(function (x) { return x.id === id; });
    if (i < 0) return;
    var removed = d.finRec.splice(i, 1)[0];
    save(); rerender('finance');
    offerUndo('Repeating entry stopped', function () { d.finRec.splice(Math.min(i, d.finRec.length), 0, removed); save(); rerender('finance'); });
  };
  window.sgDel = function (id) {
    var d = dbx(); if (!d) return;
    var i = (d.sg || []).findIndex(function (x) { return x.id === id; });
    if (i < 0) return;
    var g = d.sg[i];
    var links = (d.finance || []).filter(function (x) { return x.goal === id; }).map(function (x) { return x.id; });
    d.sg.splice(i, 1);
    (d.finance || []).forEach(function (x) { if (x.goal === id) x.goal = ''; });
    save(); rerender('finance');
    offerUndo('Goal deleted', function () {
      d.sg.splice(Math.min(i, d.sg.length), 0, g);
      (d.finance || []).forEach(function (x) { if (links.indexOf(x.id) >= 0) x.goal = id; });
      save(); rerender('finance');
    });
  };

  /* Shared delete wrappers outside money */
  var oldDelTask = window.delTask;
  window.delTask = function (id) {
    var d = dbx(); if (!d) return;
    var i = (d.tasks || []).findIndex(function (x) { return x.id === id; });
    if (i < 0) return;
    var t = d.tasks.splice(i, 1)[0];
    save(); rerender(typeof page !== 'undefined' ? page : 'dashboard');
    offerUndo('Task deleted', function () { d.tasks.splice(Math.min(i, d.tasks.length), 0, t); save(); rerender(typeof page !== 'undefined' ? page : 'dashboard'); });
  };
  var oldDelMeal = window.delMeal;
  window.delMeal = function (id) {
    var d = dbx(); if (!d) return;
    var i = (d.meals || []).findIndex(function (x) { return x.id === id; });
    if (i < 0) return;
    var m = d.meals.splice(i, 1)[0];
    save(); rerender(typeof page !== 'undefined' ? page : 'health');
    offerUndo('Meal deleted', function () { d.meals.splice(Math.min(i, d.meals.length), 0, m); save(); rerender(typeof page !== 'undefined' ? page : 'health'); });
  };
  function trashNote(id, label) {
    var d = dbx(); if (!d) return;
    var i = (d.notes || []).findIndex(function (x) { return x.id === id; });
    if (i < 0) return;
    var n = d.notes.splice(i, 1)[0];
    d.notesTrash = d.notesTrash || [];
    n.deletedAt = Date.now();
    d.notesTrash.unshift(n);
    try { jn = null; } catch (_) {}
    save(); rerender('journal');
    offerUndo(label || 'Note moved to trash', function () {
      d.notesTrash = (d.notesTrash || []).filter(function (x) { return x.id !== id; });
      delete n.deletedAt;
      d.notes.splice(Math.min(i, d.notes.length), 0, n);
      save(); rerender('journal');
    });
  }
  window.noteDel = function () { var id = null; try { id = jn; } catch (_) {} if (id) trashNote(id); };
  window.delNote = function (id) { if (id) trashNote(id, 'Note deleted'); };

  /* The Tasks card has its own delete path and its own old undo bar. Route it to the shared one. */
  var oldTkDelete = window.tkDelete;
  if (typeof oldTkDelete === 'function') {
    window.tkDelete = function (id) {
      var d = dbx();
      var arr = d && d.tasks ? d.tasks : [];
      var i = arr.findIndex(function (x) { return String(x.id) === String(id); });
      var item = i >= 0 ? arr[i] : null;
      var out = oldTkDelete.apply(this, arguments);
      var bar = document.querySelector('#tk-undo');
      if (bar) bar.remove();
      if (item && arr.indexOf(item) < 0) {
        offerUndo('Task deleted', function () {
          arr.splice(Math.min(i, arr.length), 0, item);
          save();
          rerender(typeof page !== 'undefined' ? page : 'dashboard');
        });
      }
      return out;
    };
  }
  var oldTkClear = window.tkClearDone;
  if (typeof oldTkClear === 'function') {
    window.tkClearDone = function () {
      var d = dbx();
      var arr = d && d.tasks ? d.tasks : [];
      var done = arr.filter(function (x) { return x.done; });
      var out = oldTkClear.apply(this, arguments);
      if (done.length) {
        offerUndo(done.length + ' completed task' + (done.length === 1 ? '' : 's') + ' cleared', function () {
          done.forEach(function (x) { if (arr.indexOf(x) < 0) arr.push(x); });
          save();
          rerender(typeof page !== 'undefined' ? page : 'dashboard');
        });
      }
      return out;
    };
  }

  /* Workout delete keeps the old handler from firing twice. */
  document.addEventListener('click', function (e) {
    var b = e.target.closest('[data-fx="del"]');
    if (!b) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    var d = dbx(); if (!d) return;
    var i = (d.workouts || []).findIndex(function (w) { return String(w.id) === b.dataset.id; });
    if (i < 0) return;
    var w = d.workouts.splice(i, 1)[0];
    save(); rerender(typeof page !== 'undefined' ? page : 'health');
    offerUndo('Workout deleted', function () { d.workouts.splice(Math.min(i, d.workouts.length), 0, w); save(); rerender(typeof page !== 'undefined' ? page : 'health'); });
  }, true);

  /* ============================================================
     6. Seven-day health history
     ============================================================ */
  function migrateHealth() {
    var d = dbx(); if (!d) return;
    var old = d.health;
    if (!old || typeof old !== 'object' || Array.isArray(old)) { d.health = {}; return; }
    var out = {}, changed = false;
    Object.keys(old).forEach(function (k) {
      var m = String(k).match(/^(\d{4})-(\d{1,2})-(\d{1,2})$/);
      var key = m ? (m[1] + '-' + String(+m[2]).padStart(2, '0') + '-' + String(+m[3]).padStart(2, '0')) : (/^\d{4}-\d{2}-\d{2}$/.test(k) ? k : '');
      if (!key) { changed = true; return; }
      if (key !== k) changed = true;
      out[key] = Object.assign({}, out[key] || {}, old[k] || {});
    });
    d.health = out;
    if (changed) save();
  }
  function healthDay(date) {
    var d = dbx(); d.health = d.health || {};
    return d.health[date] = d.health[date] || {};
  }
  function healthStripHtml() {
    var d = dbx();
    var days = [-6, -5, -4, -3, -2, -1, 0].map(function (o) { return day(o); });
    var cells = days.map(function (dt) {
      var h = (d.health || {})[dt] || {};
      var label = dt === todayStr() ? 'Today' : new Date(dt + 'T12:00').toLocaleDateString(undefined, { weekday: 'short' });
      return '<button type="button" class="day ' + (dt === todayStr() ? 'today' : '') + '" onclick="v23OpenDay(\'' + dt + '\')"><span class="d">' + esc(label) + '</span><span class="n">' + (num(h.steps) || '—') + '</span><span class="s">' + (h.sleep ? num(h.sleep) + 'h sleep' : '') + (h.rhr || h.hrRest ? ' · ' + (h.rhr || h.hrRest) + ' bpm' : '') + '</span></button>';
    }).join('');
    return '<section id="v23Week"><div class="head"><h3>Last 7 days</h3><div class="row"><button type="button" onclick="v23HcPreview()">Preview Health Connect</button><button type="button" class="alt" onclick="v23OpenDay(\'' + todayStr() + '\')">Log a day</button></div></div><div class="days">' + cells + '</div><p class="note">Tap any day to correct or add steps, sleep, water, weight and heart rate. Health Connect only fills the fields it actually provides.</p></section>';
  }
  function phoneCardHtml() {
    var P = window.thriveFitPed || {};
    var on = !!P.on;
    return '<section id="v23PhoneSteps" class="v23-card" style="margin:0 0 12px"><div style="display:flex;align-items:center;justify-content:space-between;gap:10px;flex-wrap:wrap"><div><h3 style="margin:0 0 2px">📱 Phone steps</h3><p class="muted small" style="margin:0">Counts steps all day while Thrive is open. Switch it off whenever you like.</p></div><button type="button" class="' + (on ? '' : 'alt') + '" onclick="v23TogglePhoneSteps()" aria-pressed="' + on + '">' + (on ? '● On · tap to stop' : '○ Off · tap to start') + '</button></div><p class="muted small" style="margin:8px 0 0">External health data comes from Health Connect only (for example Oraimo → Health Connect).</p></section>';
  }
  window.v23TogglePhoneSteps = async function () {
    var P = window.thriveFitPed || {};
    try {
      if (P.on) {
        if (typeof window.thriveFitPedStop === 'function') window.thriveFitPedStop();
        else { P.on = false; localStorage.setItem('thrive_fit_ped', '0'); }
        say('Phone step counting stopped.');
      } else {
        if (typeof window.thriveFitPedStart === 'function') window.thriveFitPedStart();
        else if (typeof startPedometer === 'function') await startPedometer();
      }
    } catch (e) { console.error(e); say('Could not change the step counter.'); }
    var p = $('#v23PhoneSteps');
    if (p) p.outerHTML = phoneCardHtml();
  };
  window.v23InjectHealth = function () {
    if (typeof page === 'undefined' || (page !== 'health' && page !== 'workout')) return;
    var fx = $('#main .fx');
    if (!fx) return;
    var top = fx.querySelector('.fx-top');
    if (!$('#v23Week')) {
      if (top) top.insertAdjacentHTML('afterend', healthStripHtml());
      else fx.insertAdjacentHTML('afterbegin', healthStripHtml());
    }
    if (!$('#v23PhoneSteps')) {
      var wk = $('#v23Week');
      if (wk) wk.insertAdjacentHTML('afterend', phoneCardHtml());
    }
  };
  window.v23OpenDay = function (date) {
    var d = dbx(); var h = (d.health || {})[date] || {};
    var html = '<h3>' + esc(dayLabel(date)) + '</h3><p class="muted small">' + esc(date) + ' · saved separately in your health history.</p><div class="fields">' +
      '<label>Steps<input id="v23dSteps" type="number" min="0" inputmode="numeric" value="' + esc(h.steps || '') + '"></label>' +
      '<label>Sleep (hours)<input id="v23dSleep" type="number" min="0" max="24" step="0.5" value="' + esc(h.sleep || '') + '"></label>' +
      '<label>Water (glasses)<input id="v23dWater" type="number" min="0" value="' + esc(h.water || '') + '"></label>' +
      '<label>Weight (kg)<input id="v23dWeight" type="number" min="20" max="400" step="0.1" value="' + esc(h.weight || '') + '"></label>' +
      '<label>Resting heart rate<input id="v23dRhr" type="number" min="25" max="200" value="' + esc(h.rhr || h.hrRest || '') + '"></label>' +
      '<label>Last heart rate<input id="v23dHr" type="number" min="25" max="240" value="' + esc(h.hrLast || '') + '"></label>' +
      '<label>Calories<input id="v23dKcal" type="number" min="0" value="' + esc(h.calories || '') + '"></label>' +
      '<label>Source<input id="v23dSource" value="' + esc(h.source || 'manual') + '"></label></div><div class="actions"><button type="button" onclick="v23SaveDay(\'' + date + '\')">Save day</button><button type="button" class="line" onclick="v23CloseModal()">Cancel</button></div>';
    v23Modal(html);
  };
  window.v23SaveDay = function (date) {
    var d = dbx(); if (!d) return;
    var h = healthDay(date);
    var map = [['steps', 'v23dSteps'], ['sleep', 'v23dSleep'], ['water', 'v23dWater'], ['weight', 'v23dWeight'], ['rhr', 'v23dRhr'], ['hrLast', 'v23dHr'], ['calories', 'v23dKcal']];
    map.forEach(function (p) {
      var el = $('#' + p[1]); if (!el) return;
      var v = el.value;
      if (v === '') delete h[p[0]]; else h[p[0]] = p[0] === 'steps' ? String(Math.max(0, Math.round(num(v)))) : num(v);
    });
    if (h.rhr) h.hrRest = h.rhr;
    var src = $('#v23dSource'); h.source = src && src.value ? src.value : 'manual';
    save(); v23CloseModal(); rerender(typeof page !== 'undefined' ? page : 'health'); say('Health day saved.');
  };
  window.v23HcPreview = async function () {
    if (!window.ThriveHealthConnect || typeof window.ThriveHealthConnect.read !== 'function') {
      return say('Health Connect is available in the installed Android app. On this device you can log days by hand.');
    }
    try {
      var res = await window.ThriveHealthConnect.read(7);
      var days = (res && (res.days || res.data)) || [];
      if (!days.length) return say('No Health Connect records were found for the last 7 days.');
      var rows = days.map(function (x, i) {
        var date = x.date || x.day || '';
        return '<label class="v23-hc-day"><input type="checkbox" checked data-v23hc="' + i + '"><span><b>' + esc(date) + '</b><small>' + (num(x.steps) ? num(x.steps) + ' steps' : 'no steps') + (num(x.sleep) ? ' · ' + num(x.sleep) + 'h sleep' : '') + (num(x.hrRest) ? ' · ' + num(x.hrRest) + ' bpm resting' : '') + '</small></span></label>';
      }).join('');
      window.__v23HcDays = days;
      v23Modal('<h3>Health Connect · last 7 days</h3><p class="muted small">Choose the days to apply. Steps keep the higher value; sleep and heart rate update. Water and weight you entered by hand are never overwritten.</p>' + rows + '<div class="actions"><button type="button" onclick="v23ApplyHc()">Apply selected days</button><button type="button" class="line" onclick="v23CloseModal()">Cancel</button></div>');
    } catch (e) {
      console.error(e); say('Health Connect could not be read: ' + (e.message || e));
    }
  };
  window.v23ApplyHc = function () {
    var d = dbx(); if (!d) return;
    var days = window.__v23HcDays || [];
    var checked = $$('#v23Modal [data-v23hc]').filter(function (x) { return x.checked; }).map(function (x) { return +x.dataset.v23hc; });
    var changed = 0;
    checked.forEach(function (i) {
      var x = days[i]; if (!x) return;
      var date = x.date || x.day;
      if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
      var h = healthDay(date);
      if (num(x.steps) > 0) h.steps = String(Math.max(num(h.steps), Math.round(num(x.steps))));
      if (num(x.sleep) > 0) h.sleep = Math.round(num(x.sleep) * 10) / 10;
      if (num(x.hrRest) > 0) { h.rhr = Math.round(num(x.hrRest)); h.hrRest = h.rhr; }
      if (num(x.hrLast) > 0) h.hrLast = Math.round(num(x.hrLast));
      if (num(x.hrMin) > 0) h.hrMin = Math.round(num(x.hrMin));
      if (num(x.hrMax) > 0) h.hrMax = Math.round(num(x.hrMax));
      if (!h.source) h.source = 'Health Connect';
      changed++;
    });
    save(); v23CloseModal(); rerender(typeof page !== 'undefined' ? page : 'health');
    say('Applied ' + changed + ' day' + (changed === 1 ? '' : 's') + ' from Health Connect.');
  };
  window.v21HcSync = window.v23HcPreview;

  /* ============================================================
     7. Remove watch and Bluetooth auto-tracking UI
     ============================================================ */
  function removeWatch() {
    $$('#main section, #main .card, #main .fx-card').forEach(function (el) {
      var h = el.querySelector('h1,h2,h3');
      if (h && /Watch\s*&\s*auto-tracking|Wearable data\s*&\s*connections/i.test(h.textContent || '')) el.remove();
    });
    $$('#main #v9-bt, #main #v9-file, #main [data-v102-hr]').forEach(function (el) { el.remove(); });
    $$('#main button, #main summary').forEach(function (el) {
      if (/Pair watch|Heart-rate devices only|Import from watch app|Which watches work/i.test(el.textContent || '')) {
        var box = el.closest('details') || el;
        box.remove();
      }
    });
    $$('button').forEach(function (b) {
      if (/Check device\/watch compatibility/i.test(b.textContent || '')) b.remove();
    });
  }

  function bindSwipes() {
    $$('#main .v23-entry').forEach(function (row) {
      if (row.dataset.v23swipe === '1') return;
      row.dataset.v23swipe = '1';
      var x0 = null, y0 = null;
      row.addEventListener('touchstart', function (e) {
        if (!e.touches || !e.touches[0]) return;
        x0 = e.touches[0].clientX; y0 = e.touches[0].clientY;
      }, { passive: true });
      row.addEventListener('touchend', function (e) {
        if (x0 == null || !e.changedTouches || !e.changedTouches[0]) return;
        var dx = e.changedTouches[0].clientX - x0;
        var dy = e.changedTouches[0].clientY - y0;
        if (Math.abs(dx) > 42 && Math.abs(dx) > Math.abs(dy) * 1.4) {
          row.classList.toggle('swiped', dx < 0);
        }
        x0 = y0 = null;
      }, { passive: true });
    });
  }

  /* ============================================================
     8. Render hook and boot
     ============================================================ */
  var afterTimer = null;
  function after() {
    removeWatch();
    var p = typeof page !== 'undefined' ? page : '';
    if (p !== 'journal') v23FocusOn = false;
    try {
      var jw = $('#main .v23-journal');
      var focusLive = p === 'journal' && v23FocusOn && jw && $('#thriveJournalDoc');
      document.body.classList.toggle('v23-focus-mode', !!focusLive);
      if (jw) jw.classList.toggle('v23-focus', !!focusLive);
    } catch (_) {}
    if (p === 'journal') {
      bindAi();
      bindJournal();
      bindJournalBar();
    }
    if (p === 'finance') bindSwipes();
    if (p === 'health' || p === 'workout') {
      window.v23InjectHealth();
      var hc = $('#v21-hc');
      if (hc && !$('#v23HcPreviewBtn')) {
        var box = hc.querySelector('.v21-quick-chips') || hc;
        var b = document.createElement('button');
        b.id = 'v23HcPreviewBtn'; b.type = 'button'; b.className = 'alt'; b.textContent = 'Preview 7 days';
        b.onclick = function () { window.v23HcPreview(); };
        box.appendChild(b);
      }
    }
  }
  function queueAfter() {
    clearTimeout(afterTimer);
    afterTimer = setTimeout(function () { try { after(); } catch (e) { console.error('Thrive v23 after-render', e); } }, 30);
  }
  var prevRender = window.render;
  if (typeof prevRender === 'function' && !prevRender.__v23) {
    var wrapped = function () {
      var out = prevRender.apply(this, arguments);
      queueAfter();
      setTimeout(queueAfter, 220);
      return out;
    };
    wrapped.__v23 = true;
    window.render = wrapped;
    try { render = wrapped; } catch (_) {}
  }
  if ($('#main')) {
    new MutationObserver(function () { queueAfter(); }).observe($('#main'), { childList: true, subtree: true });
  }
  function boot() {
    migrateHealth();
    ensureMoney();
    bindAi();
    syncKeyboard();
    queueAfter();
    setTimeout(queueAfter, 800);
    setTimeout(queueAfter, 2200);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
  else setTimeout(boot, 50);

  /* Global convenience */
  window.v23HealthStrip = healthStripHtml;
  window.v23OfferUndo = offerUndo;
})();
