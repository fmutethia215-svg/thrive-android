/* Thrive v21 layer: habits, reminders, M-Pesa, search, weekly review,
   journal tools, data export/import, account deletion, Health Connect and quick add.
   This is a classic script loaded after v20.js so it can use the app's globals. */
(function () {
  'use strict';

  var VERSION = '21.0.0';
  var DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

  function $(sel, root) { return (root || document).querySelector(sel); }
  function $$(sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); }
  function E(v) {
    return String(v == null ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  function ready() {
    try { return typeof db !== 'undefined' && !!db && typeof email !== 'undefined' && !!email; }
    catch (_) { return false; }
  }
  function say(text) {
    try { if (typeof msg === 'function') msg(text); } catch (_) { try { console.log(text); } catch (__) {} }
  }
  function currentPage() {
    try { return typeof page !== 'undefined' ? page : 'dashboard'; } catch (_) { return 'dashboard'; }
  }
  function uidv() {
    try { if (typeof uid === 'function') return uid(); } catch (_) {}
    return 'v21' + Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
  }
  function dstr(offset, base) {
    var d = base ? new Date(base + 'T12:00:00') : new Date();
    if (offset) d.setDate(d.getDate() + offset);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function todayStr() {
    try { return typeof today === 'function' ? today() : dstr(0); } catch (_) { return dstr(0); }
  }
  function lastDays(n) {
    var out = [];
    for (var i = n - 1; i >= 0; i--) out.push(dstr(-i));
    return out;
  }
  function num(v) { var n = parseFloat(v); return isFinite(n) ? n : 0; }
  function money(v) {
    try { return typeof formatMoney === 'function' ? formatMoney(v) : 'KES ' + Math.round(num(v)); }
    catch (_) { return 'KES ' + Math.round(num(v)); }
  }
  function stripHtml(s) {
    return String(s || '').replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|div|li|h[1-6])>/gi, '\n').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim();
  }
  function save() {
    try { if (typeof persist === 'function') persist(); } catch (e) { console.warn('Thrive save', e); }
  }
  function rerender(p) {
    try { if (typeof render === 'function') render(p || currentPage()); } catch (e) { console.warn('Thrive render', e); }
  }

  function migrate() {
    if (!ready()) return;
    db.tasks = Array.isArray(db.tasks) ? db.tasks : [];
    db.notes = Array.isArray(db.notes) ? db.notes : [];
    db.finance = Array.isArray(db.finance) ? db.finance : [];
    db.meals = Array.isArray(db.meals) ? db.meals : [];
    db.workouts = Array.isArray(db.workouts) ? db.workouts : [];
    db.health = db.health && typeof db.health === 'object' ? db.health : {};
    db.habits = Array.isArray(db.habits) ? db.habits : [];
    db.bud = db.bud && typeof db.bud === 'object' ? db.bud : {};
    db.finRec = Array.isArray(db.finRec) ? db.finRec : [];
    db.recur = Array.isArray(db.recur) ? db.recur : [];
    db.set = db.set && typeof db.set === 'object' ? db.set : {};
    db.profile = db.profile && typeof db.profile === 'object' ? db.profile : {};
    if (!db.profile.currency) db.profile.currency = 'KES';
    db.habits.forEach(function (h) {
      h.id = h.id || uidv();
      h.days = Array.isArray(h.days) && h.days.length ? h.days.map(Number).filter(function (d) { return d >= 0 && d <= 6; }) : [0, 1, 2, 3, 4, 5, 6];
      h.log = h.log && typeof h.log === 'object' ? h.log : {};
    });
    db.notes.forEach(function (n) {
      if (Array.isArray(n.tags)) n.tags = n.tags.map(String).filter(Boolean).slice(0, 12);
    });
  }

  var migratedEmail = '';
  function ensureMigrated() {
    if (!ready()) return;
    if (migratedEmail === email) return;
    migrate();
    migratedEmail = email;
  }

  /* =====================================================================
     Habits
     ===================================================================== */
  function habits() { if (!Array.isArray(db.habits)) db.habits = []; return db.habits; }
  function habitScheduled(h, date) {
    if (!h || !Array.isArray(h.days) || !h.days.length) return true;
    return h.days.indexOf(new Date(date + 'T12:00:00').getDay()) >= 0;
  }
  function habitDone(h, date) { return !!(h && h.log && h.log[date]); }
  function habitStreak(h) {
    var n = 0;
    for (var i = 0; i < 365; i++) {
      var d = dstr(-i);
      if (!habitScheduled(h, d)) continue;
      if (habitDone(h, d)) n++;
      else if (i === 0) continue;
      else break;
    }
    return n;
  }
  function toggleHabit(id) {
    var h = habits().filter(function (x) { return x.id === id; })[0];
    if (!h) return;
    var d = todayStr();
    h.log = h.log || {};
    if (h.log[d]) delete h.log[d]; else h.log[d] = true;
    save();
    refreshTodayCards();
    say(h.log[d] ? 'Habit done. Small steps count.' : 'Habit unmarked.');
  }
  function addHabit(form) {
    var title = String((form && form.querySelector('[name="habit"]') ? form.querySelector('[name="habit"]').value : '') || '').trim();
    if (!title) { say('Give the habit a name.'); return; }
    var days = $$('input[name="habitday"]:checked', form).map(function (x) { return Number(x.value); });
    if (!days.length) days = [0, 1, 2, 3, 4, 5, 6];
    habits().push({ id: uidv(), title: title.slice(0, 80), days: days, created: todayStr(), log: {} });
    save();
    form.reset();
    refreshTodayCards();
    say('Habit added.');
  }
  function habitCardHtml() {
    var d = todayStr();
    var list = habits().filter(function (h) { return !h.archived; });
    var rows = list.map(function (h) {
      var on = habitDone(h, d);
      var streak = habitStreak(h);
      var when = h.days.length === 7 ? 'Every day' : h.days.map(function (x) { return DAY_NAMES[x]; }).join(' ');
      return '<div class="v21-habit ' + (on ? 'on' : '') + '"><button type="button" class="v21-habit-check" onclick="v21ToggleHabit(\'' + E(h.id) + '\')" aria-label="' + (on ? 'Mark not done' : 'Mark done') + '" aria-pressed="' + (on ? 'true' : 'false') + '">' + (on ? '&#10003;' : '') + '</button><div class="v21-habit-body"><b>' + E(h.title) + '</b><small>' + E(when) + (streak ? ' &middot; ' + streak + '-day streak' : '') + '</small></div></div>';
    }).join('');
    if (!rows) rows = '<p class="muted small" style="margin:0">No habits yet. Add one small thing you want to repeat.</p>';
    var days = DAY_NAMES.map(function (n, i) {
      return '<label><input type="checkbox" name="habitday" value="' + i + '" ' + (i === new Date(d + 'T12:00:00').getDay() ? 'checked' : '') + '> ' + n + '</label>';
    }).join('');
    return '<section class="card s12 v21-habits" id="v21-habits"><h2>Habits</h2><p class="muted small" style="margin:0 0 10px">A gentle streak, not a perfect record. Missing a day is information, not failure.</p><div class="v21-habit-list">' + rows + '</div><form class="v21-habit-add" onsubmit="event.preventDefault();v21AddHabit(this)"><input name="habit" maxlength="80" placeholder="Add a habit, e.g. Walk after lunch" aria-label="New habit"><div class="v21-days" role="group" aria-label="Repeat days">' + days + '</div><button type="submit" class="alt">Add habit</button></form></section>';
  }

  /* =====================================================================
     Weekly review
     ===================================================================== */
  function weekStart() {
    var d = new Date(todayStr() + 'T12:00:00');
    var diff = (d.getDay() + 6) % 7;
    d.setDate(d.getDate() - diff);
    return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  }
  function journalStreak() {
    var notes = db.notes || [];
    var n = 0;
    for (var i = 0; i < 365; i++) {
      var d = dstr(-i);
      var has = notes.some(function (x) { return x.date === d; });
      if (has) n++;
      else if (i === 0) continue;
      else break;
    }
    return n;
  }
  function weeklyStats() {
    var days = lastDays(7);
    var tasksDone = (db.tasks || []).filter(function (t) { return t.done && days.indexOf(t.date) >= 0; }).length;
    var fin = (db.finance || []).filter(function (x) { return days.indexOf(x.date) >= 0; });
    var income = fin.filter(function (x) { return x.type === 'Income'; }).reduce(function (s, x) { return s + num(x.amount); }, 0);
    var expense = fin.filter(function (x) { return x.type === 'Expense' || x.type === 'Debt payment'; }).reduce(function (s, x) { return s + num(x.amount); }, 0);
    var workouts = (db.workouts || []).filter(function (x) { return days.indexOf(x.date) >= 0; });
    var minutes = workouts.reduce(function (s, x) { return s + num(x.minutes); }, 0);
    var habitsDone = 0, habitsPossible = 0;
    habits().forEach(function (h) {
      days.forEach(function (d) { if (habitScheduled(h, d)) { habitsPossible++; if (habitDone(h, d)) habitsDone++; } });
    });
    return {
      week: weekStart(), days: days, tasksDone: tasksDone, income: income, expense: expense,
      net: income - expense, workouts: workouts.length, minutes: minutes,
      journalStreak: journalStreak(), notes: (db.notes || []).filter(function (n) { return days.indexOf(n.date) >= 0; }).length,
      habitsDone: habitsDone, habitsPossible: habitsPossible
    };
  }
  function localReflection(s) {
    var bits = [];
    bits.push('This week you finished ' + s.tasksDone + ' task' + (s.tasksDone === 1 ? '' : 's') + '.');
    if (s.workouts) bits.push('You logged ' + s.workouts + ' workout' + (s.workouts === 1 ? '' : 's') + ' (' + s.minutes + ' minutes).');
    else bits.push('No workouts were logged, so a short walk could be a kind next step.');
    bits.push('Money: ' + money(s.income) + ' in and ' + money(s.expense) + ' out.');
    if (s.journalStreak) bits.push('Your journal streak is ' + s.journalStreak + ' day' + (s.journalStreak === 1 ? '' : 's') + '.');
    else bits.push('A two-line journal entry would help you notice what mattered.');
    if (s.habitsPossible) bits.push('Habits: ' + s.habitsDone + ' of ' + s.habitsPossible + ' scheduled check-ins.');
    bits.push('Pick one small thing to repeat next week, and leave room for rest.');
    return bits.join(' ');
  }
  async function weeklyReflect(btn) {
    if (!ready()) return;
    var s = weeklyStats();
    var out = $('#v21WeeklyText');
    if (out) out.textContent = 'Thinking about your week...';
    if (btn) btn.disabled = true;
    var prompt = 'Write a short, warm weekly reflection for ' + (db.profile.name || 'the person') + '. Use only these facts: tasks done ' + s.tasksDone + '; money in ' + Math.round(s.income) + '; money out ' + Math.round(s.expense) + '; workouts ' + s.workouts + '; workout minutes ' + s.minutes + '; journal streak ' + s.journalStreak + ' days; journal entries ' + s.notes + '; habits ' + s.habitsDone + '/' + s.habitsPossible + '. Be concrete, kind and under 120 words. Do not diagnose, shame or give medical advice. End with one small next step.';
    var text = '';
    try {
      if (typeof aiKey === 'function' && aiKey() && typeof aiCall === 'function') {
        text = await aiCall([{ role: 'user', content: prompt }], aiKey(), 'You are Thrive, a warm and practical growth coach. Keep the reply under 120 words. On health or money, give general guidance only.');
      }
    } catch (e) { console.warn('Weekly AI', e); }
    text = String(text || '').trim() || localReflection(s);
    db.weeklyReview = { week: s.week, text: text, at: new Date().toISOString() };
    save();
    if (out) out.textContent = text;
    if (btn) btn.disabled = false;
    say('Weekly reflection saved.');
  }
  function weeklyCardHtml() {
    var s = weeklyStats();
    var saved = db.weeklyReview && db.weeklyReview.week === s.week ? db.weeklyReview.text : '';
    return '<section class="card s12 v21-weekly" id="v21-weekly"><h2>Weekly review</h2><p class="muted small" style="margin:0">Last seven days, based only on what you recorded.</p><div class="v21-weekly-grid"><div><b>' + s.tasksDone + '</b><span>tasks done</span></div><div><b>' + money(s.net) + '</b><span>net money</span></div><div><b>' + s.workouts + '</b><span>workouts</span></div><div><b>' + s.journalStreak + '</b><span>journal streak</span></div></div><div class="v21-weekly-ai"><h3>Reflection</h3><p id="v21WeeklyText">' + E(saved || 'Ask for a short reflection when you are ready.') + '</p><button type="button" class="alt" onclick="v21WeeklyReflect(this)">' + (saved ? 'Refresh reflection' : 'Generate reflection') + '</button></div></section>';
  }

  /* =====================================================================
     Quick add
     ===================================================================== */
  function quickCardHtml() {
    var h = db.health[todayStr()] || {};
    var water = num(h.water);
    return '<section class="card s12 v21-quick" id="v21-quick"><h2>Quick add</h2><div class="v21-quick-chips"><button type="button" onclick="v21QuickWater()">+ Water (' + water + ' today)</button><button type="button" onclick="v21QuickTask()">+ Task</button><button type="button" onclick="v21QuickExpense()">+ Expense</button></div><p class="muted small" style="margin:8px 0 0">Two taps for the everyday things. The Android home-screen widget can open these too.</p></section>';
  }
  function quickWater() {
    if (!ready()) return;
    var d = todayStr();
    var h = db.health[d] = db.health[d] || {};
    h.water = num(h.water) + 1;
    save();
    var card = $('#v21-quick');
    if (card) card.outerHTML = quickCardHtml();
    say('Water logged: ' + h.water + ' cup' + (h.water === 1 ? '' : 's') + ' today.');
  }
  function quickTask() { try { if (typeof tkOpen === 'function') tkOpen(); } catch (e) { say('Open Today to add a task.'); } }
  function quickExpense() {
    try {
      pendingFinanceAdd = true;
      if (typeof go === 'function') go('finance');
      setTimeout(function () { if ($('#main .fn-tabs')) ensureFinanceAdd(); }, 350);
    } catch (e) { say('Open Finances to add an expense.'); }
  }
  function runQuick(type) {
    type = String(type || '').toLowerCase();
    if (type === 'water') quickWater();
    else if (type === 'task') quickTask();
    else if (type === 'expense' || type === 'money') quickExpense();
  }
  function handleQuickParam() {
    if (!ready()) return;
    var q = '';
    try { q = new URLSearchParams(location.search).get('quick') || ''; } catch (_) {}
    if (!q && /(?:^|[#&?])quick=([a-z]+)/i.test(location.hash || '')) q = RegExp.$1;
    if (!q) return;
    try { history.replaceState(null, '', location.pathname + location.hash.replace(/([#&?])quick=[a-z]+/i, '')); } catch (_) {}
    setTimeout(function () { runQuick(q); }, 500);
  }

  /* =====================================================================
     Task reminders and custom repeat days
     ===================================================================== */
  function taskReminderLabel(t) {
    if (!t || !t.remindAt) return '';
    try { return new Date(t.remindAt).toLocaleString(); } catch (_) { return t.remindAt; }
  }
  async function notify(title, body) {
    try {
      if (window.ThriveNativeNotify && window.ThriveNativeNotify.show) {
        await window.ThriveNativeNotify.show(title, body);
        return;
      }
    } catch (_) {}
    try {
      if (!('Notification' in window) || Notification.permission !== 'granted') return;
      if (navigator.serviceWorker && navigator.serviceWorker.controller) {
        var reg = await navigator.serviceWorker.ready;
        await reg.showNotification(title, { body: body, icon: 'icon-192.png', tag: 'thrive-task' });
      } else new Notification(title, { body: body, icon: 'icon-192.png', tag: 'thrive-task' });
    } catch (e) { console.warn('Task notification', e); }
  }
  function tickReminders() {
    if (!ready() || window.ThriveNativeTaskReminders) return;
    var now = Date.now(), changed = false;
    (db.tasks || []).forEach(function (t) {
      if (!t.remindAt || t.done || t.remindFired) return;
      var due = new Date(t.remindAt).getTime();
      if (!isFinite(due)) return;
      if (now >= due && now - due < 5 * 60 * 1000) {
        t.remindFired = new Date().toISOString();
        changed = true;
        notify('Thrive reminder', t.title + (t.time ? ' at ' + t.time : ''));
      }
    });
    if (changed) save();
  }
  var nativeSyncAt = 0;
  async function syncNativeTaskReminders() {
    if (!ready() || !window.ThriveNativeTaskReminders || !window.ThriveNativeTaskReminders.sync) return;
    var now = Date.now();
    if (now - nativeSyncAt < 4000) return;
    nativeSyncAt = now;
    var list = (db.tasks || []).filter(function (t) {
      return !t.done && t.remindAt && new Date(t.remindAt).getTime() > Date.now() - 60000;
    }).sort(function(a,b){return new Date(a.remindAt)-new Date(b.remindAt);}).slice(0, 60).map(function (t) {
      return { id: t.id, title: t.title, body: t.notes || 'A task you planned in Thrive.', at: t.remindAt };
    });
    try { await window.ThriveNativeTaskReminders.sync(list); } catch (e) { console.warn('Task reminder sync', e); }
  }
  function taskSheet(id) {
    var form = $('#tkForm');
    if (!form) return;
    var task = id ? (db.tasks || []).filter(function (t) { return t.id === id; })[0] : null;
    var repeat = $('#tkRepeat');
    if (repeat && !Array.prototype.some.call(repeat.options, function (o) { return o.value === 'custom'; })) {
      var opt = document.createElement('option');
      opt.value = 'custom';
      opt.textContent = 'Custom days';
      repeat.appendChild(opt);
    }
    var recur = task && task.rid ? (db.recur || []).filter(function (r) { return r.id === task.rid; })[0] : null;
    var selectedDays = recur && Array.isArray(recur.days) ? recur.days : [new Date((task && task.date ? task.date : todayStr()) + 'T12:00:00').getDay()];
    if (repeat && recur && recur.rule === 'custom') repeat.value = 'custom';
    var daysHtml = DAY_NAMES.map(function (n, i) {
      return '<label><input type="checkbox" name="v21day" value="' + i + '" ' + (selectedDays.indexOf(i) >= 0 ? 'checked' : '') + '> ' + n + '</label>';
    }).join('');
    var oldDays = $('#v21TkDays');
    if (oldDays) oldDays.remove();
    if (repeat && repeat.parentElement) {
      repeat.parentElement.insertAdjacentHTML('afterend', '<div class="v21-tk-days" id="v21TkDays"><span>Repeat on</span>' + daysHtml + '</div>');
    }
    var defaultRemind = task && task.remindAt ? task.remindAt : (task && task.date && task.time ? task.date + 'T' + task.time : '');
    var oldRem = $('#v21RemindWrap');
    if (oldRem) oldRem.remove();
    var notes = $('#tkNotes');
    if (notes && notes.parentElement) {
      notes.insertAdjacentHTML('afterend', '<div id="v21RemindWrap"><label for="v21Remind">Reminder (optional)</label><input type="datetime-local" id="v21Remind" value="' + E(defaultRemind) + '"><div class="v21-quick-chips"><button type="button" onclick="v21RemindAtTask()">At task time</button><button type="button" onclick="v21RemindClear()">Clear</button></div></div>');
    }
    var daysWrap = $('#v21TkDays');
    function showDays() {
      if (!daysWrap) return;
      daysWrap.style.display = repeat && repeat.value === 'custom' ? 'flex' : 'none';
    }
    if (repeat) { repeat.onchange = showDays; showDays(); }
    form.dataset.v21TaskId = id || '';
    hookTaskSubmit();
  }
  var taskSubmitHooked = false;
  function hookTaskSubmit() {
    if (taskSubmitHooked) return;
    taskSubmitHooked = true;
    document.addEventListener('submit', function (ev) {
      var form = ev.target;
      if (!form || form.id !== 'tkForm') return;
      var taskId = form.dataset.v21TaskId || '';
      var titleEl = form.querySelector('#tkTitle');
      var dateEl = form.querySelector('#tkDate');
      var remindEl = form.querySelector('#v21Remind');
      var repeatEl = form.querySelector('#tkRepeat');
      var title = titleEl ? titleEl.value.trim() : '';
      var date = dateEl ? dateEl.value : todayStr();
      var remind = remindEl ? remindEl.value : '';
      var rule = repeatEl ? repeatEl.value : '';
      var days = $$('input[name="v21day"]:checked', form).map(function (x) { return Number(x.value); });
      if (!title) return;
      setTimeout(function () {
        var t = taskId ? (db.tasks || []).filter(function (x) { return x.id === taskId; })[0] : (db.tasks || []).slice().reverse().filter(function (x) { return x.title === title && x.date === date; })[0];
        if (t) {
          t.remindAt = remind || '';
          t.remindFired = '';
        }
        if (rule === 'custom' && t) {
          var r = t.rid ? (db.recur || []).filter(function (x) { return x.id === t.rid; })[0] : null;
          if (!r) { r = { id: uidv() }; db.recur = db.recur || []; db.recur.push(r); t.rid = r.id; }
          r.title = title; r.mins = t.mins || ''; r.star = t.star || ''; r.category = t.category || 'Personal';
          r.rule = 'custom'; r.days = days.length ? days : [new Date(date + 'T12:00:00').getDay()];
        }
        save();
        syncNativeTaskReminders();
      }, 120);
    }, true);
  }
  function remindAtTask() {
    var d = $('#tkDate') ? $('#tkDate').value : todayStr();
    var t = $('#tkTime') ? $('#tkTime').value : '';
    var el = $('#v21Remind');
    if (el) el.value = t ? d + 'T' + t : d + 'T09:00';
  }
  function remindClear() { var el = $('#v21Remind'); if (el) el.value = ''; }
  function ensureRecurring() {
    var prev = window.ensureRecurring;
    if (typeof prev !== 'function' || prev.__v21) return;
    var wrapped = function () {
      var out = prev.apply(this, arguments);
      if (!ready()) return out;
      var t = todayStr(), wd = new Date(t + 'T12:00:00').getDay(), added = 0;
      (db.recur || []).forEach(function (r) {
        if (r.rule !== 'custom' || !Array.isArray(r.days) || r.days.indexOf(wd) < 0) return;
        if (r.start && r.start > t) return;
        if (Array.isArray(r.skip) && r.skip.indexOf(t) >= 0) return;
        if ((db.tasks || []).some(function (x) { return x.rid === r.id && x.date === t; })) return;
        db.tasks.push({ id: uidv(), title: r.title || 'Repeating task', mins: r.mins || '', star: r.star || '', category: r.category || 'Personal', date: t, time: r.time || '', notes: r.notes || '', done: false, rid: r.id, created: Date.now() });
        added++;
      });
      if (added) save();
      return out;
    };
    wrapped.__v21 = true;
    window.ensureRecurring = wrapped;
    try { ensureRecurring = wrapped; } catch (_) {}
  }

  /* =====================================================================
     M-Pesa paste helper
     ===================================================================== */
  function parseMpesa(text) {
    var raw = String(text || '').replace(/\u00a0/g, ' ').trim();
    if (!raw) return null;
    var amountMatch = raw.match(/(?:Ksh|KES|Kshs|KSh)\s*([0-9][0-9,]*(?:\.[0-9]{1,2})?)/i) || raw.match(/\b([0-9][0-9,]*\.[0-9]{2})\b/);
    if (!amountMatch) return null;
    var amount = parseFloat(amountMatch[1].replace(/,/g, ''));
    if (!(amount > 0)) return null;
    var received = /(received\s+from|you\s+have\s+received|credited|deposited)/i.test(raw);
    var type = received ? 'Income' : 'Expense';
    var name = '';
    var nameMatch = raw.match(/(?:paid\s+to|sent\s+to|received\s+from|bought\s+from|with)\s+([^,.\n]+?)(?:\s+(?:for\s+account|on|at)\b|[,.\n]|$)/i);
    if (nameMatch) name = nameMatch[1].trim();
    var code = (raw.match(/\b([A-Z0-9]{8,12})\b/) || [])[1] || '';
    var date = todayStr();
    var dm = raw.match(/\b(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})\b/);
    if (dm) {
      var y = Number(dm[3]); if (y < 100) y += 2000;
      var mo = Number(dm[2]), da = Number(dm[1]);
      if (mo > 12 && da <= 12) { var tmp = mo; mo = da; da = tmp; }
      if (mo >= 1 && mo <= 12 && da >= 1 && da <= 31) date = y + '-' + String(mo).padStart(2, '0') + '-' + String(da).padStart(2, '0');
    }
    var category = 'Other';
    if (/airtime|safaricom|bundles|data\s+plan/i.test(raw)) category = 'Airtime';
    else if (/rent|landlord|house/i.test(raw)) category = 'Rent';
    else if (/supermarket|naivas|quickmart|carrefour|chandarana|grocery|groceries/i.test(raw)) category = 'Groceries';
    else if (/matatu|uber|bolt|fuel|petrol|diesel|transport|parking/i.test(raw)) category = 'Transport';
    else if (/kplc|electricity|water|token|utility|utilities/i.test(raw)) category = 'Utilities';
    else if (/netflix|spotify|showmax|subscription|dstv|youtube/i.test(raw)) category = 'Subscriptions';
    else if (/restaurant|food|glovo|uber\s*eats|java|kfc|chicken/i.test(raw)) category = 'Food';
    else if (/school|fees|college|university/i.test(raw)) category = 'Education';
    else if (/hospital|clinic|pharmacy|health/i.test(raw)) category = 'Health';
    var description = name || (type === 'Income' ? 'M-Pesa received' : 'M-Pesa payment');
    var note = 'M-Pesa' + (code ? ' ' + code : '');
    return { amount: amount, type: type, date: date, category: category, description: description, note: note, code: code, account: 'M-Pesa' };
  }
  function fillMpesa(o) {
    if (!o) return;
    try { if (typeof F !== 'undefined') F.type = o.type; } catch (_) {}
    try { if (typeof fed !== 'undefined') fed = null; } catch (_) {}
    try { if (typeof window.finType === 'function') window.finType(o.type); } catch (_) {}
    function set(id, v) { var el = $('#' + id); if (el) el.value = v; }
    set('fa', String(o.amount));
    set('fd', o.date);
    set('fc', o.category);
    set('fx', o.account || 'M-Pesa');
    set('fn', o.description);
    set('fo', o.note);
    try { if (typeof finChips === 'function') finChips(); } catch (_) {}
    say('M-Pesa details filled in. Check them, then tap Save entry.');
  }
  var pendingFinanceAdd = false;
  function ensureFinanceAdd() {
    if ($('#fa')) { pendingFinanceAdd = false; return true; }
    if (typeof window.finTab === 'function') {
      pendingFinanceAdd = false;
      try { window.finTab('add'); return true; } catch (_) {}
    }
    pendingFinanceAdd = true;
    return false;
  }
  function mpesaParse() {
    var el = $('#v21MpesaText');
    var o = parseMpesa(el ? el.value : '');
    if (!o) { say('Could not find an amount in that message. Paste the full M-Pesa SMS and try again.'); return; }
    if (!$('#fa')) {
      ensureFinanceAdd();
      setTimeout(function () { fillMpesa(o); }, 220);
    } else fillMpesa(o);
  }
  function enhanceFinance() {
    var fx = $('#main .fx');
    if (!fx || $('#v21Mpesa')) return;
    var isV23 = fx.classList && fx.classList.contains('v23-fin');
    var mount = $('#v23MpesaMount');
    if (isV23 && !mount) return; // v23 shows the paste card only on the Entries tab
    var card = document.createElement('section');
    card.className = 'fx-card v21-mpesa';
    card.id = 'v21Mpesa';
    card.innerHTML = '<h3>Paste an M-Pesa message</h3><p class="muted small" style="margin:0 0 8px">Paste the SMS, then check the details before saving. Nothing is sent anywhere.</p><textarea id="v21MpesaText" placeholder="e.g. QGH7XXXX Confirmed. Ksh1,200.00 sent to NAIVAS SUPERMARKET on 4/12/26 at 6:12 PM." aria-label="M-Pesa message"></textarea><div class="v21-quick-chips"><button type="button" class="alt" onclick="v21MpesaParse()">Read message</button><button type="button" onclick="var e=document.getElementById(\'v21MpesaText\');if(e)e.value=\'\'">Clear</button></div>';
    if (mount) mount.appendChild(card);
    else {
      var tabs = $('#main .fn-tabs');
      if (tabs && tabs.parentElement) tabs.insertAdjacentElement('afterend', card);
      else fx.appendChild(card);
    }
    if (pendingFinanceAdd) setTimeout(function () { ensureFinanceAdd(); }, 60);
  }

  /* =====================================================================
     Global search
     ===================================================================== */
  function searchAll(q) {
    var term = String(q || '').trim().toLowerCase();
    if (!term) return [];
    var out = [];
    (db.tasks || []).forEach(function (t) {
      var hay = [t.title, t.notes, t.category, t.date].join(' ').toLowerCase();
      if (hay.indexOf(term) >= 0) out.push({ kind: 'Task', id: t.id, title: t.title || 'Task', sub: (t.date || '') + (t.done ? ' - done' : '') + (t.category ? ' - ' + t.category : '') });
    });
    (db.notes || []).forEach(function (n) {
      var body = stripHtml(n.html || n.body || '');
      var hay = [n.title, body, n.category, (n.tags || []).join(' '), n.date].join(' ').toLowerCase();
      if (hay.indexOf(term) >= 0) out.push({ kind: 'Note', id: n.id, title: n.title || 'Untitled note', sub: (n.date || '') + (n.category ? ' - ' + n.category : '') + (body ? ' - ' + body.slice(0, 90) : '') });
    });
    (db.finance || []).forEach(function (x) {
      var hay = [x.description, x.cat, x.acct, x.note, x.date, x.type, x.amount].join(' ').toLowerCase();
      if (hay.indexOf(term) >= 0) out.push({ kind: 'Money', id: x.id, title: (x.description || x.cat || 'Money entry'), sub: (x.date || '') + ' - ' + (x.type || '') + ' - ' + money(x.amount) });
    });
    habits().forEach(function (h) {
      if ((h.title || '').toLowerCase().indexOf(term) >= 0) out.push({ kind: 'Habit', id: h.id, title: h.title, sub: habitStreak(h) + '-day streak' });
    });
    return out.slice(0, 60);
  }
  function searchResultsHtml(q) {
    var results = searchAll(q);
    if (!String(q || '').trim()) return '<p class="muted small" style="margin:10px 2px">Search tasks, notes, money and habits. Try a word, a person or an amount.</p>';
    if (!results.length) return '<p class="muted small" style="margin:10px 2px">No matches for "' + E(q) + '".</p>';
    return results.map(function (r) {
      return '<button type="button" class="v21-sr" data-kind="' + E(r.kind) + '" data-id="' + E(r.id) + '"><span class="k">' + E(r.kind) + '</span><span><b>' + E(r.title) + '</b><small>' + E(r.sub) + '</small></span></button>';
    }).join('');
  }
  function renderSearch(q) {
    var box = $('#v21SearchResults');
    if (box) box.innerHTML = searchResultsHtml(q);
  }
  function openSearch(q) {
    var overlay = $('#v21Search');
    if (!overlay) {
      overlay = document.createElement('div');
      overlay.id = 'v21Search';
      overlay.className = 'v21-search-overlay';
      overlay.setAttribute('role', 'dialog');
      overlay.setAttribute('aria-modal', 'true');
      overlay.setAttribute('aria-label', 'Search Thrive');
      overlay.innerHTML = '<div class="v21-search-card"><div class="v21-search-row"><input id="v21SearchInput" type="search" placeholder="Search tasks, notes, money, habits" aria-label="Search everything"><button type="button" class="line" onclick="v21CloseSearch()">Close</button></div><div class="v21-search-results" id="v21SearchResults"></div></div>';
      document.body.appendChild(overlay);
      overlay.addEventListener('click', function (e) {
        if (e.target === overlay) closeSearch();
        var b = e.target.closest ? e.target.closest('.v21-sr') : null;
        if (b) searchGo(b.dataset.kind, b.dataset.id);
      });
      var input = $('#v21SearchInput');
      if (input) input.addEventListener('input', function () { renderSearch(input.value); });
      document.addEventListener('keydown', function (e) {
        if (e.key === 'Escape' && $('#v21Search')) closeSearch();
        if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); openSearch(); }
      });
    }
    overlay.style.display = 'flex';
    var inp = $('#v21SearchInput');
    if (inp) { inp.value = q || ''; renderSearch(inp.value); setTimeout(function () { inp.focus(); }, 30); }
  }
  function closeSearch() { var el = $('#v21Search'); if (el) el.style.display = 'none'; }
  function searchGo(kind, id) {
    closeSearch();
    if (kind === 'Task') {
      try { if (typeof go === 'function') go('dashboard'); } catch (_) {}
      setTimeout(function () { try { if (typeof tkOpen === 'function') tkOpen(id); } catch (_) {} }, 180);
    } else if (kind === 'Note') {
      try { if (typeof go === 'function') go('journal'); } catch (_) {}
      setTimeout(function () { try { if (typeof noteOpen === 'function') noteOpen(id); else { jn = id; rerender('journal'); } } catch (_) {} }, 180);
    } else if (kind === 'Money') {
      try { if (typeof go === 'function') go('finance'); } catch (_) {}
      setTimeout(function () { try { if (typeof finEdit === 'function') finEdit(id); } catch (_) {} }, 180);
    } else if (kind === 'Habit') {
      try { if (typeof go === 'function') go('dashboard'); } catch (_) {}
      setTimeout(function () { var h = $('#v21-habits'); if (h) h.scrollIntoView({ behavior: 'smooth', block: 'center' }); }, 180);
    }
  }
  function ensureSearchButton() {
    var row = $('#app .top .row');
    if (!row || $('#v21SearchBtn')) return;
    var b = document.createElement('button');
    b.type = 'button';
    b.id = 'v21SearchBtn';
    b.className = 'line';
    b.setAttribute('aria-label', 'Search everything');
    b.textContent = 'Search';
    b.onclick = function () { openSearch(); };
    row.insertBefore(b, row.firstChild);
  }

  /* =====================================================================
     Journal tools: templates, tags and on this day
     ===================================================================== */
  var TEMPLATES = {
    gratitude: '<h2>Gratitude</h2><p>Three things I am grateful for today:</p><ul><li>&nbsp;</li><li>&nbsp;</li><li>&nbsp;</li></ul><p>One person who helped me:</p><p>&nbsp;</p>',
    weekly: '<h2>Weekly goals</h2><p><b>This week I want to:</b></p><ul><li>&nbsp;</li><li>&nbsp;</li><li>&nbsp;</li></ul><p><b>One thing I will protect time for:</b></p><p>&nbsp;</p>',
    reflection: '<h2>Daily reflection</h2><p><b>What went well?</b></p><p>&nbsp;</p><p><b>What was hard?</b></p><p>&nbsp;</p><p><b>One small next step:</b></p><p>&nbsp;</p>',
    win: '<h2>One small win</h2><p>Today I noticed:</p><p>&nbsp;</p><p>Why it matters:</p><p>&nbsp;</p>'
  };
  function journalToolsHtml(n) {
    var tags = (n.tags || []).map(function (t) {
      return '<span class="v21-tag">' + E(t) + '<button type="button" onclick="v21RemoveTag(\'' + E(t).replace(/'/g, "\\'") + '\')" aria-label="Remove tag ' + E(t) + '">&times;</button></span>';
    }).join('');
    var md = todayStr().slice(5);
    var otd = (db.notes || []).filter(function (x) {
      return x.id !== n.id && String(x.date || '').slice(5) === md && String(x.date || '').slice(0, 4) !== todayStr().slice(0, 4);
    }).sort(function (a, b) { return String(b.date).localeCompare(String(a.date)); }).slice(0, 5);
    var otdHtml = otd.length ? otd.map(function (x) {
      return '<button type="button" class="v21-otd" onclick="v21OpenNote(\'' + E(x.id) + '\')"><b>' + E(x.title || 'Untitled note') + '</b><small>' + E(x.date) + ' - ' + E(stripHtml(x.body || x.html || '').slice(0, 90)) + '</small></button>';
    }).join('') : '<p class="muted small" style="margin:0">No entries from this day in earlier years yet.</p>';
    return '<div class="v21-journal-tools" id="v21JournalTools"><div class="v21-tools-head"><h2>Journal tools</h2><span class="muted small">Templates and tags</span></div><div class="v21-template-row"><button type="button" class="line" onclick="v21JournalTemplate(\'gratitude\')">Gratitude</button><button type="button" class="line" onclick="v21JournalTemplate(\'weekly\')">Weekly goals</button><button type="button" class="line" onclick="v21JournalTemplate(\'reflection\')">Reflection</button><button type="button" class="line" onclick="v21JournalTemplate(\'win\')">Small win</button></div><div class="v21-tag-row">' + (tags || '<span class="muted small">No tags yet.</span>') + '<input id="v21TagInput" maxlength="40" placeholder="Add a tag" aria-label="Add a tag"><button type="button" class="line" onclick="v21AddTag()">Add</button></div><div class="v21-onthisday"><h3>On this day</h3>' + otdHtml + '</div></div>';
  }
  function enhanceJournal() {
    if (!ready()) return;
    var doc = $('#thriveJournalDoc');
    if (!doc) return;
    var n = (db.notes || []).filter(function (x) { return x.id === jn; })[0];
    if (!n) return;
    var wrap = $('#main .tj-wrap') || $('#main .nb');
    if (!wrap) return;
    var tools = $('#v21JournalTools');
    if (!tools) {
      var host = $('#main .tj-side') || (wrap.querySelector('.tj-col') || wrap);
      var holder = document.createElement('div');
      holder.innerHTML = journalToolsHtml(n);
      tools = holder.firstElementChild;
      var books = host.querySelector('.tj-books');
      if (books) host.insertBefore(tools, books);
      else host.insertBefore(tools, host.firstChild);
      var tagInput = $('#v21TagInput');
      if (tagInput) tagInput.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); addTag(); } });
    } else if (tools.dataset.note !== String(jn)) {
      tools.outerHTML = journalToolsHtml(n);
      tools = $('#v21JournalTools');
      if (tools) tools.dataset.note = String(jn);
      var ti = $('#v21TagInput');
      if (ti) ti.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); addTag(); } });
    }
    if (tools) tools.dataset.note = String(jn);
  }
  function insertTemplate(kind) {
    var html = TEMPLATES[kind] || TEMPLATES.reflection;
    var n = (db.notes || []).filter(function (x) { return x.id === jn; })[0];
    if (!n) {
      n = { id: uidv(), title: '', body: '', html: '', date: todayStr(), upd: todayStr(), category: 'Reflection', tags: [] };
      db.notes.unshift(n);
      jn = n.id;
      save();
      rerender('journal');
      setTimeout(function () { insertTemplate(kind); }, 120);
      return;
    }
    var doc = $('#thriveJournalDoc');
    if (doc) {
      doc.focus();
      try {
        var sel = window.getSelection();
        var range = document.createRange();
        range.selectNodeContents(doc);
        range.collapse(false);
        sel.removeAllRanges();
        sel.addRange(range);
        document.execCommand('insertHTML', false, html);
        doc.dispatchEvent(new Event('input', { bubbles: true }));
      } catch (e) { doc.innerHTML += html; }
      try { if (typeof thriveJournalSave === 'function') thriveJournalSave(false); } catch (_) {}
    } else {
      n.html = (n.html || '') + html;
      n.body = stripHtml(n.html);
      save();
      rerender('journal');
    }
    say('Template added.');
  }
  function addTag() {
    var input = $('#v21TagInput');
    var n = (db.notes || []).filter(function (x) { return x.id === jn; })[0];
    if (!input || !n) return;
    var raw = input.value.trim();
    if (!raw) return;
    var tags = raw.split(',').map(function (x) { return x.trim().replace(/[^\w \-]/g, '').slice(0, 24); }).filter(Boolean);
    n.tags = Array.isArray(n.tags) ? n.tags : [];
    tags.forEach(function (t) { if (n.tags.indexOf(t) < 0 && n.tags.length < 12) n.tags.push(t); });
    save();
    try { if (typeof thriveJournalSave === 'function') thriveJournalSave(false); } catch (_) {}
    rerender('journal');
  }
  function removeTag(tag) {
    var n = (db.notes || []).filter(function (x) { return x.id === jn; })[0];
    if (!n) return;
    n.tags = (n.tags || []).filter(function (t) { return t !== tag; });
    save();
    rerender('journal');
  }
  function openNote(id) {
    try { if (typeof noteOpen === 'function') { noteOpen(id); return; } } catch (_) {}
    try { jn = id; rerender('journal'); } catch (_) {}
  }

  /* =====================================================================
     Settings: export, import and account deletion
     ===================================================================== */
  function csvCell(v) {
    var s = String(v == null ? '' : v);
    return '"' + s.replace(/"/g, '""') + '"';
  }
  function download(name, text, mime) {
    try {
      if (typeof window.ThriveNativeSave === 'function') {
        window.ThriveNativeSave(name, mime || 'text/plain', text).then(function () { say('File ready to save or share.'); }).catch(function (e) { say('Could not save the file: ' + (e.message || e)); });
        return;
      }
      var blob = new Blob([text], { type: mime || 'text/plain' });
      var url = URL.createObjectURL(blob);
      var a = Object.assign(document.createElement('a'), { href: url, download: name });
      document.body.appendChild(a);
      a.click();
      setTimeout(function () { a.remove(); URL.revokeObjectURL(url); }, 5000);
      say('Download started.');
    } catch (e) { say('Could not export: ' + (e.message || e)); }
  }
  function exportJSON() {
    if (!ready()) return;
    try { if (typeof exportData === 'function') { exportData(); return; } } catch (_) {}
    download('thrive-backup-' + todayStr() + '.json', JSON.stringify(db, null, 2), 'application/json');
  }
  function exportCSV() {
    if (!ready()) return;
    var rows = [['section', 'id', 'date', 'title', 'detail', 'amount', 'extra']];
    (db.tasks || []).forEach(function (t) {
      rows.push(['tasks', t.id, t.date, t.title, (t.notes || '') + (t.done ? ' [done]' : ''), '', JSON.stringify({ category: t.category, time: t.time, mins: t.mins, star: t.star, rid: t.rid, remindAt: t.remindAt, doneAt: t.doneAt })]);
    });
    (db.notes || []).forEach(function (n) {
      rows.push(['notes', n.id, n.date, n.title, stripHtml(n.html || n.body || ''), '', JSON.stringify({ category: n.category, tags: n.tags || [], html: n.html || '', upd: n.upd, pin: n.pin })]);
    });
    (db.finance || []).forEach(function (x) {
      rows.push(['finance', x.id, x.date, x.description || x.cat, x.note || '', x.amount, JSON.stringify({ type: x.type, category: x.cat, account: x.acct, goal: x.goal, rid: x.rid })]);
    });
    Object.keys(db.health || {}).forEach(function (d) {
      var h = db.health[d] || {};
      rows.push(['health', d, d, 'Daily health', '', '', JSON.stringify(h)]);
    });
    (db.workouts || []).forEach(function (w) {
      rows.push(['workouts', w.id, w.date, w.name || 'Workout', w.note || '', w.kcal || '', JSON.stringify({ minutes: w.minutes, kind: w.kind, source: w.source })]);
    });
    (db.meals || []).forEach(function (m) {
      rows.push(['meals', m.id, m.date, m.kind || 'Meal', m.food || '', '', JSON.stringify({ note: m.note })]);
    });
    habits().forEach(function (h) {
      rows.push(['habits', h.id, h.created || '', h.title, '', '', JSON.stringify({ days: h.days, log: h.log, streak: habitStreak(h) })]);
    });
    Object.keys(db.bud || {}).forEach(function (c) {
      rows.push(['budgets', c, '', c, 'Monthly limit', db.bud[c], '']);
    });
    (db.finRec || []).forEach(function (r) {
      rows.push(['recurring_money', r.id, r.last || '', r.description || r.cat, r.type || '', r.amount, JSON.stringify({ freq: r.freq, paused: r.paused, dom: r.dom, goal: r.goal })]);
    });
    (db.recur || []).forEach(function (r) {
      rows.push(['recurring_tasks', r.id, '', r.title, r.rule || '', '', JSON.stringify({ days: r.days, wd: r.wd, mins: r.mins, category: r.category })]);
    });
    rows.push(['profile', '', '', db.profile.name || '', '', '', JSON.stringify({ profile: db.profile, settings: db.set || {}, weeklyReview: db.weeklyReview || null })]);
    var csv = rows.map(function (r) { return r.map(csvCell).join(','); }).join('\r\n');
    download('thrive-all-data-' + todayStr() + '.csv', csv, 'text/csv');
  }
  function icsEsc(v) {
    return String(v == null ? '' : v).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
  }
  function icsDate(s, add) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || ''));
    if (!m) return '';
    var d = new Date(+m[1], +m[2] - 1, +m[3]);
    if (add) d.setDate(d.getDate() + add);
    return d.getFullYear() + String(d.getMonth() + 1).padStart(2, '0') + String(d.getDate()).padStart(2, '0');
  }
  function icsFold(line) {
    var out = '', s = String(line);
    while (s.length > 73) { out += s.slice(0, 73) + '\r\n '; s = s.slice(73); }
    return out + s;
  }
  var ICS_DAYS = ['SU', 'MO', 'TU', 'WE', 'TH', 'FR', 'SA'];
  function recurRule(r) {
    if (!r || !r.rule) return '';
    if (r.rule === 'daily') return 'FREQ=DAILY';
    if (r.rule === 'weekdays') return 'FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR';
    if (r.rule === 'custom' && Array.isArray(r.days) && r.days.length) {
      var days = r.days.map(function (d) { return ICS_DAYS[d]; }).filter(Boolean);
      if (days.length === 7) return 'FREQ=DAILY';
      if (days.length) return 'FREQ=WEEKLY;BYDAY=' + days.join(',');
    }
    if (typeof r.wd === 'number') return 'FREQ=WEEKLY;BYDAY=' + ICS_DAYS[r.wd];
    return '';
  }
  function exportICSV21() {
    if (!ready()) { say('Sign in first.'); return; }
    var from = todayStr();
    var tasks = (db.tasks || []).filter(function (t) {
      return t && !t.done && /^\d{4}-\d{2}-\d{2}$/.test(String(t.date || '')) && t.date >= from;
    }).sort(function (a, b) { return a.date < b.date ? -1 : a.date > b.date ? 1 : 0; });
    if (!tasks.length) { say('No open tasks from today onwards to add to your calendar.'); return; }
    var stamp = new Date().toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
    var lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Thrive//Personal planner//EN', 'CALSCALE:GREGORIAN', 'METHOD:PUBLISH', 'X-WR-CALNAME:Thrive tasks'];
    var seen = {};
    var count = 0;
    tasks.forEach(function (t) {
      if (t.rid) {
        if (seen[t.rid]) return;
        seen[t.rid] = true;
      }
      var start = icsDate(t.date), end = icsDate(t.date, 1);
      if (!start) return;
      var recur = t.rid ? (db.recur || []).filter(function (r) { return r.id === t.rid; })[0] : null;
      lines.push('BEGIN:VEVENT');
      lines.push('UID:' + String(t.rid || t.id || (t.date + '-' + (t.title || ''))).replace(/[^A-Za-z0-9._-]/g, '') + '@thrive');
      lines.push('DTSTAMP:' + stamp);
      lines.push('DTSTART;VALUE=DATE:' + start);
      lines.push('DTEND;VALUE=DATE:' + end);
      lines.push('SUMMARY:' + icsEsc(t.title || 'Thrive task'));
      var desc = [t.category || 'Personal', t.mins ? t.mins + ' minutes' : '', t.star ? 'Important' : '', recur ? 'Repeats in Thrive' : ''].filter(Boolean).join(' - ');
      lines.push('DESCRIPTION:' + icsEsc(desc));
      var rr = recurRule(recur);
      if (rr) lines.push('RRULE:' + rr);
      if (recur && Array.isArray(recur.skip) && recur.skip.length) {
        var ex = recur.skip.map(function (d) { return icsDate(d); }).filter(Boolean);
        if (ex.length) lines.push('EXDATE;VALUE=DATE:' + ex.join(','));
      }
      lines.push('STATUS:CONFIRMED');
      lines.push('TRANSP:TRANSPARENT');
      lines.push('END:VEVENT');
      count++;
    });
    lines.push('END:VCALENDAR');
    download('thrive-tasks.ics', lines.map(icsFold).join('\r\n') + '\r\n', 'text/calendar');
    say(count + ' calendar item' + (count === 1 ? '' : 's') + ' ready. Repeating tasks keep their repeat rule.');
  }
  function importFile(file) {
    if (!file) return;
    file.text().then(function (text) {
      var data = JSON.parse(text);
      if (!data || !data.profile || !Array.isArray(data.tasks)) throw new Error('That file does not look like a Thrive backup.');
      if (!confirm('Replace all current Thrive data with this backup? Export a copy first if you are unsure.')) return;
      db = data;
      migrate();
      save();
      rerender(currentPage());
      say('Backup imported.');
    }).catch(function (e) { say('Could not import that backup: ' + (e.message || e)); });
  }
  async function deleteStorageFolder(prefix) {
    if (!supabaseClient || !prefix) return;
    var bucket = supabaseClient.storage.from('journal');
    var files = [];
    async function walk(path) {
      var res = await bucket.list(path, { limit: 1000 });
      if (res.error) return;
      for (var i = 0; i < (res.data || []).length; i++) {
        var item = res.data[i];
        var p = path ? path + '/' + item.name : item.name;
        if (item.id === null || item.metadata === null) await walk(p);
        else files.push(p);
      }
    }
    await walk(prefix);
    for (var i = 0; i < files.length; i += 100) {
      await bucket.remove(files.slice(i, i + 100));
    }
  }
  async function deleteAccount() {
    if (!ready()) return;
    if (!confirm('Delete your Thrive account and all data? This removes tasks, notes, money, health, workouts, habits and stored journal files. It cannot be undone.')) return;
    var typed = prompt('Type DELETE to confirm account deletion.');
    if (typed !== 'DELETE') { say('Account deletion cancelled.'); return; }
    try {
      if (typeof cloudMode !== 'undefined' && cloudMode && typeof supabaseClient !== 'undefined' && supabaseClient) {
        var s = await supabaseClient.auth.getSession();
        var user = s && s.data && s.data.session && s.data.session.user;
        if (user) {
          await supabaseClient.from('thrive_items').delete().eq('user_id', user.id);
          await supabaseClient.from('user_data').delete().eq('user_id', user.id);
          await deleteStorageFolder(user.id);
          try { await supabaseClient.functions.invoke('delete-account', { body: { confirm: 'DELETE' } }); } catch (e) { console.warn('Auth account deletion function', e); }
        }
        try { await supabaseClient.auth.signOut(); } catch (_) {}
      } else {
        var usersMap = typeof users === 'function' ? users() : {};
        delete usersMap[email];
        localStorage.setItem('thrive_demo_users', JSON.stringify(usersMap));
        localStorage.removeItem('thrive_demo_session');
      }
      try { localStorage.removeItem('thrive_cache_' + email); } catch (_) {}
      try { if (typeof window.ThriveMediaClear === 'function') await window.ThriveMediaClear(); } catch (_) {}
      say('Your data was deleted. Signing out.');
      setTimeout(function () { location.reload(); }, 500);
    } catch (e) {
      say('Could not delete everything: ' + (e.message || e) + '. Please try again or contact support.');
    }
  }
  function settingsCardHtml() {
    return '<section class="card s12 v21-data" id="v21-data"><h2>Backup, export and account</h2><p class="muted small" style="margin:0 0 8px">Download everything as JSON or CSV, import a backup, or delete your account and stored files.</p><div class="v21-data-actions"><button type="button" class="btn" onclick="v21ExportJSON()">Download JSON</button><button type="button" class="btn" onclick="v21ExportCSV()">Download CSV</button><button type="button" class="btn" onclick="v21ImportClick()">Import JSON</button></div><input id="v21ImportFile" type="file" accept="application/json,.json" style="display:none"><div class="v21-danger"><p class="muted small" style="margin:0 0 8px">Deleting your account removes your Thrive data and journal files. This cannot be undone.</p><button type="button" onclick="v21DeleteAccount()">Delete account and data</button></div></section>';
  }
  function enhanceSettings() {
    var grid = $('#main .grid');
    if (!grid || $('#v21-data')) return;
    grid.insertAdjacentHTML('beforeend', settingsCardHtml());
    var input = $('#v21ImportFile');
    if (input) input.addEventListener('change', function () { importFile(input.files && input.files[0]); input.value = ''; });
  }

  /* =====================================================================
     Health Connect
     ===================================================================== */
  var hcState = { available: false, authorized: false, message: '', lastSync: '' };
  function hcCardHtml() {
    var bridge = !!(window.ThriveHealthConnect && window.ThriveHealthConnect.status);
    var status = hcState.available ? (hcState.authorized ? 'Connected' : 'Not allowed yet') : (bridge ? 'Checking' : 'Android app only');
    var note = hcState.message || (bridge ? 'Steps, sleep and resting heart rate can arrive from Health Connect.' : 'Health Connect is available in the installed Android app. On this device you can still log by hand.');
    return '<section class="fx-card v21-hc" id="v21-hc"><h3>Health Connect</h3><div class="v21-hc-status"><span class="v21-badge">' + E(status) + '</span>' + (hcState.lastSync ? '<span class="muted small">Last sync ' + E(hcState.lastSync) + '</span>' : '') + '</div><p class="muted small" style="margin:8px 0">' + E(note) + '</p><div class="v21-quick-chips">' + (bridge ? '<button type="button" class="alt" onclick="v21HcConnect()">Allow Health Connect</button><button type="button" onclick="v21HcSync()">Sync now</button>' : '') + '</div></section>';
  }
  function enhanceHealth() {
    var fx = $('#main .fx');
    if (!fx || $('#v21-hc')) return;
    var card = document.createElement('section');
    card.className = 'fx-card v21-hc';
    card.id = 'v21-hc';
    card.innerHTML = hcCardHtml().replace(/^<section[^>]*>/, '').replace(/<\/section>$/, '');
    var anchor = $('#main .fx-hero') || $('#main .fx-tabs');
    if (anchor && anchor.parentElement) anchor.insertAdjacentElement('afterend', card);
    else fx.insertBefore(card, fx.firstChild);
    hcRefresh();
  }
  async function hcRefresh() {
    if (!window.ThriveHealthConnect || !window.ThriveHealthConnect.status) { hcState.available = false; hcPaint(); return; }
    try {
      var s = await window.ThriveHealthConnect.status();
      hcState.available = !!(s && s.available);
      hcState.authorized = !!(s && (s.authorized || s.granted));
      hcState.message = (s && s.message) || '';
      hcState.lastSync = (s && s.lastSync) || '';
      hcPaint();
    } catch (e) { hcState.available = false; hcState.message = 'Health Connect could not be checked.'; hcPaint(); }
  }
  function hcPaint() {
    var card = $('#v21-hc');
    if (!card) return;
    card.innerHTML = hcCardHtml().replace(/^<section[^>]*>/, '').replace(/<\/section>$/, '');
  }
  async function hcConnect() {
    if (!window.ThriveHealthConnect || !window.ThriveHealthConnect.requestPermissions) { say('Health Connect is available in the Android app.'); return; }
    try {
      var r = await window.ThriveHealthConnect.requestPermissions();
      hcState.authorized = !!(r && (r.authorized || r.granted));
      hcState.available = true;
      hcState.message = (r && r.message) || (hcState.authorized ? 'Allowed. Tap Sync now.' : 'Health Connect was not allowed.');
      hcPaint();
      if (hcState.authorized) await hcSync();
    } catch (e) { say('Could not connect Health Connect: ' + (e.message || e)); }
  }
  async function hcSync() {
    if (!window.ThriveHealthConnect || !window.ThriveHealthConnect.read) { say('Health Connect is available in the Android app.'); return false; }
    try {
      var res = await window.ThriveHealthConnect.read(7);
      var days = (res && (res.days || res.data)) || [];
      var changed = 0;
      days.forEach(function (day) {
        var d = day.date || day.day;
        if (!d || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return;
        var h = db.health[d] = db.health[d] || {};
        if (day.steps > 0) h.steps = Math.max(num(h.steps), Math.round(num(day.steps)));
        if (day.sleep > 0) h.sleep = Math.round(num(day.sleep) * 10) / 10;
        if (day.hrRest > 0) { h.rhr = Math.round(num(day.hrRest)); h.hrRest = h.rhr; }
        if (day.hrLast > 0) h.hrLast = Math.round(num(day.hrLast));
        if (day.hrMin > 0) h.hrMin = Math.round(num(day.hrMin));
        if (day.hrMax > 0) h.hrMax = Math.round(num(day.hrMax));
        changed++;
      });
      if (changed) save();
      hcState.lastSync = new Date().toLocaleString();
      hcState.message = changed ? 'Updated ' + changed + ' day' + (changed === 1 ? '' : 's') + ' from Health Connect.' : 'No new Health Connect records were found.';
      hcPaint();
      if (currentPage() === 'health' || currentPage() === 'workout') rerender(currentPage());
      say(hcState.message);
      return true;
    } catch (e) { say('Health Connect sync failed: ' + (e.message || e)); return false; }
  }
  var hcAutoBusy = false;
  async function hcAuto() {
    if (hcAutoBusy || !window.ThriveHealthConnect || !window.ThriveHealthConnect.status) return;
    var last = Number(localStorage.getItem('thrive_hc_last_auto') || 0);
    if (Date.now() - last < 15 * 60 * 1000) return;
    hcAutoBusy = true;
    try {
      var s = await window.ThriveHealthConnect.status();
      if (s && (s.authorized || s.granted)) {
        var ok = await hcSync();
        if (ok) localStorage.setItem('thrive_hc_last_auto', String(Date.now()));
      }
    } catch (_) {}
    hcAutoBusy = false;
  }

  /* =====================================================================
     Today cards
     ===================================================================== */
  function placeAfter(anchor, el) {
    if (anchor && anchor.parentElement) anchor.insertAdjacentElement('afterend', el);
    else {
      var grid = $('#main .grid');
      if (grid) grid.appendChild(el);
    }
  }
  function ensureCard(id, html, afterId) {
    var card = $('#' + id);
    if (card) {
      if (card.__v21Html !== html) { card.outerHTML = html; card = $('#' + id); }
    } else {
      var holder = document.createElement('div');
      holder.innerHTML = html;
      card = holder.firstElementChild;
      var anchor = afterId ? $('#' + afterId) : null;
      if (!anchor) anchor = $('#tk-card');
      placeAfter(anchor, card);
    }
    if (card) card.__v21Html = html;
  }
  function refreshTodayCards() {
    if (currentPage() !== 'dashboard') return;
    ensureCard('v21-quick', quickCardHtml(), 'tk-card');
    ensureCard('v21-habits', habitCardHtml(), 'v21-quick');
    ensureCard('v21-weekly', weeklyCardHtml(), 'v21-habits');
  }
  function enhanceToday() { if (currentPage() === 'dashboard') refreshTodayCards(); }

  /* =====================================================================
     AI context and local commands
     ===================================================================== */
  function aiContext() {
    var h = habits();
    var done = h.filter(function (x) { return habitDone(x, todayStr()); }).length;
    var bud = Object.keys(db.bud || {}).map(function (c) { return c + ' ' + db.bud[c]; }).slice(0, 6).join('; ');
    var wr = db.weeklyReview && db.weeklyReview.text ? db.weeklyReview.text : '';
    return 'Habits today: ' + done + '/' + h.length + '. ' + (bud ? 'Monthly budgets: ' + bud + '. ' : '') + (wr ? 'Last weekly reflection: ' + wr : '');
  }
  function hookAI() {
    var prevSys = window.aiSys;
    if (typeof prevSys === 'function' && !prevSys.__v21) {
      var sys = function () {
        var base = '';
        try { base = prevSys.apply(this, arguments) || ''; } catch (_) {}
        try { return base + '\n\n' + aiContext(); } catch (_) { return base; }
      };
      sys.__v21 = true;
      window.aiSys = sys;
      try { aiSys = sys; } catch (_) {}
    }
    var prevLocal = window.aiLocal;
    if (typeof prevLocal === 'function' && !prevLocal.__v21) {
      var local = function (t) {
        var s = String(t || '').trim();
        var m;
        if ((m = s.match(/^add\s+habit\s+(.+)/i))) {
          var title = m[1].replace(/\s+/g, ' ').trim().slice(0, 80);
          if (!title) return 'What should the habit be called?';
          habits().push({ id: uidv(), title: title, days: [0, 1, 2, 3, 4, 5, 6], created: todayStr(), log: {} });
          save(); if (currentPage() === 'dashboard') rerender('dashboard');
          return 'Added the habit "' + title + '". It appears on Today with a gentle streak.';
        }
        if (/^(log\s+)?(a\s+)?(glass\s+of\s+)?water$/i.test(s) || /^i\s+drank\s+water$/i.test(s)) {
          var d = todayStr(); var hh = db.health[d] = db.health[d] || {}; hh.water = num(hh.water) + 1; save();
          return 'Logged a glass of water. You have ' + hh.water + ' today.';
        }
        if ((m = s.match(/^search\s+(.+)/i))) { openSearch(m[1]); return 'Searching for "' + m[1] + '".'; }
        if (/^budgets?$/i.test(s)) {
          var b = Object.keys(db.bud || {}).map(function (c) { return c + ': ' + money(db.bud[c]); });
          return b.length ? 'Your monthly budgets: ' + b.join('; ') + '. Open Finances > Budgets to change them.' : 'No budgets set yet. Open Finances > Budgets and add a monthly limit.';
        }
        if (/^habits?$/i.test(s)) {
          var list = habits();
          return list.length ? list.map(function (x) { return x.title + ' (' + habitStreak(x) + '-day streak)'; }).join('; ') : 'No habits yet. Say "add habit Walk 20 minutes" to start one.';
        }
        if (/^weekly review$/i.test(s)) {
          var st = weeklyStats();
          return 'Last 7 days: ' + st.tasksDone + ' tasks done, ' + st.workouts + ' workouts, journal streak ' + st.journalStreak + ' days, net money ' + money(st.net) + '. Open Today for the full weekly review.';
        }
        return prevLocal.apply(this, arguments);
      };
      local.__v21 = true;
      window.aiLocal = local;
      try { aiLocal = local; } catch (_) {}
    }
  }

  /* =====================================================================
     Render hooks
     ===================================================================== */
  function enhanceAll() {
    if (!ready()) return;
    try { ensureMigrated(); } catch (e) { console.warn('v21 migrate', e); }
    try { ensureSearchButton(); } catch (_) {}
    try { enhanceToday(); } catch (e) { console.warn('Today v21', e); }
    try { if (currentPage() === 'journal') enhanceJournal(); } catch (e) { console.warn('Journal v21', e); }
    try { if (currentPage() === 'finance') enhanceFinance(); } catch (e) { console.warn('Finance v21', e); }
    try { if (currentPage() === 'settings') enhanceSettings(); } catch (e) { console.warn('Settings v21', e); }
    try { if (currentPage() === 'health' || currentPage() === 'workout') enhanceHealth(); } catch (e) { console.warn('Health v21', e); }
    try { tickReminders(); } catch (_) {}
  }
  var renderHooked = false;
  function hookRender() {
    var prev = window.render;
    if (!renderHooked && typeof prev === 'function' && !prev.__v21) {
      var wrapped = function (p) {
        var out = prev.apply(this, arguments);
        try { enhanceAll(); } catch (e) { console.warn('Render v21', e); }
        return out;
      };
      wrapped.__v21 = true;
      window.render = wrapped;
      try { render = wrapped; } catch (_) {}
      renderHooked = true;
    }
  }
  function hookTaskOpen() {
    var prev = window.tkOpen;
    if (typeof prev !== 'function' || prev.__v21) return;
    var wrapped = function (id) {
      var out = prev.apply(this, arguments);
      setTimeout(function () { try { taskSheet(id); } catch (e) { console.warn('Task reminder form', e); } }, 40);
      return out;
    };
    wrapped.__v21 = true;
    window.tkOpen = wrapped;
    try { tkOpen = wrapped; } catch (_) {}
  }
  function hookRenderLater() {
    hookRender();
    hookTaskOpen();
    ensureRecurring();
    hookAI();
    try { window.thriveExportICS = exportICSV21; } catch (_) {}
  }

  function boot() {
    try { hookRenderLater(); } catch (_) {}
    try { if (ready()) migrate(); } catch (e) { console.warn('v21 migrate', e); }
    try { ensureSearchButton(); } catch (_) {}
    try { enhanceAll(); } catch (_) {}
    try { syncNativeTaskReminders(); } catch (_) {}
    setTimeout(function () { try { hookRenderLater(); } catch (_) {} try { enhanceAll(); } catch (_) {} try { handleQuickParam(); } catch (_) {} }, 800);
    setTimeout(function () { try { hookRenderLater(); } catch (_) {} try { enhanceAll(); } catch (_) {} }, 2500);
    setTimeout(function () { try { hcAuto(); } catch (_) {} }, 3500);
    setInterval(function () { if (!document.hidden) { try { enhanceAll(); } catch (_) {} try { syncNativeTaskReminders(); } catch (_) {} } }, 15000);
    setInterval(function () { if (!document.hidden) { try { tickReminders(); } catch (_) {} } }, 20000);
    document.addEventListener('visibilitychange', function () {
      if (!document.hidden) { try { enhanceAll(); } catch (_) {} try { syncNativeTaskReminders(); } catch (_) {} try { hcAuto(); } catch (_) {} }
    });
    window.addEventListener('thrive-quick-add', function (e) { runQuick(e && e.detail && e.detail.type); });
    document.addEventListener('submit', function (e) {
      if (e.target && e.target.id === 'thrivePinForm') {
        setTimeout(function () { try { enhanceAll(); } catch (_) {} }, 400);
        setTimeout(function () { try { enhanceAll(); } catch (_) {} }, 1200);
      }
    }, true);
    var mainEl = $('#main');
    if (mainEl) {
      new MutationObserver(function () {
        if (currentPage() === 'finance' && $('#main .fn-tabs') && !$('#v21Mpesa')) {
          try { enhanceFinance(); } catch (_) {}
        }
      }).observe(mainEl, { childList: true, subtree: true });
    }
  }

  /* Public API used by the HTML and the Android bridge. */
  window.thriveV21 = {
    version: VERSION,
    migrate: migrate,
    openSearch: openSearch,
    closeSearch: closeSearch,
    weeklyStats: weeklyStats,
    weeklyReflect: weeklyReflect,
    exportJSON: exportJSON,
    exportCSV: exportCSV,
    exportICS: exportICSV21,
    deleteAccount: deleteAccount,
    healthConnect: { refresh: hcRefresh, connect: hcConnect, sync: hcSync, auto: hcAuto },
    runQuick: runQuick
  };
  window.v21ToggleHabit = toggleHabit;
  window.v21AddHabit = addHabit;
  window.v21WeeklyReflect = weeklyReflect;
  window.v21QuickWater = quickWater;
  window.v21QuickTask = quickTask;
  window.v21QuickExpense = quickExpense;
  window.v21OpenSearch = openSearch;
  window.v21CloseSearch = closeSearch;
  window.v21MpesaParse = mpesaParse;
  window.v21RemindAtTask = remindAtTask;
  window.v21RemindClear = remindClear;
  window.v21JournalTemplate = insertTemplate;
  window.v21AddTag = addTag;
  window.v21RemoveTag = removeTag;
  window.v21OpenNote = openNote;
  window.v21ExportJSON = exportJSON;
  window.v21ExportCSV = exportCSV;
  window.v21ImportClick = function () { var i = $('#v21ImportFile'); if (i) i.click(); };
  window.v21DeleteAccount = deleteAccount;
  window.v21HcConnect = hcConnect;
  window.v21HcSync = hcSync;

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', boot, { once: true });
  else boot();
})();
