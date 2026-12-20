/* Thrive v24
   - Health & Move hub: Today, Workouts (live timer), Meals, Trends
   - Clock > Focus for the installed Android app (hidden when no native bridge)
   - Mouse-wheel scrolling that scrolls the panel under the pointer first
   Additive layer: loaded after v23.css / v23.js. */
(function () {
  'use strict';

  var VERSION = '25.0.1';
  try { window.THRIVE_BUILD = VERSION; } catch (_) {}
  function $(s, r) { return (r || document).querySelector(s); }
  function $$(s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]; }); }
  function num(v) { var n = parseFloat(v); return isFinite(n) ? n : 0; }
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function pad2(n) { return String(n).padStart(2, '0'); }
  function dbx() { try { return typeof db !== 'undefined' && db ? db : null; } catch (_) { return null; } }
  function save() { try { persist(); } catch (e) { console.error('Thrive v24 save', e); } }
  function rerender(p) { try { window.render(p || (typeof page !== 'undefined' ? page : 'health')); } catch (e) { console.error('Thrive v24 render', e); } }
  function say(m) { try { if (typeof msg === 'function') msg(m); else if (typeof toast === 'function') toast(m); } catch (_) { try { console.log(m); } catch (__) {} } }
  function todayStr() { var d = new Date(); return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
  function dayStr(off) { var d = new Date(); d.setDate(d.getDate() + (off || 0)); return d.getFullYear() + '-' + pad2(d.getMonth() + 1) + '-' + pad2(d.getDate()); }
  function fmtNum(n) { n = Math.round(num(n)); try { return n.toLocaleString('en-US'); } catch (_) { return String(n); } }
  function shortNum(n) {
    n = num(n);
    if (n >= 1000000) return (n / 1000000).toFixed(1).replace(/\.0$/, '') + 'm';
    if (n >= 1000) return (n / 1000).toFixed(n >= 10000 ? 0 : 1).replace(/\.0$/, '') + 'k';
    if (Math.abs(n - Math.round(n)) > 0.04) return n.toFixed(1);
    return String(Math.round(n));
  }
  function mmss(totalSec) {
    totalSec = Math.max(0, Math.floor(num(totalSec)));
    var h = Math.floor(totalSec / 3600), m = Math.floor(totalSec % 3600 / 60), s = totalSec % 60;
    return (h ? h + ':' + pad2(m) : pad2(m)) + ':' + pad2(s);
  }
  function dateLabel(ds) {
    if (!ds) return '';
    if (ds === todayStr()) return 'Today';
    if (ds === dayStr(-1)) return 'Yesterday';
    var d = new Date(ds + 'T12:00:00'); if (isNaN(d.getTime())) return ds;
    var sameYear = d.getFullYear() === new Date().getFullYear();
    try { return d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' }); } catch (_) { return ds; }
  }
  function shortDayLabel(ds) {
    if (ds === todayStr()) return 'Today';
    var d = new Date(ds + 'T12:00:00'); if (isNaN(d.getTime())) return ds;
    try { return d.toLocaleDateString(undefined, { weekday: 'short' }); } catch (_) { return ds; }
  }
  function dateLine() {
    try { return new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' }).toUpperCase(); }
    catch (_) { return todayStr(); }
  }
  function weightKg() { try { if (typeof window.thriveWeightKg === 'function') { var w = num(window.thriveWeightKg()); if (w > 20) return w; } } catch (_) {} return 70; }
  function uid() { try { if (typeof window.uid === 'function' && window.uid!==uid) return window.uid(); } catch (_) {} try { if (crypto.randomUUID) return crypto.randomUUID(); } catch (_) {} return 'v25' + Date.now() + Math.floor(Math.random() * 1000000); }
  function closeSheetSafe() { try { if (typeof closeSheet === 'function') closeSheet(true); } catch (_) {} }

  /* ============================================================
     A. Mouse wheel: scroll the panel under the pointer first
     ============================================================ */
  function installWheel() {
    window.addEventListener('wheel', function (e) {
      if (e.ctrlKey || e.defaultPrevented) return;
      if (!dbx()) return;
      var dy = e.deltaY, dx = e.deltaX;
      if (e.deltaMode === 1) { dy *= 16; dx *= 16; } else if (e.deltaMode === 2) { dy *= window.innerHeight; dx *= window.innerWidth; }
      if (!dy && !dx) return;
      var x = e.clientX, y = e.clientY;
      var t = null;
      try { if (document.elementFromPoint && x != null) t = document.elementFromPoint(x, y); } catch (_) {}
      if (!t) t = e.target;
      if (!t || t.nodeType !== 1) t = t && t.parentElement; if (!t) return;
      if (t.closest && t.closest('select, option')) return;
      var modal = t.closest && t.closest('.v24-sheet-backdrop, #v23Modal, .v23-modal, #hwpop, #v10-ring-pop, #aip');
      if (t.classList && t.classList.contains('v24-sheet-backdrop')) { var sh = t.querySelector('.v24-sheet'); if (sh) t = sh; }
      var el = t, handled = false, contained = false;
      while (el && el !== document.body && el !== document.documentElement) {
        var cs; try { cs = window.getComputedStyle(el); } catch (_) { break; }
        var canY = /(auto|scroll|overlay)/.test(cs.overflowY) && el.scrollHeight > el.clientHeight + 1;
        var canX = /(auto|scroll|overlay)/.test(cs.overflowX) && el.scrollWidth > el.clientWidth + 1;
        var wantY = !!dy && Math.abs(dy) >= Math.abs(dx);
        var forceContain = modal || el.hasAttribute('data-v24-contain');
        if (canY && (wantY || !canX)) {
          var roomY = dy > 0 ? (el.scrollHeight - el.clientHeight - el.scrollTop) : el.scrollTop;
          if (roomY > 1) {
            try { el.scrollBy({ top: dy, behavior: 'instant' }); } catch (_) { el.scrollTop = el.scrollTop + dy; }
            handled = true; break;
          }
          if (forceContain || /(contain|strict)/.test(cs.overscrollBehaviorY || '')) { contained = true; break; }
        } else if (canX && dx) {
          var roomX = dx > 0 ? (el.scrollWidth - el.clientWidth - el.scrollLeft) : el.scrollLeft;
          if (roomX > 1) {
            try { el.scrollBy({ left: dx, behavior: 'instant' }); } catch (_) { el.scrollLeft = el.scrollLeft + dx; }
            handled = true; break;
          }
          if (forceContain || /(contain|strict)/.test(cs.overscrollBehaviorX || '')) { contained = true; break; }
        }
        el = el.parentElement;
      }
      if (!handled && modal) contained = true;
      if (handled || contained) {
        e.preventDefault();
        try { e.stopPropagation(); } catch (_) {}
      }
    }, { capture: true, passive: false });
  }

  /* ============================================================
     B. Move data helpers
     ============================================================ */
  var KINDS = {
    walk: ['🚶', 'Walk', 3.5], run: ['🏃', 'Run', 9.8], cycle: ['🚴', 'Cycle', 7.5], hike: ['🥾', 'Hike', 6],
    strength: ['🏋', 'Strength', 5], yoga: ['🧘', 'Yoga', 2.5], other: ['✚', 'Other', 4]
  };
  var MEAL_KINDS = ['Breakfast', 'Lunch', 'Dinner', 'Snack'];
  function mealIcon(kind) {
    var k = String(kind || '').toLowerCase();
    if (k.indexOf('breakfast') === 0) return '🍳';
    if (k.indexOf('lunch') === 0) return '🥗';
    if (k.indexOf('dinner') === 0) return '🍲';
    if (k.indexOf('snack') === 0) return '🍎';
    return '🍽';
  }
  function kindOf(kind, name) {
    if (KINDS[kind]) return KINDS[kind];
    var keys = Object.keys(KINDS);
    for (var i = 0; i < keys.length; i++) if (KINDS[keys[i]][1] === name) return KINDS[keys[i]];
    return KINDS.other;
  }
  var M = {
    page: null, tab: 'today', mealKind: '', quickTab: 'steps', live: null, summary: null,
    steps: { checked: false, available: false, granted: false, enabled: false, today: -1 },
    hc: { checked: false, available: false, authorized: false, message: '' }
  };
  var LIVE_KEY = 'thrive_v24_live';
  function goals() {
    try {
      if (typeof window.thriveFitGoals === 'function') {
        var g = window.thriveFitGoals();
        if (g) { g.steps = num(g.steps) || 8000; g.active = num(g.active) || 30; g.water = num(g.water) || 8; g.sleep = num(g.sleep) || 8; g.kcal = num(g.kcal) || 400; return g; }
      }
    } catch (_) {}
    var d = dbx() || {}; d.fit = d.fit || {}; d.fit.goals = Object.assign({ steps: 8000, active: 30, water: 8, sleep: 8, kcal: 400 }, d.fit.goals || {});
    return d.fit.goals;
  }
  function workouts() { var d = dbx(); if (!d) return []; d.workouts = Array.isArray(d.workouts) ? d.workouts : []; return d.workouts; }
  function readHealth(date) { var d = dbx(); return (d && d.health && d.health[date]) || {}; }
  function healthDay(date) { var d = dbx(); d.health = d.health || {}; return d.health[date] = d.health[date] || {}; }
  function workoutsOn(date) { return workouts().filter(function (w) { return w && w.date === date; }); }
  function activeMinFor(date) {
    var mins = workoutsOn(date).reduce(function (a, w) { return a + num(w.minutes); }, 0) + num(readHealth(date).phoneActive);
    return Math.round(mins);
  }
  function kcalFor(date) {
    var ws = workoutsOn(date), h = readHealth(date);
    var wSteps = ws.reduce(function (a, w) { return a + num(w.steps); }, 0);
    return Math.round(ws.reduce(function (a, w) { return a + num(w.kcal); }, 0) + Math.max(0, num(h.steps) - wSteps) * 0.0005 * weightKg());
  }
  function sortedWorkouts() {
    return workouts().slice().sort(function (a, b) {
      var ka = String((b && b.date) || '') + '|' + String((b && b.createdAt) || '');
      var kb = String((a && a.date) || '') + '|' + String((a && a.createdAt) || '');
      return ka < kb ? -1 : ka > kb ? 1 : 0;
    });
  }
  function mealsOn(date) {
    var d = dbx(); return (Array.isArray(d && d.meals) ? d.meals : []).filter(function (m) { return m && m.date === date; });
  }
  function recentFoods(n) {
    var d = dbx(); var all = Array.isArray(d && d.meals) ? d.meals.slice() : [];
    all.sort(function (a, b) { return String((b.date || '') + (b.id || '')).localeCompare(String((a.date || '') + (a.id || ''))); });
    var out = [];
    all.forEach(function (m) { if (m && m.food && out.length < n && !out.some(function (x) { return x.food === m.food; })) out.push(m); });
    return out;
  }
  function weekData() {
    var out = [];
    for (var i = -6; i <= 0; i++) {
      var ds = dayStr(i), h = readHealth(ds);
      out.push({ date: ds, h: h, steps: Math.round(num(h.steps)), active: activeMinFor(ds), workouts: workoutsOn(ds).length, water: Math.round(num(h.water)), sleep: num(h.sleep) });
    }
    return out;
  }
  function stepsSourceText(h) {
    var s = String((h && h.stepsSource) || '');
    if (s === 'allday') return 'phone all-day';
    if (s === 'phone') return 'this phone';
    if (s === 'hc' || /health connect/i.test(s)) return 'Health Connect';
    if (s === 'manual') return 'manual';
    var src = String((h && h.source) || '');
    if (/health connect/i.test(src)) return 'Health Connect';
    if (/watch/i.test(src) && !num(h.phoneSteps)) return src;
    return '';
  }
  function live() { if (M.live) return M.live; try {
    var raw = localStorage.getItem(LIVE_KEY);
    if (raw) { var l = JSON.parse(raw); if (l && l.startedAt && l.kind) { M.live = l; startGeo(); } }
  } catch (_) {} return M.live; }
  function saveLive() { try { if (M.live) localStorage.setItem(LIVE_KEY, JSON.stringify(M.live)); else localStorage.removeItem(LIVE_KEY); } catch (_) {} }
  function liveElapsedMs(l) { l = l || live(); if (!l) return 0; return Math.max(0, num(l.accMs) + (l.pausedAt ? 0 : Date.now() - num(l.startedAt))); }
  function haversine(lat1, lng1, lat2, lng2) {
    var R = 6371, toRad = Math.PI / 180;
    var dLat = (lat2 - lat1) * toRad, dLng = (lng2 - lng1) * toRad;
    var a = Math.sin(dLat / 2) * Math.sin(dLat / 2) + Math.cos(lat1 * toRad) * Math.cos(lat2 * toRad) * Math.sin(dLng / 2) * Math.sin(dLng / 2);
    return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
  }
  function startGeo() {
    var l = M.live; if (!l || !navigator.geolocation) return;
    if (!/^(walk|run|cycle|hike)$/.test(l.kind)) return;
    try { if (l.geoWatch != null) navigator.geolocation.clearWatch(l.geoWatch); } catch (_) {}
    l._gps = l._gps === 'ok' ? 'ok' : 'finding';
    try {
      l.geoWatch = navigator.geolocation.watchPosition(function (pos) {
        var cur = M.live; if (!cur) return;
        var lat = pos.coords.latitude, lng = pos.coords.longitude;
        cur._gps = 'ok';
        if (!cur.pausedAt && cur._last) {
          var d = haversine(cur._last.lat, cur._last.lng, lat, lng);
          if (d >= 0.003 && d < 0.25) { cur.km = Math.round((num(cur.km) + d) * 1000) / 1000; saveLive(); }
        }
        cur._last = { lat: lat, lng: lng };
      }, function () { var cur = M.live; if (cur) cur._gps = 'off'; }, { enableHighAccuracy: true, maximumAge: 3000, timeout: 15000 });
    } catch (_) { l._gps = 'off'; }
  }
  function stopGeo() { var l = M.live; if (l && l.geoWatch != null) { try { navigator.geolocation.clearWatch(l.geoWatch); } catch (_) {} l.geoWatch = null; } }

  /* ============================================================
     C. Small charts
     ============================================================ */
  function barChart(vals, labels, goal, todayArr) {
    var w = 340, h = 150, L = 8, R = 8, T = 18, B = 26;
    var mx = Math.max(goal || 1, Math.max.apply(null, vals.concat([1]))) * 1.18;
    var innerW = w - L - R, n = vals.length, slot = innerW / n, bw = Math.min(30, slot * 0.56);
    var baseY = h - B, plotH = baseY - T;
    var out = '<svg class="mv-chart" viewBox="0 0 ' + w + ' ' + h + '" role="img" aria-label="Last 7 days">';
    vals.forEach(function (v, i) {
      v = num(v);
      var bh = clamp(v / mx, 0, 1) * plotH;
      var x = L + slot * i + (slot - bw) / 2, y = baseY - bh;
      var hit = goal && v >= goal;
      var rx = Math.min(7, bw / 2, Math.max(1.5, bh / 2));
      out += '<rect class="bar' + (hit ? ' hit' : '') + (todayArr && todayArr[i] ? ' today' : '') + '" x="' + x.toFixed(1) + '" y="' + y.toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + Math.max(bh, v > 0 ? 3 : 0).toFixed(1) + '" rx="' + rx.toFixed(1) + '"><title>' + esc(labels[i] + ': ' + shortNum(v)) + '</title></rect>';
      if (v > 0) out += '<text x="' + (x + bw / 2).toFixed(1) + '" y="' + Math.max(10, y - 4).toFixed(1) + '" text-anchor="middle">' + esc(shortNum(v)) + '</text>';
      out += '<text x="' + (L + slot * i + slot / 2).toFixed(1) + '" y="' + (h - 8) + '" text-anchor="middle">' + esc(labels[i]) + '</text>';
    });
    if (goal && goal <= mx) {
      var gy = baseY - (goal / mx) * plotH;
      out += '<line class="goal-line" x1="' + L + '" x2="' + (w - R) + '" y1="' + gy.toFixed(1) + '" y2="' + gy.toFixed(1) + '"/>';
    }
    out += '<line x1="' + L + '" x2="' + (w - R) + '" y1="' + baseY + '" y2="' + baseY + '" stroke="var(--line)" stroke-width="1"/></svg>';
    return out;
  }

  /* ============================================================
     D. Health & Move hub
     ============================================================ */
  function heroLine(pct, steps) {
    if (pct >= 1) return 'Step goal reached — anything else is a bonus.';
    if (steps <= 0) return 'A short walk counts. Start where you are.';
    if (pct >= 0.75) return 'Almost at your step goal for today.';
    if (pct >= 0.4) return "You're building momentum today.";
    return 'Every step you log is a small win.';
  }
  function typeIcon(kind, name) { return kindOf(kind, name)[0]; }
  function workoutRow(w, compact) {
    var k = kindOf(w.kind, w.name);
    var bits = [dateLabel(w.date), num(w.minutes) + ' min'];
    if (num(w.distanceKm) > 0) bits.push(num(w.distanceKm).toFixed(2) + ' km');
    if (w.effort) bits.push(w.effort);
    if (w.feel) bits.push('Felt ' + w.feel);
    return '<div class="mv-row"><span class="ic" aria-hidden="true">' + k[0] + '</span><span class="txt"><b>' + esc(w.name || k[1]) + '</b><small>' + esc(bits.join(' · ')) + '</small>' + (w.notes ? '<span class="note">' + esc(w.notes) + '</span>' : '') + '</span>' +
      (compact ? '' : '<button type="button" class="mv-icon-btn" data-mv="del-workout" data-id="' + esc(w.id) + '" aria-label="Delete ' + esc(w.name || k[1]) + '">✕</button>') + '</div>';
  }
  function mealRow(m, withDate) {
    var bits = (m.kind || 'Meal') + (withDate ? ' · ' + dateLabel(m.date) : '');
    return '<div class="mv-row"><span class="ic" aria-hidden="true">' + mealIcon(m.kind) + '</span><span class="txt"><b>' + esc(m.food || 'Meal') + '</b><small>' + esc(bits) + (m.note ? ' · ' + esc(m.note) : '') + '</small></span>' +
      '<button type="button" class="mv-icon-btn" data-mv="del-meal" data-id="' + esc(m.id) + '" aria-label="Delete ' + esc(m.food || 'meal') + '">✕</button></div>';
  }

  function moveInner() {
    var tabs = [['today', 'Today'], ['workouts', 'Workouts'], ['meals', 'Meals'], ['trends', 'Trends']];
    var title = M.tab === 'workouts' ? 'Workouts' : M.tab === 'meals' ? 'Meals' : M.tab === 'trends' ? 'Trends' : 'Today';
    var sub = M.tab === 'workouts' ? 'Start, follow and finish a workout — big timer, just the numbers that matter.'
      : M.tab === 'meals' ? 'Log meals simply. No calorie targets, no scoring.'
      : M.tab === 'trends' ? 'Your last 7 days at a glance. Patterns, not perfection.'
      : 'Steps, workouts, water and meals in one calm place.';
    return '<div class="mv-top"><div><div class="eyebrow">HEALTH &amp; MOVE</div><h1>' + title + '</h1><p class="sub">' + esc(sub) + '</p></div>' +
      '<div class="mv-tabs" role="tablist" aria-label="Health and Move sections">' +
      tabs.map(function (t) { return '<button type="button" role="tab" aria-selected="' + (M.tab === t[0] ? 'true' : 'false') + '" class="' + (M.tab === t[0] ? 'on' : '') + '" data-mv="mtab" data-t="' + t[0] + '">' + t[1] + '</button>'; }).join('') +
      '</div></div><div class="mv-body">' + (M.tab === 'workouts' ? workoutsTab() : M.tab === 'meals' ? mealsTab() : M.tab === 'trends' ? trendsTab() : todayTab()) + '</div>';
  }

  function todayTab() {
    var g = goals(), t = todayStr(), h = readHealth(t);
    var steps = Math.round(num(h.steps)), goalSteps = num(g.steps) || 8000;
    var pct = clamp(steps / goalSteps, 0, 1);
    var water = Math.round(num(h.water)), wGoal = num(g.water) || 8;
    var act = activeMinFor(t), aGoal = num(g.active) || 30;
    var ws = workoutsOn(t);
    var ringC = 2 * Math.PI * 86, off = ringC * (1 - pct);
    var src = stepsSourceText(h);

    var hero = '<section class="mv-card mv-hero">' +
      '<div class="mv-ring" role="img" aria-label="' + fmtNum(steps) + ' of ' + fmtNum(goalSteps) + ' steps today">' +
        '<svg viewBox="0 0 204 204" aria-hidden="true"><circle class="mv-ring-track" cx="102" cy="102" r="86" fill="none" stroke-width="14"/>' +
        '<circle class="mv-ring-val" cx="102" cy="102" r="86" fill="none" stroke="var(--blue)" stroke-width="14" stroke-linecap="round" stroke-dasharray="' + ringC.toFixed(1) + '" stroke-dashoffset="' + off.toFixed(1) + '" style="--mv-c:' + off.toFixed(1) + ';transform:rotate(-90deg);transform-origin:102px 102px"/></svg>' +
        '<div class="mv-ring-c"><b>' + fmtNum(steps) + '</b><span>of ' + fmtNum(goalSteps) + ' steps</span><em>' + (pct >= 1 ? 'Goal reached ✓' : Math.round(pct * 100) + '% of goal') + '</em></div>' +
      '</div>' +
      '<div class="mv-hero-side">' +
        '<div class="mv-hello"><span class="lbl">' + esc(dateLine()) + '</span><h2>' + esc(heroLine(pct, steps)) + '</h2></div>' +
        '<div class="mv-hero-stats">' +
          '<div class="mv-tile"><span class="lbl">Active min</span><b>' + act + '<small> / ' + aGoal + '</small></b><div class="mv-bar' + (act >= aGoal ? ' good' : '') + '"><i style="width:' + clamp(aGoal ? act / aGoal * 100 : 0, 0, 100).toFixed(0) + '%"></i></div><p class="sub">' + ws.length + ' workout' + (ws.length === 1 ? '' : 's') + ' today</p></div>' +
          '<div class="mv-tile"><span class="lbl">Water</span><b>' + water + '<small> / ' + wGoal + ' glasses</small></b><div class="mv-bar' + (water >= wGoal ? ' good' : '') + '"><i style="width:' + clamp(wGoal ? water / wGoal * 100 : 0, 0, 100).toFixed(0) + '%"></i></div><div class="mv-water"><button type="button" data-mv="water" data-d="1">+1 glass</button><button type="button" class="minus" data-mv="water" data-d="-1" aria-label="Remove one glass"' + (water <= 0 ? ' disabled' : '') + '>−</button></div></div>' +
          '<div class="mv-tile"><span class="lbl">Workouts</span><b>' + ws.length + '<small> today</small></b><p class="sub">' + (ws.length ? fmtNum(ws.reduce(function (a, w) { return a + num(w.minutes); }, 0)) + ' min logged' : 'None yet — start when ready') + '</p><p class="sub">' + fmtNum(kcalFor(t)) + ' kcal</p></div>' +
        '</div>' +
        '<div class="mv-source"><i class="mv-dot' + (h.stepsSource ? '' : ' off') + '"></i><span>Steps from phone + Health Connect' + (src ? ' · ' + esc(src) : '') + '</span></div>' +
      '</div></section>';

    var actions = '<div class="mv-actions"><button type="button" class="mv-big-btn" data-mv="start-workout">' + (live() ? '● Resume live workout' : '▶ Start Workout') + '</button><button type="button" class="mv-big-btn alt" data-mv="quicklog">＋ Quick Log</button></div>';

    var wk = weekData();
    var days = wk.map(function (x) {
      var ratio = clamp(x.steps / goalSteps, 0, 1);
      var cls = x.steps >= goalSteps ? 'hit' : x.steps > 0 ? (ratio >= 0.5 ? 'mid' : 'low') : 'none';
      var isToday = x.date === t;
      var sub2 = x.workouts ? x.workouts + ' workout' + (x.workouts > 1 ? 's' : '') : x.active ? x.active + 'm active' : x.water ? x.water + ' glasses' : '&nbsp;';
      return '<button type="button" class="mv-day ' + cls + (isToday ? ' today' : '') + '" data-mv="day" data-date="' + x.date + '" aria-label="' + esc(dateLabel(x.date) + ', ' + fmtNum(x.steps) + ' steps. Tap to edit.') + '">' +
        '<span class="d">' + esc(shortDayLabel(x.date)) + '</span><span class="num">' + (x.steps > 0 ? shortNum(x.steps) : '—') + '</span>' +
        '<span class="mv-daybar"><i style="width:' + (ratio * 100).toFixed(0) + '%"></i></span><span class="sub">' + sub2 + '</span></button>';
    }).join('');
    var weekCard = '<section class="mv-card mv-week"><div class="mv-card-head"><div><h2>Last 7 days</h2><p class="sub">Tap any day to edit steps, water and more.</p></div><span class="mv-pill">' + fmtNum(goalSteps) + ' step goal</span></div>' +
      '<div class="mv-days">' + days + '</div>' +
      '<div class="mv-legend"><span><i class="hit"></i>Goal met</span><span><i class="mid" style="background:var(--blue)"></i>Halfway+</span><span><i></i>Started</span></div></section>';

    var lw = sortedWorkouts()[0];
    var lastCard = '<section class="mv-card"><div class="mv-card-head"><h2>Last workout</h2><button type="button" class="mv-link" data-mv="mtab" data-t="workouts">All workouts</button></div>' +
      (lw ? '<div class="mv-list" style="margin-top:4px">' + workoutRow(lw, true) + '</div>' : '<div class="mv-empty"><span class="big">🏃</span><p>No workouts yet. Start one and Thrive keeps the time, distance and effort.</p><button type="button" class="mv-btn alt" data-mv="start-workout">Start a workout</button></div>') + '</section>';

    var tm = mealsOn(t);
    var mealsCard = '<section class="mv-card"><div class="mv-card-head"><h2>Meals today</h2><button type="button" class="mv-link" data-mv="mtab" data-t="meals">Open meals</button></div>' +
      (tm.length ? '<p class="sub">' + tm.length + ' logged today</p><div class="mv-mealsum">' + tm.slice(0, 6).map(function (m) { return '<span class="mv-pill">' + esc(mealIcon(m.kind) + ' ' + (m.food || 'Meal')) + '</span>'; }).join('') + (tm.length > 6 ? '<span class="mv-pill">+' + (tm.length - 6) + ' more</span>' : '') + '</div>'
        : '<div class="mv-empty"><span class="big">🥗</span><p>Nothing logged yet today. Add a meal when you eat — no scoring.</p><button type="button" class="mv-btn alt" data-mv="add-meal">Add a meal</button></div>') + '</section>';

    var activeDays = wk.filter(function (x) { return x.steps >= goalSteps || x.active >= (num(g.active) || 30) || x.workouts > 0; }).length;
    var stepDays = wk.filter(function (x) { return x.steps >= goalSteps; }).length;
    var activeThisWeek = wk.reduce(function (a, x) { return a + x.active; }, 0);
    var motivate = activeDays >= 5 ? 'Strong, steady week. Keep the rhythm gentle.'
      : activeDays >= 2 ? 'Good consistency. One more active day keeps the streak going.'
      : 'Every active day counts. A short walk today starts the week.';
    var consistCard = '<section class="mv-card mv-consist"><div class="mv-card-head"><h2>Consistency</h2><span class="mv-pill' + (activeDays >= 4 ? ' good' : '') + '">This week</span></div>' +
      '<div class="mv-bigline"><b>' + activeDays + '</b><span>of 7 days active</span></div>' +
      '<div class="mv-goalrow"><span>Days at step goal</span><b>' + stepDays + ' of 7</b></div><div class="mv-bar big good"><i style="width:' + (stepDays / 7 * 100).toFixed(0) + '%"></i></div>' +
      '<div class="mv-goalrow"><span>Active minutes logged</span><b>' + activeThisWeek + ' min</b></div><div class="mv-bar big"><i style="width:' + clamp(activeThisWeek / ((num(g.active) || 30) * 7) * 100, 0, 100).toFixed(0) + '%"></i></div>' +
      '<p class="mv-note">' + esc(motivate) + '</p></section>';

    return hero + actions + weekCard + '<div class="mv-grid2">' + lastCard + mealsCard + consistCard + connectionCard() + '</div>';
  }

  function connectionCard() {
    var NS = window.ThriveNativeSteps, HC = window.ThriveHealthConnect;
    var s = M.steps, hc = M.hc, g = goals();
    var phoneTxt = !NS ? 'Available in the Thrive Android app. On this device use +500 in Quick Log.'
      : !s.checked ? 'Checking…'
      : !s.available ? 'This phone has no built-in step sensor.'
      : s.enabled ? 'On — counting all day with your phone, even when Thrive is closed.'
      : 'Off — turn it on to count all day, even when Thrive is closed.';
    if (NS && s.checked && s.available && s.today > 0 && s.enabled) phoneTxt += ' Today: ' + fmtNum(Math.round(s.today)) + ' steps.';
    var phoneBtn = (NS && s.checked && s.available) ? '<button type="button" class="mv-btn ' + (s.enabled ? 'line' : 'alt') + '" data-mv="steps-toggle">' + (s.enabled ? 'Turn off' : 'Turn on') + '</button>' : '';
    var hcTxt = !HC ? 'Available in the Thrive Android app. Steps, sleep and resting heart rate can sync from Health Connect.'
      : !hc.checked ? 'Checking…'
      : !hc.available ? (hc.message || 'Health Connect is not available on this phone.')
      : hc.authorized ? 'Connected — steps, sleep and resting heart rate can sync.' + (hc.message ? ' ' + hc.message : '')
      : (hc.message || 'Not allowed yet. Connect to bring in steps, sleep and heart rate.');
    var hcBtns = '';
    if (HC && hc.checked && hc.available) {
      if (!hc.authorized) hcBtns += '<button type="button" class="mv-btn alt" data-mv="hc-connect">Connect</button>';
      hcBtns += '<button type="button" class="mv-btn line" data-mv="hc-sync">Sync 7 days</button>';
    }
    return '<section class="mv-card"><div class="mv-card-head"><h2>Steps &amp; connections</h2><span class="mv-pill">Phone + Health Connect</span></div>' +
      '<p class="sub">Steps from phone + Health Connect feed one daily total. Syncing keeps the higher step count — water and weight you typed are never overwritten.</p>' +
      '<div class="mv-conn-rows">' +
        '<div class="mv-conn-row"><div class="txt"><b>Phone steps</b><small>' + esc(phoneTxt) + '</small></div><div class="mv-conn-actions">' + phoneBtn + '</div></div>' +
        '<div class="mv-conn-row"><div class="txt"><b>Health Connect</b><small>' + esc(hcTxt) + '</small></div><div class="mv-conn-actions">' + hcBtns + '</div></div>' +
      '</div><p class="mv-note">Current goals: ' + fmtNum(g.steps) + ' steps · ' + g.active + ' active min · ' + g.water + ' glasses of water. Change them in Trends.</p></section>';
  }

  function paintMove() {
    if (typeof page === 'undefined' || (page !== 'health' && page !== 'workout')) return;
    var main = $('#main'); if (!main) return;
    var y = 0; try { y = window.scrollY || window.pageYOffset || 0; } catch (_) {}
    main.innerHTML = '<div class="v24-move">' + moveInner() + '</div>';
    try { window.scrollTo(0, y); } catch (_) {}
    if (M.tab === 'today') { if (!M.steps.checked) refreshStepsState(false); if (!M.hc.checked) refreshHcState(false); }
  }

  /* ============================================================
     E. Workouts, live session and finish summary
     ============================================================ */
  function summaryCard(w) {
    var k = kindOf(w.kind, w.name);
    var detail = num(w.minutes) + ' min' + (num(w.distanceKm) > 0 ? ' · ' + num(w.distanceKm).toFixed(2) + ' km' : '') + ' · Effort: ' + (w.effort || '—') + ' · Felt: ' + (w.feel || '—') + (w.notes ? ' · ' + w.notes : '');
    return '<section class="mv-saved" id="mvSaved"><span class="ic" aria-hidden="true">✓</span><div><b>' + esc(k[1] + ' saved') + '</b><small>' + esc(detail) + '</small></div><button type="button" class="mv-link" data-mv="clear-summary">Done</button></section>';
  }
  function workoutsTab() {
    var out = '';
    if (M.summary) out += summaryCard(M.summary);
    if (M.live) {
      out += liveCard();
    } else {
      out += '<section class="mv-card"><div class="mv-card-head"><div><h2>Start a workout</h2><p class="sub">Pick a type — the timer and metrics stay big and simple.</p></div><button type="button" class="mv-link" data-mv="log-workout">Log past workout</button></div>' +
        '<div class="mv-kinds">' + Object.keys(KINDS).map(function (k) { var v = KINDS[k]; return '<button type="button" class="mv-kind" data-mv="begin" data-k="' + k + '"><span class="ico" aria-hidden="true">' + v[0] + '</span>' + esc(v[1]) + '</button>'; }).join('') + '</div></section>';
      var wkDates = {}; weekData().forEach(function (x) { wkDates[x.date] = 1; });
      var ws = sortedWorkouts().filter(function (x) { return wkDates[x.date]; });
      var mins = weekData().reduce(function (a, x) { return a + x.active; }, 0);
      var km = ws.reduce(function (a, x) { return a + num(x.distanceKm); }, 0);
      out += '<section class="mv-card"><h2>This week</h2><div class="mv-stats3"><div><b>' + ws.length + '</b><span>workouts</span></div><div><b>' + mins + '</b><span>active minutes</span></div><div><b>' + (km ? km.toFixed(1) : '0') + '</b><span>km moved</span></div></div></section>';
    }
    var list = sortedWorkouts();
    out += '<section class="mv-card"><div class="mv-card-head"><h2>Recent workouts</h2>' + (list.length ? '<span class="mv-pill">' + list.length + ' saved</span>' : '') + '</div>' +
      (list.length ? '<div class="mv-list">' + list.slice(0, 12).map(function (x) { return workoutRow(x, false); }).join('') + '</div>' + (list.length > 12 ? '<p class="mv-note">Showing the latest 12 of ' + list.length + ' saved workouts.</p>' : '')
        : '<div class="mv-empty"><span class="big">💪</span><p>Nothing here yet. Finished workouts appear here with effort, feel and notes.</p></div>') + '</section>';
    return out;
  }

  function liveCard() {
    var l = live(); if (!l) return '';
    var k = kindOf(l.kind, l.name);
    var paused = !!l.pausedAt;
    var note = paused ? 'Paused — the timer is on hold.'
      : !/^(walk|run|cycle|hike)$/.test(l.kind) ? 'Timer and heart rate only — distance is optional when you finish.'
      : l._gps === 'ok' ? 'Tracking distance with GPS.'
      : l._gps === 'off' ? 'GPS is off — add distance when you finish.'
      : 'Finding GPS… you can add distance when you finish.';
    return '<div class="mv-live' + (paused ? ' paused' : '') + '" id="mvLive" role="timer" aria-label="Live ' + esc(k[1]) + ' timer">' +
      '<div class="mv-live-kind">' + k[0] + ' ' + esc(k[1]) + ' · LIVE' + (paused ? ' · PAUSED' : '') + '</div>' +
      '<div class="mv-live-time" id="mvLiveTime">' + mmss(liveElapsedMs(l) / 1000) + '</div>' +
      '<div class="mv-live-metrics"><div><b id="mvLiveKm">' + num(l.km).toFixed(2) + '</b><span>km</span></div><div><b id="mvLivePace">—</b><span>pace /km</span></div><div><b id="mvLiveHr">—</b><span>bpm</span></div></div>' +
      '<div class="mv-live-note" id="mvLiveNote">' + esc(note) + '</div>' +
      '<div class="mv-live-actions"><button type="button" class="mv-live-btn pause" data-mv="live-pause" id="mvLivePause">' + (paused ? '▶ Resume' : '⏸ Pause') + '</button><button type="button" class="mv-live-btn finish" data-mv="live-finish">Finish</button></div>' +
      '<button type="button" class="mv-live-discard" data-mv="live-discard">Discard session</button></div>';
  }

  function paintLiveDom() {
    var l = M.live; if (!l) return;
    var tm = $('#mvLiveTime'); if (!tm) return;
    var el = liveElapsedMs(l), sec = el / 1000, km = num(l.km);
    tm.textContent = mmss(sec);
    var kmEl = $('#mvLiveKm'); if (kmEl) kmEl.textContent = km.toFixed(2);
    var paceEl = $('#mvLivePace');
    if (paceEl) {
      if (km > 0.05 && el > 0) { var p = Math.round((el / 60000) / km * 60); paceEl.textContent = Math.floor(p / 60) + ':' + pad2(p % 60); }
      else paceEl.textContent = '—';
    }
    var hrEl = $('#mvLiveHr'); var h = readHealth(todayStr()); var hr = Math.round(num(h.hrLast) || num(h.hrAvg) || 0);
    if (hrEl) hrEl.textContent = hr > 0 ? String(hr) : '—';
  }

  function beginLive(kind) {
    var k = typeof kind === 'string' && KINDS[kind] ? KINDS[kind] : KINDS.other;
    var key = typeof kind === 'string' && KINDS[kind] ? kind : 'other';
    M.live = { kind: key, name: k[1], startedAt: Date.now(), accMs: 0, pausedAt: 0, km: 0, geoWatch: null, _last: null, _gps: '' };
    M.summary = null; saveLive(); startGeo();
    M.tab = 'workouts'; paintMove();
    say(k[1] + ' started. Timer is running.');
  }
  function pauseLive() {
    var l = M.live; if (!l || l.pausedAt) return;
    l.accMs = liveElapsedMs(l); l.pausedAt = Date.now(); saveLive();
  }
  function resumeLive() {
    var l = M.live; if (!l || !l.pausedAt) return;
    l.startedAt = Date.now(); l.pausedAt = 0; saveLive();
  }
  function finishLive() {
    var l = M.live; if (!l) return;
    pauseLive(); paintLiveDom();
    openSheet(finishSheetHtml(l, liveElapsedMs(l)), function () {
      if (M.live && M.live.pausedAt) resumeLive();
      if (typeof page !== 'undefined' && (page === 'health' || page === 'workout')) paintMove();
    });
  }
  function discardLive() {
    if (!M.live) return;
    if (typeof window.confirm === 'function' && !window.confirm('Discard this workout? Nothing will be saved.')) return;
    stopGeo(); M.live = null; saveLive(); paintMove(); say('Workout discarded.');
  }
  function finishSheetHtml(l, el) {
    var k = kindOf(l.kind, l.name); var totalSec = Math.round(el / 1000), mins = Math.max(1, Math.round(totalSec / 60));
    return '<div class="v24-sheet-head"><div><h3>Finish ' + k[0] + ' ' + esc(k[1]) + '</h3><p class="muted small">' + mmss(totalSec) + ' · saved as ' + mins + ' min in your workout history</p></div><button type="button" class="v24-x" data-v24s="close" aria-label="Close">×</button></div>' +
      '<form id="mvFinishForm" class="v24-form" autocomplete="off">' +
      '<div class="v24-form-row"><label class="v24-field"><span>Distance (km)</span><input id="mvFinKm" name="km" type="number" min="0" max="300" step="0.01" inputmode="decimal" value="' + (num(l.km) > 0.005 ? num(l.km).toFixed(2) : '') + '" placeholder="e.g. 2.5"></label>' +
      '<label class="v24-field"><span>Effort</span><select name="effort"><option>Easy</option><option selected>Moderate</option><option>Hard</option><option>All out</option></select></label></div>' +
      '<div class="v24-field"><span>How did it feel?</span><div class="v24-chips" role="group" aria-label="How did it feel?">' +
      ['Great', 'Good', 'OK', 'Tired'].map(function (f, i) { return '<button type="button" class="v24-chip' + (i === 1 ? ' on' : '') + '" data-v24feel="' + f + '" aria-pressed="' + (i === 1 ? 'true' : 'false') + '">' + f + '</button>'; }).join('') +
      '</div><input type="hidden" name="feel" id="mvFinFeel" value="Good"></div>' +
      '<label class="v24-field"><span>Notes (optional)</span><textarea name="notes" rows="2" maxlength="300" placeholder="How did it go? Anything to remember?"></textarea></label>' +
      '<div class="v24-sheet-actions"><button type="submit" class="mv-btn">Save workout</button><button type="button" class="mv-btn line" data-v24s="resume">Keep going</button></div></form>';
  }

  /* ============================================================
     F. Meals
     ============================================================ */
  function mealsTab() {
    var t = todayStr(); var d = dbx() || {};
    var all = Array.isArray(d.meals) ? d.meals.slice() : [];
    var hh = new Date().getHours();
    if (!M.mealKind) M.mealKind = hh < 11 ? 'Breakfast' : hh < 15 ? 'Lunch' : hh < 21 ? 'Dinner' : 'Snack';
    var last = recentFoods(4);
    var todayMeals = all.filter(function (m) { return m && m.date === t; });
    var older = all.filter(function (m) { return m && m.date && m.date < t; }).sort(function (a, b) { return String(b.date).localeCompare(String(a.date)); }).slice(0, 14);
    return '<section class="mv-card"><h2>Add a meal</h2><p class="sub">Quick, plain and private. No calorie targets or scoring.</p>' +
      '<form id="mvMealForm" class="v24-form" autocomplete="off"><input type="hidden" id="mvMealKind" name="kind" value="' + esc(M.mealKind) + '">' +
      '<div class="v24-chips mv-meal-kinds" role="group" aria-label="Meal type">' + MEAL_KINDS.map(function (k) { return '<button type="button" class="v24-chip' + (M.mealKind === k ? ' on' : '') + '" data-mv="meal-kind" data-kind="' + k + '" aria-pressed="' + (M.mealKind === k ? 'true' : 'false') + '">' + mealIcon(k) + ' ' + k + '</button>'; }).join('') + '</div>' +
      '<label class="v24-field"><span>What did you eat?</span><input id="mvMealFood" name="food" required maxlength="120" placeholder="e.g. githeri and vegetables"></label>' +
      '<label class="v24-field"><span>Note (optional)</span><input name="note" maxlength="160" placeholder="e.g. ate with family"></label>' +
      (last.length ? '<div class="v24-chips" aria-label="Recently logged meals">' + last.map(function (m) { return '<button type="button" class="v24-chip" data-mv="meal-suggest" data-food="' + esc(m.food) + '" data-kind="' + esc(m.kind || 'Meal') + '">↺ ' + esc(m.food) + '</button>'; }).join('') + '</div>' : '') +
      '<div class="v24-actions-row"><button type="submit" class="mv-btn">Add meal</button></div></form></section>' +
      '<section class="mv-card"><div class="mv-card-head"><h2>Today\'s meals</h2><span class="mv-pill' + (todayMeals.length ? ' good' : '') + '">' + todayMeals.length + ' logged</span></div>' +
      (todayMeals.length ? '<div class="mv-list mv-meal-list">' + todayMeals.map(function (m) { return mealRow(m, false); }).join('') + '</div>' : '<div class="mv-empty"><span class="big">🍽</span><p>No meals logged yet today. Add one above — a snack counts too.</p></div>') + '</section>' +
      (older.length ? '<section class="mv-card"><h2>Earlier meals</h2><p class="sub">From the last few days.</p><div class="mv-list mv-meal-list">' + older.map(function (m) { return mealRow(m, true); }).join('') + '</div></section>' : '');
  }

  /* ============================================================
     G. Trends
     ============================================================ */
  function trendsTab() {
    var g = goals(); var w = weekData();
    var labels = w.map(function (x) { return shortDayLabel(x.date); });
    var todayArr = w.map(function (x) { return x.date === todayStr(); });
    var steps = w.map(function (x) { return x.steps; });
    var avg = Math.round(steps.reduce(function (a, b) { return a + b; }, 0) / 7);
    var met = steps.filter(function (v) { return v >= num(g.steps); }).length;
    var active = w.reduce(function (a, x) { return a + x.active; }, 0);
    var h2o = w.reduce(function (a, x) { return a + x.water; }, 0);
    var sleepDays = w.filter(function (x) { return x.sleep > 0; }).length;
    var cards = [
      ['Steps', barChart(steps, labels, num(g.steps), todayArr), 'Average ' + fmtNum(avg) + ' a day · goal met ' + met + ' of 7 days.'],
      ['Active minutes', barChart(w.map(function (x) { return x.active; }), labels, num(g.active), todayArr), fmtNum(active) + ' active minutes this week against a ' + g.active + '-minute daily goal.'],
      ['Water', barChart(w.map(function (x) { return x.water; }), labels, num(g.water), todayArr), fmtNum(h2o) + ' glasses logged this week against a ' + g.water + '-glass daily goal.'],
      ['Sleep', barChart(w.map(function (x) { return Math.round(num(x.sleep) * 10) / 10; }), labels, num(g.sleep), todayArr), sleepDays + ' of 7 nights logged against an ' + g.sleep + '-hour goal.']
    ];
    var charts = '<div class="mv-grid2">' + cards.map(function (c) {
      return '<section class="mv-card"><div class="mv-card-head"><h2>' + esc(c[0]) + '</h2><span class="mv-pill">Last 7 days</span></div>' + c[1] + '<p class="mv-note">' + esc(c[2]) + '</p></section>';
    }).join('') + '</div>';
    var goalsCard = '<section class="mv-card"><h2>Daily goals</h2><p class="sub">Gentle targets you can change any time. They only shape the rings and bars.</p>' +
      '<form id="mvGoalsForm" class="v24-form" autocomplete="off"><div class="v24-fields">' +
      '<label class="v24-field"><span>Steps</span><input name="steps" type="number" min="500" max="100000" step="500" inputmode="numeric" value="' + Math.round(num(g.steps)) + '"></label>' +
      '<label class="v24-field"><span>Active minutes</span><input name="active" type="number" min="5" max="600" step="5" inputmode="numeric" value="' + Math.round(num(g.active)) + '"></label>' +
      '<label class="v24-field"><span>Water (glasses)</span><input name="water" type="number" min="1" max="30" inputmode="numeric" value="' + Math.round(num(g.water)) + '"></label>' +
      '<label class="v24-field"><span>Sleep (hours)</span><input name="sleep" type="number" min="4" max="14" step="0.5" inputmode="decimal" value="' + num(g.sleep) + '"></label>' +
      '</div><div class="v24-actions-row"><button type="submit" class="mv-btn">Save goals</button></div></form></section>';
    return charts + goalsCard;
  }

  /* ============================================================
     H. Bottom sheets (day editor, Quick Log, pickers)
     ============================================================ */
  var activeSheet = null, sheetDayDate = null;
  function openSheet(html, onClose) {
    closeSheet(true);
    var wrap = document.createElement('div');
    wrap.className = 'v24-sheet-backdrop'; wrap.id = 'v24SheetBackdrop';
    wrap.innerHTML = '<div class="v24-sheet" id="v24Sheet" role="dialog" aria-modal="true" tabindex="-1"><div class="grab" aria-hidden="true"></div>' + html + '</div>';
    document.body.appendChild(wrap);
    activeSheet = { wrap: wrap, onClose: onClose };
    try { document.body.classList.add('v24-sheet-open'); } catch (_) {}
    requestAnimationFrame(function () { wrap.classList.add('open'); var box = wrap.querySelector('.v24-sheet'); if (box) { try { box.focus({ preventScroll: true }); } catch (_) {} } });
  }
  function setSheetBody(html, keepScroll) {
    if (!activeSheet) return;
    var box = $('#v24Sheet'); if (!box) return;
    var y = keepScroll ? box.scrollTop : 0;
    box.innerHTML = '<div class="grab" aria-hidden="true"></div>' + html;
    box.scrollTop = y;
  }
  function closeSheet(silent) {
    var a = activeSheet; activeSheet = null;
    if (!a) return;
    try { document.body.classList.remove('v24-sheet-open'); } catch (_) {}
    var w = a.wrap;
    if (w && w.parentNode) w.parentNode.removeChild(w);
    if (!silent && typeof a.onClose === 'function') { try { a.onClose(); } catch (_) {} }
    if (activeSheet === null) sheetDayDate = null;
  }
  function sheetOpen() { return !!activeSheet; }

  /* ----- Day editor ----- */
  function dayFieldHtml(label, id, value, opts) {
    opts = opts || {};
    return '<label class="v24-field"><span>' + esc(label) + '</span><input id="' + id + '" type="number" inputmode="' + (opts.step && opts.step !== '1' ? 'decimal' : 'numeric') + '"' + (opts.min != null ? ' min="' + opts.min + '"' : '') + (opts.max != null ? ' max="' + opts.max + '"' : '') + (opts.step ? ' step="' + opts.step + '"' : '') + ' value="' + (value === '' || value == null ? '' : esc(value)) + '"></label>';
  }
  function daySheetHtml(date) {
    var h = readHealth(date), g = goals();
    var steps = Math.round(num(h.steps)), water = Math.round(num(h.water));
    var src = stepsSourceText(h);
    var glassesShown = Math.min(14, Math.max(num(g.water) || 8, water, 1));
    var glasses = ''; for (var i = 0; i < glassesShown; i++) glasses += '<span class="v24-glass' + (i < water ? ' full' : '') + '"></span>';
    var canPhone = date === todayStr() && M.steps.enabled && M.steps.available && M.steps.today >= 0;
    return '<div class="v24-sheet-head"><div><h3>' + esc(dateLabel(date)) + '</h3><p class="muted small">' + esc(date) + ' · saved separately in your health history</p></div><button type="button" class="v24-x" data-v24s="close" aria-label="Close">×</button></div>' +
      '<div class="v24-big-val"><b>' + fmtNum(steps) + '</b><span>steps' + (src ? ' · ' + esc(src) : '') + '</span></div>' +
      '<div class="v24-chips" role="group" aria-label="Add steps"><button type="button" class="v24-chip" data-v24d="steps" data-v="500">+500</button><button type="button" class="v24-chip" data-v24d="steps" data-v="1000">+1,000</button>' +
      (canPhone ? '<button type="button" class="v24-chip" data-v24d="use-phone">Use phone count (' + fmtNum(Math.round(M.steps.today)) + ')</button>' : '') + '</div>' +
      '<div class="v24-inline" style="margin-top:8px"><input id="v24dStepsInput" type="number" min="0" max="200000" inputmode="numeric" placeholder="Type exact steps" aria-label="Exact steps" value="' + steps + '"><button type="button" class="v24-chip" data-v24d="set-steps">Set steps</button></div>' +
      '<p class="mv-note">Steps from phone + Health Connect' + (src ? ' · ' + esc(src) : '') + '</p>' +
      '<div style="margin-top:8px"><div class="v24-big-val" style="margin-bottom:0"><b>' + water + '</b><span>glasses of water</span></div><div class="v24-glasses" aria-hidden="true">' + glasses + '</div>' +
      '<div class="v24-chips" role="group" aria-label="Water"><button type="button" class="v24-chip" data-v24d="water" data-v="1">+1 glass</button><button type="button" class="v24-chip" data-v24d="water" data-v="-1">−1 glass</button></div></div>' +
      '<div class="v24-fields" style="margin-top:14px">' +
      dayFieldHtml('Sleep (hours)', 'v24dSleep', h.sleep ? num(h.sleep) : '', { min: 0, max: 24, step: '0.5' }) +
      dayFieldHtml('Weight (kg)', 'v24dWeight', h.weight ? num(h.weight) : '', { min: 20, max: 400, step: '0.1' }) +
      dayFieldHtml('Resting heart rate', 'v24dRhr', (h.rhr || h.hrRest) ? num(h.rhr || h.hrRest) : '', { min: 25, max: 200 }) +
      dayFieldHtml('Calories', 'v24dKcal', h.calories ? num(h.calories) : '', { min: 0, max: 20000 }) +
      '</div><div class="v24-actions-row"><button type="button" class="mv-btn alt" data-v24d="save-details">Save details</button></div>' +
      '<p class="mv-note">Sync fills gaps from Health Connect and keeps the higher step count; water, sleep, weight and heart rate you type here are never overwritten.</p>' +
      '<div class="v24-sheet-actions"><button type="button" class="mv-btn" data-v24s="close">Done</button></div>';
  }
  function openDaySheet(date) { sheetDayDate = date; openSheet(daySheetHtml(date)); }
  function refreshDaySheet() {
    if (!sheetDayDate || !activeSheet) return;
    setSheetBody(daySheetHtml(sheetDayDate), true);
  }

  /* ----- Quick Log ----- */
  function recentFoodsForQuick() { return recentFoods(4); }
  function quickBodyHtml(tab) {
    var t = todayStr(), h = readHealth(t), g = goals();
    if (tab === 'water') {
      var water = Math.round(num(h.water)), wg = num(g.water) || 8;
      var glassesShown = Math.min(14, Math.max(wg, water, 1)), glasses = '';
      for (var i = 0; i < glassesShown; i++) glasses += '<span class="v24-glass' + (i < water ? ' full' : '') + '"></span>';
      return '<div class="v24-big-val"><b>' + water + '</b><span>of ' + wg + ' glasses today</span></div><div class="v24-glasses" aria-hidden="true">' + glasses + '</div>' +
        '<div class="v24-chips"><button type="button" class="v24-chip" data-v24qact="water" data-v="1">+1 glass</button><button type="button" class="v24-chip" data-v24qact="water" data-v="-1">−1 glass</button></div><p class="mv-note">One tap adds a glass to today.</p>';
    }
    if (tab === 'workout') {
      return '<p class="mv-note" style="margin-top:4px">Start a live workout with a big timer and simple metrics, or log one you already finished.</p><div class="v24-actions-row"><button type="button" class="mv-btn" data-v24qact="start-workout">▶ Start a workout</button><button type="button" class="mv-btn line" data-v24qact="log-workout">Log by hand</button></div>';
    }
    if (tab === 'meal') {
      var recent = recentFoodsForQuick();
      return (recent.length ? '<div class="v24-chips">' + recent.map(function (m) { return '<button type="button" class="v24-chip" data-v24qact="quick-meal" data-food="' + esc(m.food) + '" data-kind="' + esc(m.kind || 'Meal') + '">' + mealIcon(m.kind) + ' ' + esc(m.food) + '</button>'; }).join('') + '</div><p class="mv-note">Tap a recent meal to log it again for today.</p>'
        : '<p class="mv-note" style="margin-top:4px">No recent meals yet.</p>') +
        '<div class="v24-actions-row"><button type="button" class="mv-btn line" data-v24qact="goto-meals">Open Meals to add one</button></div>';
    }
    var steps = Math.round(num(h.steps)), goal = num(g.steps) || 8000, pct = clamp(steps / goal * 100, 0, 100), src = stepsSourceText(h);
    return '<div class="v24-big-val"><b>' + fmtNum(steps) + '</b><span>of ' + fmtNum(goal) + ' steps</span></div><div class="mv-bar big' + (steps >= goal ? ' good' : '') + '"><i style="width:' + pct.toFixed(0) + '%"></i></div>' +
      '<div class="v24-chips" style="margin-top:4px"><button type="button" class="v24-chip" data-v24qact="steps" data-v="500">+500 steps</button><button type="button" class="v24-chip" data-v24qact="steps" data-v="1000">+1,000 steps</button>' +
      (M.steps.enabled && M.steps.available && M.steps.today > 0 ? '<button type="button" class="v24-chip" data-v24qact="use-phone">Use phone count (' + fmtNum(Math.round(M.steps.today)) + ')</button>' : '') + '</div>' +
      '<p class="mv-note">Steps from phone + Health Connect' + (src ? ' · ' + esc(src) : '') + '. For another day, tap it on the Today strip.</p>';
  }
  function quickSheetHtml() {
    var tab = M.quickTab || 'steps';
    return '<div class="v24-sheet-head"><div><h3>Quick Log</h3><p class="muted small">' + esc(dateLine()) + ' · added straight to today</p></div><button type="button" class="v24-x" data-v24s="close" aria-label="Close">×</button></div>' +
      '<div class="v24-seg v24-qtabs" role="group" aria-label="Quick log sections">' + [['steps', 'Steps'], ['water', 'Water'], ['workout', 'Workout'], ['meal', 'Meal']].map(function (x) { return '<button type="button" class="' + (tab === x[0] ? 'on' : '') + '" data-v24q="' + x[0] + '" aria-pressed="' + (tab === x[0] ? 'true' : 'false') + '">' + x[1] + '</button>'; }).join('') + '</div>' +
      '<div class="v24-qbody" id="v24qBody">' + quickBodyHtml(tab) + '</div>';
  }
  function refreshQuickSheet() {
    if (!activeSheet || !$('#v24qBody')) return;
    var tab = M.quickTab || 'steps';
    $$('.v24-qtabs [data-v24q]').forEach(function (b) { var on = b.dataset.v24q === tab; b.classList.toggle('on', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
    $('#v24qBody').innerHTML = quickBodyHtml(tab);
  }

  /* ----- Start workout picker ----- */
  function kindSheetHtml() {
    return '<div class="v24-sheet-head"><div><h3>Start a workout</h3><p class="muted small">Pick what you are doing now. The timer starts straight away.</p></div><button type="button" class="v24-x" data-v24s="close" aria-label="Close">×</button></div>' +
      '<div class="v24-kind-sheet">' + Object.keys(KINDS).map(function (k) { var v = KINDS[k]; return '<button type="button" class="v24-kind-opt" data-v24k="' + k + '"><span class="ico" aria-hidden="true">' + v[0] + '</span><span>' + esc(v[1]) + '<small>' + (k === 'strength' || k === 'yoga' || k === 'other' ? 'Timer + heart rate' : 'GPS distance + pace') + '</small></span></button>'; }).join('') + '</div>' +
      '<div class="v24-actions-row"><button type="button" class="mv-btn line" data-v24s="log-open">Log a finished workout instead</button></div>';
  }

  /* ----- Manual workout ----- */
  function logSheetHtml() {
    var t = todayStr();
    return '<div class="v24-sheet-head"><div><h3>Log a workout</h3><p class="muted small">Add something you already finished. Only the time is required.</p></div><button type="button" class="v24-x" data-v24s="close" aria-label="Close">×</button></div>' +
      '<form id="mvLogForm" class="v24-form" autocomplete="off"><div class="v24-form-row">' +
      '<label class="v24-field"><span>Type</span><select name="kind">' + Object.keys(KINDS).map(function (k) { return '<option value="' + k + '">' + KINDS[k][0] + ' ' + esc(KINDS[k][1]) + '</option>'; }).join('') + '</select></label>' +
      '<label class="v24-field"><span>Date</span><input name="date" type="date" value="' + t + '" max="' + t + '"></label></div>' +
      '<div class="v24-form-row"><label class="v24-field"><span>Minutes</span><input name="minutes" type="number" min="1" max="600" inputmode="numeric" required placeholder="e.g. 30"></label>' +
      '<label class="v24-field"><span>Distance (km) <em class="muted" style="font-style:normal;font-weight:600">optional</em></span><input name="km" type="number" min="0" max="300" step="0.01" inputmode="decimal" placeholder="e.g. 3.2"></label></div>' +
      '<div class="v24-form-row"><label class="v24-field"><span>Effort</span><select name="effort"><option>Easy</option><option selected>Moderate</option><option>Hard</option><option>All out</option></select></label>' +
      '<label class="v24-field"><span>How did it feel?</span><select name="feel"><option>Great</option><option selected>Good</option><option>OK</option><option>Tired</option></select></label></div>' +
      '<label class="v24-field"><span>Notes (optional)</span><textarea name="notes" rows="2" maxlength="300" placeholder="Anything to remember?"></textarea></label>' +
      '<div class="v24-sheet-actions"><button type="submit" class="mv-btn">Save workout</button><button type="button" class="mv-btn line" data-v24s="close">Cancel</button></div></form>';
  }
  function saveWorkout(w) { workouts().push(w); save(); }

  /* ============================================================
     I. Clock > Focus (installed Android app only)
     ============================================================ */
  var RING_C = 2 * Math.PI * 92;
  var Foc = {
    checked: false, loading: false, busy: false, error: '', custom: false, ending: false,
    dailyError: '', dailyBusy: false, revision: 0, status: null, appsList: null, appsLoading: false, appsError: '', draft: {}, tickCount: 0, pollAt: 0
  };
  var PRESET_WORDS = {
    social: /instagram|tiktok|facebook|twitter|snapchat|threads|reddit|linkedin|tumblr|pinterest|discord|mastodon|bluesky|com\.twitter|com\.facebook|com\.instagram|(^|\W)x($|\W)/i,
    games: /game|gaming|pubg|free.?fire|minecraft|roblox|candy|clash|subway|among|ludo|chess|fortnite|call of duty|genshin|brawl|stumble|asphalt|dream league|8 ball|pool|solitaire/i,
    video: /youtube|netflix|prime video|disney|hbo|viki|vimeo|twitch|showmax|\bviu\b|iptv|dailymotion|video/i
  };
  function hasFocusBridge() { return !!(window.ThriveFocus && typeof window.ThriveFocus.status === 'function'); }
  function focusPrefs() {
    var d = dbx() || {}; d.focus = d.focus && typeof d.focus === 'object' ? d.focus : {};
    if (!Array.isArray(d.focus.apps)) d.focus.apps = [];
    d.focus.apps = d.focus.apps.filter(function (a) { return a && (typeof a === 'string' || a.pkg); }).map(function (a) { return typeof a === 'string' ? { pkg: a, label: a } : { pkg: String(a.pkg), label: String(a.label || a.pkg) }; });
    if (!(num(d.focus.durationSec) >= 1)) d.focus.durationSec = Math.max(1, Math.round((num(d.focus.duration)||45)*60));
    d.focus.durationSec=clamp(Math.round(d.focus.durationSec),1,86399);
    d.focus.strict = !!d.focus.strict;
    return d.focus;
  }
  function focusRing(ringId, frac) {
    var off = RING_C * (1 - clamp(frac, 0, 1));
    return '<svg viewBox="0 0 216 216" aria-hidden="true"><circle class="v24-ring-track" cx="108" cy="108" r="92" fill="none" stroke-width="12"/>' +
      '<circle class="v24-ring-val" id="' + ringId + '" cx="108" cy="108" r="92" fill="none" stroke-width="12" stroke-linecap="round" stroke-dasharray="' + RING_C.toFixed(1) + '" stroke-dashoffset="' + off.toFixed(1) + '" transform="rotate(-90 108 108)"/></svg>';
  }
  function appInitial(label) { var s = String(label || '?').trim(); return s ? s.replace(/[^\p{L}\p{N}]/gu, '').slice(0, 1).toUpperCase() || '?' : '?'; }
  function appColor(label) { var s = String(label || 'app'), h = 0; for (var i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 360; return 'hsl(' + h + ' 62% 44%)'; }
  function focusStreak(sessions) {
    var days = {}, d = new Date();
    (sessions || []).forEach(function (s) { if (s && num(s.startedAt)) { var dt = new Date(num(s.startedAt)); days[dt.getFullYear() + '-' + pad2(dt.getMonth() + 1) + '-' + pad2(dt.getDate())] = 1; } });
    var count = 0, cur = new Date();
    var key = function (x) { return x.getFullYear() + '-' + pad2(x.getMonth() + 1) + '-' + pad2(x.getDate()); };
    if (!days[key(cur)]) cur.setDate(cur.getDate() - 1);
    while (days[key(cur)] && count < 400) { count++; cur.setDate(cur.getDate() - 1); }
    return count;
  }
  function mergeFocusHistory(st) {
    var d = dbx(); if (!d || !st || !Array.isArray(st.history)) return false;
    d.focusSessions = Array.isArray(d.focusSessions) ? d.focusSessions : [];
    var have = {}; d.focusSessions.forEach(function (x) { if (x) have[String(x.id)] = 1; });
    var changed = false;
    st.history.forEach(function (h) {
      if (!h) return;
      var key = String(h.id || h.startedAt || ''); if (!key || have[key]) return;
      var mins = Math.max(0, Math.round(num(h.minutes)));
      d.focusSessions.push({ id: key, startedAt: num(h.startedAt), endedAt: num(h.endedAt), minutes: mins, seconds: num(h.seconds)||mins*60, plannedMin: num(h.plannedMin) || mins, strict: !!h.strict, apps: num(h.apps), completed: !!h.completed });
      have[key] = 1; changed = true;
    });
    if (changed) {
      d.focusSessions.sort(function (a, b) { return num(b.startedAt) - num(a.startedAt); });
      if (d.focusSessions.length > 100) d.focusSessions.length = 100;
      save();
    }
    return changed;
  }
  function focusHistoryHtml() {
    var d = dbx() || {}; var list = Array.isArray(d.focusSessions) ? d.focusSessions.slice().sort(function (a, b) { return num(b.startedAt) - num(a.startedAt); }) : [];
    var streak = focusStreak(list);
    var head = '<h4>Recent sessions' + (streak >= 2 ? ' · ' + streak + '-day streak' : '') + '</h4>';
    if (!list.length) return '<div class="v24-fhist">' + head + '<p class="running-note v24-running-note" style="text-align:center">Finished sessions show up here with their length and whether you made it to the end.</p></div>';
    return '<div class="v24-fhist">' + head + list.slice(0, 5).map(function (s) {
      var dt = new Date(num(s.startedAt));
      var when = isNaN(dt.getTime()) ? '' : dt.toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) + ', ' + pad2(dt.getHours()) + ':' + pad2(dt.getMinutes());
      return '<div class="v24-frow"><span><b>' + mmss(num(s.seconds)||num(s.minutes)*60) + ' · ' + (s.completed ? 'Completed' : 'Ended early') + '</b><small>' + esc(when) + ' · ' + (s.strict ? 'Strict' : 'Gentle') + ' mode' + (num(s.apps) ? ' · ' + num(s.apps) + ' app' + (num(s.apps) === 1 ? '' : 's') : '') + '</small></span><small>' + (s.completed ? '✓' : '—') + '</small></div>';
    }).join('') + '</div>';
  }
  function focusPermsHtml(st) {
    var rows = [
      ['usage', 'Usage access', 'Lets Thrive notice which app is open so it can step in.', !!st.usageAccess],
      ['overlay', 'Display over other apps', 'Shows the block screen on top of the app you chose.', !!st.overlay],
      ['notifications', 'Notifications', 'Tells you when a focus session ends.', st.notifications !== false]
    ];
    return '<div class="v24-perms"><h4>Before your first session</h4>' + rows.map(function (r) {
      return '<div class="v24-perm' + (r[3] ? ' ok' : '') + '"><span class="st" aria-hidden="true"></span><span class="txt"><b>' + esc(r[1]) + (r[3] ? ' · On' : '') + '</b><small>' + esc(r[2]) + '</small></span><button type="button" class="v24-chip" data-foc="perm" data-which="' + r[0] + '">Open settings</button></div>';
    }).join('') + '<p class="hint" style="margin:2px 0 0;font-size:12px;color:inherit;opacity:.8">Calls, messages, emergency, Settings and Thrive itself are never blocked.</p></div>';
  }
  function dailyFocusHtml(st,apps) {
    var active=!!st.dailyEnabled, done=!!st.dailyDone;
    var status = Foc.dailyBusy ? 'Updating…' : (active ? (done ? (st.dailyVerified ? 'Verified today' : 'Skipped today') : 'Ready for today') : 'Optional · once per day');
    var diagnostic = Foc.dailyError || (typeof st.dailyEnabled !== 'boolean' ? 'The installed Android bridge is out of date. Install the v25.0.1 APK.' : '');
    return '<div class="v25-daily"><div class="v25-daily-head"><span class="v25-daily-icon" aria-hidden="true">◎</span><div><b>Daily movement challenge</b><small aria-live="polite">'+esc(status)+'</small></div><button type="button" class="v24-toggle" role="switch" aria-label="Daily movement challenge" aria-checked="'+active+'" data-foc="daily-toggle"'+(Foc.busy||Foc.dailyBusy?' disabled':'')+'></button></div><p>When enabled, selected apps show a private camera-verified 10-push-up challenge once each day. Completing or skipping the challenge opens those apps for the day. A timed Focus session remains a separate block.</p>'+(diagnostic?'<p class="v25-daily-error" role="alert">'+esc(diagnostic)+'</p>':'')+'</div>';
  }
  function applyDaily(enabled) {
    if(Foc.dailyBusy||Foc.busy)return Promise.resolve();
    Foc.dailyError='';
    var fx=focusPrefs(),st=Foc.status||{};
    function fail(message){Foc.dailyError=message;paintFocus();say(message);}
    if(!hasFocusBridge()||typeof window.ThriveFocus.setDaily!=='function'||typeof st.dailyEnabled!=='boolean'){
      fail('The daily challenge requires the updated Android APK. Rebuild and install v25.0.1.');return Promise.resolve();
    }
    if(enabled&&(!st.overlay||!st.usageAccess||!fx.apps.length)){
      fail('Choose at least one app and allow usage access and display over other apps first.');return Promise.resolve();
    }
    var labels={};fx.apps.forEach(function(a){labels[a.pkg]=a.label;});
    Foc.dailyBusy=true;Foc.busy=true;Foc.revision++;paintFocus();
    var timeoutId;
    function call() { return Promise.resolve().then(function(){return window.ThriveFocus.setDaily({enabled:enabled,apps:fx.apps.map(function(a){return a.pkg;}),labels:labels});}); }
    return Promise.race([call(),new Promise(function(_,reject){timeoutId=setTimeout(function(){reject(new Error('Android did not confirm the change. Reopen Thrive and try again.'));},10000);})])
      .then(function(result){
        if(!result||typeof result.dailyEnabled!=='boolean')throw new Error('The installed Android bridge is outdated. Rebuild and install v25.0.1.');
        Foc.status=result;
        if(result.dailyEnabled!==enabled)throw new Error('Android did not save the setting. Please try again.');
        say(enabled?'Daily challenge enabled.':'Daily challenge disabled.');
      }).catch(function(e){
        var m=String(e&&e.message||e||'Unknown Android error');
        if(/not implemented|not available|unimplemented|not found/i.test(m))m='The installed Android bridge is outdated. Rebuild and install v25.0.1.';
        Foc.dailyError=m;say(m);
      }).finally(function(){
        clearTimeout(timeoutId);Foc.busy=false;Foc.dailyBusy=false;Foc.revision++;paintFocus();
      });
  }
  function focusSetupHtml(st) {
    var fx = focusPrefs(), apps = fx.apps, dur = num(fx.durationSec) || 2700, strict = !!fx.strict;
    var need = !st.usageAccess || !st.overlay;
    var durChips = [25, 45, 60].map(function (m) { return '<button type="button" class="v24-dur' + (!Foc.custom && dur === m * 60 ? ' on' : '') + '" data-foc="dur" data-m="' + m + '" aria-pressed="' + (!Foc.custom && dur === m * 60 ? 'true' : 'false') + '">' + m + '</button>'; }).join('') +
      '<button type="button" class="v24-dur' + (Foc.custom ? ' on' : '') + '" data-foc="dur-custom" aria-pressed="' + (Foc.custom ? 'true' : 'false') + '">Custom</button>';
    var custom = Foc.custom ? '<div class="v25-duration"><label>Hours<input id="v25fHours" type="number" min="0" max="23" inputmode="numeric" value="' + Math.floor(dur/3600) + '"></label><label>Minutes<input id="v25fMinutes" type="number" min="0" max="59" inputmode="numeric" value="' + Math.floor(dur%3600/60) + '"></label><label>Seconds<input id="v25fSeconds" type="number" min="0" max="59" inputmode="numeric" value="' + dur%60 + '"></label><button type="button" class="v24-chip on" data-foc="custom-set">Set duration</button></div>' : '';
    var chips = apps.length ? apps.slice(0, 9).map(function (a) { return '<span class="v24-appchip"><i style="width:9px;height:9px;border-radius:50%;background:' + appColor(a.label) + ';display:inline-block" aria-hidden="true"></i>' + esc(a.label) + '</span>'; }).join('') + (apps.length > 9 ? '<span class="v24-appchip">+' + (apps.length - 9) + ' more</span>' : '')
      : '<p class="hint">No apps chosen yet. Tap Edit and pick the apps you want to stay away from during focus.</p>';
    var hint = need ? 'Allow usage access and display over other apps above to turn Focus on.'
      : !apps.length ? 'Choose at least one app to block.'
      : 'The block starts as soon as you tap Start focus.';
    return '<h3>Focus</h3><p class="fsub">Choose what to block, then stay with one thing. A session keeps running even if you close Thrive.</p>' +
      (need ? focusPermsHtml(st) : '') +
      '<div class="v24-ring">' + focusRing('v24fRingVal', 1) + '<div class="v24-ring-c"><b id="v24fTime">' + mmss(dur) + '</b><span>' + apps.length + ' app' + (apps.length === 1 ? '' : 's') + ' · ' + (strict ? 'Strict' : 'Gentle') + ' mode</span></div></div>' +
      '<div class="v24-durs" role="group" aria-label="Session length">' + durChips + '</div>' + custom +
      '<div class="v24-apps"><div class="v24-apps-head"><b>Apps to block</b><button type="button" data-foc="pick" aria-label="Edit apps to block">Edit</button></div><div class="v24-appchips">' + chips + '</div></div>' +
      '<div class="v24-switchrow"><span class="txt"><b>Strict mode</b><small>No breaks during a session. In gentle mode you get two 5-minute breaks, each after a 10-second wait.</small></span><button type="button" class="v24-toggle" role="switch" aria-checked="' + (strict ? 'true' : 'false') + '" aria-label="Strict mode" data-foc="strict"></button></div>' +
      dailyFocusHtml(st, apps) +
      '<button type="button" class="v24-start" data-foc="start"' + (need || !apps.length || Foc.busy ? ' disabled' : '') + '>' + (Foc.busy ? 'Starting…' : '▶ Start focus') + '</button>' +
      '<p class="v24-running-note" style="margin-top:-4px">' + esc(hint) + '</p>' +
      focusHistoryHtml();
  }
  function focusRunningHtml(st) {
    var now = Date.now();
    var total = Math.max(1000, num(st.durationSec || num(st.durationMin || 45)*60)*1000);
    var remain = Math.max(0, num(st.endsAt) - now);
    var frac = clamp(remain / total, 0, 1);
    var strict = !!st.strict, apps = Array.isArray(st.apps) ? st.apps : [];
    var used = num(st.breaksUsed), breaksLeft = strict ? 0 : Math.max(0, 2 - used);
    var breakActive = num(st.breakUntil) > now;
    var endsAt = new Date(num(st.endsAt));
    var endsTxt = isNaN(endsAt.getTime()) ? '—' : pad2(endsAt.getHours()) + ':' + pad2(endsAt.getMinutes());
    return '<h3>' + (breakActive ? 'Break in progress' : 'Focusing') + '</h3><p class="fsub">' + (breakActive ? 'Blocked apps are open for your break. The block comes back when the break ends.' : 'Stay with what you started. The block lifts when the timer reaches zero.') + '</p>' +
      '<div class="v24-ring">' + focusRing('v24fRingVal', frac) + '<div class="v24-ring-c"><b id="v24fTime">' + mmss(remain / 1000) + '</b><span>' + (breakActive ? 'break · blocked again in ' + mmss((num(st.breakUntil) - now) / 1000) : 'left of ' + mmss(num(st.durationSec || num(st.durationMin || 45)*60))) + '</span></div></div>' +
      '<div class="v24-gauges"><div><b>' + apps.length + '</b><span>apps blocked</span></div><div><b>' + (strict ? 'Off' : breaksLeft) + '</b><span>' + (strict ? 'breaks in strict mode' : 'breaks left') + '</span></div><div><b>' + endsTxt + '</b><span>ends at</span></div></div>' +
      '<p class="v24-running-note">' + (strict ? 'Strict mode is on: no breaks until the timer ends. ' : 'Gentle mode: ' + breaksLeft + ' five-minute break' + (breaksLeft === 1 ? '' : 's') + ' left this session, each after a 10-second wait. ') + 'Keep Thrive installed — the block keeps working while you are in other apps.</p>' +
      '<button type="button" class="v24-start end" data-foc="end"' + (Foc.busy ? ' disabled' : '') + '>' + (Foc.busy ? 'Ending…' : 'End session') + '</button>' +
      '<p class="v24-running-note">Ending early still saves the session to your history.</p>' +
      focusHistoryHtml();
  }
  function focusCardInner() {
    if (Foc.error) return '<h3>Focus</h3><p class="fsub">' + esc(Foc.error) + '</p><button type="button" class="v24-start" data-foc="refresh">Try again</button>';
    if (!Foc.checked || !Foc.status) return '<div class="v24-focus-skel" aria-label="Checking permissions"><div class="sk v24-skel-ring"></div><div class="sk v24-skel-line"></div><div class="sk v24-skel-btn"></div></div>';
    var st = Foc.status;
    var running = !!st.running && num(st.endsAt) > Date.now();
    return running ? focusRunningHtml(st) : focusSetupHtml(st);
  }
  function focusHtml() {
    return '<div class="v24-focus" id="v24Focus"><div class="v24-focus-card" id="v24FocusCard" aria-live="off">' + focusCardInner() + '</div></div>';
  }
  function onFocusTab() { try { return typeof page !== 'undefined' && page === 'clock' && window.v10C && window.v10C.tab === 'focus'; } catch (_) { return false; } }
  function paintFocus() {
    if (!onFocusTab()) return;
    var card = $('#v24FocusCard'); if (!card) return;
    card.innerHTML = focusCardInner();
    updateFocusCountdown();
  }
  function updateFocusCountdown() {
    if (!onFocusTab() || !Foc.status) return;
    var st = Foc.status; var now = Date.now();
    var running = !!st.running && num(st.endsAt) > now;
    if (!running) {
      if (st.running && !Foc.ending) { Foc.ending = true; refreshFocus(true).then(function () { Foc.ending = false; }); }
      return;
    }
    var remain = Math.max(0, num(st.endsAt) - now), total = Math.max(1000, num(st.durationSec || num(st.durationMin || 45)*60)*1000);
    var tm = $('#v24fTime'); if (tm) tm.textContent = mmss(remain / 1000);
    var ring = $('#v24fRingVal');
    if (ring) { ring.setAttribute('stroke-dashoffset', (RING_C * (1 - clamp(remain / total, 0, 1))).toFixed(1)); }
  }
  function refreshFocus(silent) {
    if (!hasFocusBridge()) return Promise.resolve();
    if (Foc.loading || Foc.dailyBusy) return Promise.resolve();
    var revision = Foc.revision;
    Foc.loading = true;
    return Promise.resolve().then(function () { return window.ThriveFocus.status(); }).then(function (st) {
      if (revision !== Foc.revision) return;
      if (st && typeof st === 'object') { Foc.status = st; if(st.dailyEnabled&&Array.isArray(st.dailyApps)&&!focusPrefs().apps.length)focusPrefs().apps=st.dailyApps; Foc.checked = true; Foc.error = ''; mergeFocusHistory(st); }
      else if (!Foc.checked) { Foc.error = 'The Focus service did not answer. Try again.'; }
    }).catch(function (e) {
      if (revision === Foc.revision && !Foc.checked) Foc.error = String((e && e.message) || e || 'Focus could not be checked.');
      console.warn('Focus status', e);
    }).then(function () {
      Foc.loading = false;
      if (onFocusTab() && revision === Foc.revision && !Foc.dailyBusy) paintFocus();
    });
  }

  function startFocus() {
    if (Foc.busy || !hasFocusBridge()) return;
    var fx = focusPrefs(), apps = fx.apps, st = Foc.status || {};
    if (!st.usageAccess || !st.overlay) { say('Allow usage access and display over other apps first.'); return; }
    if (!apps.length) { say('Choose at least one app to block.'); return; }
    var seconds = clamp(Math.round(num(fx.durationSec) || 2700), 1, 86399);
    var labels = {}; apps.forEach(function (a) { labels[a.pkg] = a.label; });
    Foc.busy = true; Foc.error = ''; paintFocus();
    Promise.resolve().then(function () {
      return window.ThriveFocus.start({ seconds: seconds, strict: !!fx.strict, apps: apps.map(function (a) { return a.pkg; }), labels: labels });
    }).then(function (res) {
      if (res && typeof res === 'object') { Foc.status = res; Foc.checked = true; mergeFocusHistory(res); }
      Foc.busy = false; say('Focus session started.');
      return refreshFocus(true);
    }).catch(function (err) {
      Foc.busy = false; Foc.error = String((err && err.message) || err || 'Focus could not start.'); say(Foc.error); paintFocus();
    });
  }
  function endFocus() {
    if (Foc.busy || !hasFocusBridge()) return;
    Foc.busy = true; paintFocus();
    Promise.resolve().then(function () { return window.ThriveFocus.stop(); }).then(function (res) {
      if (res && typeof res === 'object') { Foc.status = res; mergeFocusHistory(res); }
      Foc.busy = false; say('Focus session ended.');
      return refreshFocus(true);
    }).catch(function (err) {
      Foc.busy = false; say('Could not end the session: ' + ((err && err.message) || err)); paintFocus();
    });
  }
  function openFocusPermission(which) {
    if (!hasFocusBridge() || typeof window.ThriveFocus.openPermission !== 'function') return;
    Promise.resolve().then(function () { return window.ThriveFocus.openPermission(which); }).catch(function (e) { say(String((e && e.message) || e || 'Could not open that setting.')); });
    setTimeout(function () { refreshFocus(true); }, 700);
    setTimeout(function () { refreshFocus(true); }, 2500);
  }

  /* ----- App picker sheet ----- */
  function pickerMatches(preset) {
    var re = PRESET_WORDS[preset]; if (!re) return [];
    return (Foc.appsList || []).filter(function (a) { return re.test(a.label) || re.test(a.pkg); });
  }
  function pickerListHtml() {
    if (Foc.appsLoading) return '<div class="v24-pick-empty">Loading apps…</div>';
    if (Foc.appsError) return '<div class="v24-pick-empty">Could not read installed apps: ' + esc(Foc.appsError) + '</div>';
    var list = Foc.appsList || [];
    if (!list.length) return '<div class="v24-pick-empty">No installed apps were found on this phone.</div>';
    var q = '';
    try { q = String(($('#v24PickSearch') || {}).value || '').trim().toLowerCase(); } catch (_) {}
    var shown = list.filter(function (a) { return !q || a.label.toLowerCase().indexOf(q) >= 0 || a.pkg.toLowerCase().indexOf(q) >= 0; });
    if (!shown.length) return '<div class="v24-pick-empty">No apps match "' + esc(q) + '".</div>';
    return shown.map(function (a) {
      var on = !!Foc.draft[a.pkg];
      return '<label class="v24-pick"><input type="checkbox" data-pkg="' + esc(a.pkg) + '"' + (on ? ' checked' : '') + '><span class="ic" style="background:' + appColor(a.label) + '" aria-hidden="true">' + esc(appInitial(a.label)) + '</span><span class="txt"><b>' + esc(a.label) + '</b><small>' + esc(a.pkg) + '</small></span></label>';
    }).join('');
  }
  function paintPicker() {
    if (!activeSheet || !$('#v24PickList')) return;
    $('#v24PickList').innerHTML = pickerListHtml();
    var list = Foc.appsList || [];
    var count = Object.keys(Foc.draft).length;
    var cnt = $('#v24PickCount'); if (cnt) cnt.textContent = count ? count + ' selected' : 'None selected';
    $$('#v24PickPresets [data-preset]').forEach(function (b) {
      var p = b.dataset.preset;
      if (p === 'clear') { b.disabled = !count; return; }
      var n = pickerMatches(p).length; b.disabled = !n; b.textContent = p.charAt(0).toUpperCase() + p.slice(1) + (n ? ' (' + n + ')' : '');
    });
  }
  function loadApps(cb) {
    if (Foc.appsList) { cb(); return; }
    Foc.appsLoading = true; Foc.appsError = '';
    Promise.resolve().then(function () { return window.ThriveFocus.listApps(); }).then(function (list) {
      Foc.appsList = (Array.isArray(list) ? list : []).map(function (a) { return { pkg: String((a && (a.pkg || a.package)) || ''), label: String((a && (a.label || a.name)) || (a && (a.pkg || a.package)) || '') }; }).filter(function (a) { return a.pkg; });
      Foc.appsList.sort(function (a, b) { return a.label.localeCompare(b.label); });
      Foc.appsLoading = false;
      if (Foc.appsList.length) Object.keys(Foc.draft).forEach(function (pkg) { if (!Foc.appsList.some(function (a) { return a.pkg === pkg; })) delete Foc.draft[pkg]; });
      cb();
    }).catch(function (e) {
      Foc.appsLoading = false; Foc.appsError = String((e && e.message) || e || 'unknown error'); cb();
    });
  }
  function openAppPicker() {
    var fx = focusPrefs(); Foc.draft = {}; Foc.appsList = null; Foc.appsError = '';
    fx.apps.forEach(function (a) { Foc.draft[a.pkg] = { pkg: a.pkg, label: a.label }; });
    openSheet('<div class="v24-sheet-head"><div><h3>Apps to block</h3><p class="muted small">Pick apps to cover during focus. Calls, messages, emergency, Settings and Thrive are never blocked.</p></div><button type="button" class="v24-x" data-v24s="close" aria-label="Close">×</button></div>' +
      '<div class="v24-pick-tools"><input id="v24PickSearch" type="search" placeholder="Search apps" aria-label="Search apps" autocomplete="off">' +
      '<div class="v24-pick-presets" id="v24PickPresets" role="group" aria-label="Presets"><button type="button" class="v24-chip" data-preset="social">Social</button><button type="button" class="v24-chip" data-preset="games">Games</button><button type="button" class="v24-chip" data-preset="video">Video</button><button type="button" class="v24-chip" data-preset="clear">Clear</button></div>' +
      '<p class="muted small" id="v24PickCount" style="margin:0">None selected</p></div>' +
      '<div class="v24-picklist" id="v24PickList"><div class="v24-pick-empty">Loading apps…</div></div>' +
      '<div class="v24-sticky-actions"><button type="button" class="mv-btn line" data-v24s="close">Cancel</button><button type="button" class="mv-btn" data-v24s="pick-done">Done</button></div>');
    loadApps(function () { paintPicker(); });
  }
  function commitPicker() {
    var fx = focusPrefs();
    fx.apps = Object.keys(Foc.draft).map(function (pkg) { return Foc.draft[pkg]; }).filter(Boolean).sort(function (a, b) { return a.label.localeCompare(b.label); });
    save(); closeSheet(); paintFocus();
    if(Foc.status&&Foc.status.dailyEnabled) applyDaily(fx.apps.length>0);
  }

  /* ----- Clock page decoration: add the Focus tab only with the native bridge ----- */
  function decorateClock() {
    if (typeof page !== 'undefined' && page !== 'clock') return;
    var main = $('#main'); if (!main) return;
    var tabs = main.querySelector('.v10-tabs'); if (!tabs) return;
    var cur = (window.v10C && window.v10C.tab) || 'timer';
    if (hasFocusBridge()) {
      if (!tabs.querySelector('[data-v10-tab="focus"]')) {
        var b = document.createElement('button');
        b.type = 'button'; b.setAttribute('role', 'tab'); b.dataset.v10Tab = 'focus';
        b.innerHTML = '<span aria-hidden="true">◎</span> Focus';
        tabs.appendChild(b);
      }
    } else if (cur === 'focus') {
      try { window.v10C.tab = 'timer'; } catch (_) {}
      cur = 'timer';
      if (!Foc._fixing) { Foc._fixing = true; rerender('clock'); Foc._fixing = false; }
      return;
    }
    $$('#main .v10-tabs [data-v10-tab]').forEach(function (x) {
      var on = x.dataset.v10Tab === cur;
      x.classList.toggle('on', on); x.setAttribute('aria-selected', on ? 'true' : 'false');
    });
    var grid = main.querySelector('.grid');
    if (!grid) return;
    if (cur === 'focus' && hasFocusBridge()) {
      grid.classList.add('v24-focus-grid');
      if (!grid.querySelector('#v24Focus')) {
        grid.innerHTML = focusHtml();
        refreshFocus(false);
      } else if (!Foc.loading && !Foc.checked) {
        refreshFocus(false);
      }
    }
  }

  /* V25 calendar uses the existing task rows, not a disconnected second database.
     This preserves task sync/backups and native reminder scheduling. */
  var Cal = { selected: todayStr(), month: todayStr().slice(0, 7), editing: '' };
  var CAL_COLORS = {Personal:'personal',Work:'work',Study:'study',Health:'health',Other:'other'};
  function calDate(d) { return d.getFullYear()+'-'+pad2(d.getMonth()+1)+'-'+pad2(d.getDate()); }
  function calTasks() { var d=dbx();return d && Array.isArray(d.tasks)?d.tasks:[]; }
  function calMonth(move) { var dt=new Date(Cal.month+'-01T12:00:00'); dt.setMonth(dt.getMonth()+move);Cal.month=calDate(dt).slice(0,7);Cal.selected=Cal.month+'-01';paintCalendar(); }
  function calTime(t) { if(!t)return 'All day';var d=new Date('2000-01-01T'+t);return isNaN(d.getTime())?t:d.toLocaleTimeString([], {hour:'numeric',minute:'2-digit'}); }
  function calSorted(list) {return list.slice().sort(function(a,b){return String(a.date||'').localeCompare(String(b.date||''))||String(a.time||'').localeCompare(String(b.time||''));});}
  function calCard(t) {
    var type=CAL_COLORS[t.category]||'other';
    return '<article class="v25-event '+type+(t.done?' done':'')+'"><button type="button" class="v25-event-main" data-cal="edit" data-id="'+esc(t.id)+'"><span class="v25-event-time">'+esc(calTime(t.time))+'</span><span class="v25-event-copy"><b>'+esc(t.title||'Untitled event')+'</b><small>'+esc(t.category||'Personal')+(t.remindAt?(new Date(t.remindAt).getTime()>Date.now()?' · ⏰ Reminder':' · Reminder time passed'):'')+(t.notes?' · '+esc(String(t.notes).slice(0,65)):'')+'</small></span></button><button class="v25-check" type="button" aria-label="'+(t.done?'Mark incomplete':'Mark complete')+'" data-cal="complete" data-id="'+esc(t.id)+'">'+(t.done?'✓':'○')+'</button></article>';
  }
  function paintCalendar() {
    var main=$('#main');if(!main||!dbx())return;
    var month=new Date(Cal.month+'-01T12:00:00');if(isNaN(month.getTime())){Cal.month=todayStr().slice(0,7);month=new Date(Cal.month+'-01T12:00:00');}
    var first=new Date(month);first.setDate(1-((month.getDay()+6)%7));
    var taskRows=calTasks(),byDate={};taskRows.forEach(function(t){if(t&&t.date)(byDate[t.date]||(byDate[t.date]=[])).push(t);});
    var cells='';
    for(var i=0;i<42;i++){
      var dt=new Date(first);dt.setDate(first.getDate()+i);var ds=calDate(dt);
      var rows=calSorted(byDate[ds]||[]), cls=(ds.slice(0,7)!==Cal.month?' muted-day':'')+(ds===todayStr()?' is-today':'')+(ds===Cal.selected?' selected':'');
      cells+='<button type="button" data-cal="date" data-date="'+ds+'" class="v25-cal-day'+cls+'" aria-label="'+esc(dt.toLocaleDateString(undefined,{dateStyle:'full'}))+'; '+rows.length+' events" aria-pressed="'+(ds===Cal.selected)+'"><span>'+dt.getDate()+'</span><div class="v25-cal-dots">'+rows.slice(0,3).map(function(t){return '<i class="'+(CAL_COLORS[t.category]||'other')+'"></i>';}).join('')+(rows.length>3?'<small>+'+(rows.length-3)+'</small>':'')+'</div><div class="v25-cal-labels">'+rows.slice(0,2).map(function(t){return '<small class="'+(CAL_COLORS[t.category]||'other')+'">'+esc((t.time?calTime(t.time)+' ':'')+String(t.title||''))+'</small>';}).join('')+'</div></button>';
    }
    var selected=calSorted(byDate[Cal.selected]||[]), next=calSorted(taskRows.filter(function(t){return t.date>Cal.selected && !t.done;})).slice(0,5);
    var dayLabel=new Date(Cal.selected+'T12:00:00').toLocaleDateString(undefined,{weekday:'long',month:'long',day:'numeric'});
    main.innerHTML='<div class="v25-calendar"><header class="v25-cal-top"><div><span class="v25-cal-kicker">YOUR SCHEDULE</span><h1>Calendar</h1><p>Plan your days, tasks and reminders in one place.</p></div><button type="button" class="v25-cal-primary" data-cal="add">＋ New event</button></header>'+
      '<div class="v25-cal-layout"><section class="v25-month"><div class="v25-month-toolbar"><div><small>MONTH</small><h2>'+esc(month.toLocaleDateString(undefined,{month:'long',year:'numeric'}))+'</h2></div><div class="v25-month-actions"><button type="button" data-cal="today">Today</button><button type="button" aria-label="Previous month" data-cal="prev">‹</button><button type="button" aria-label="Next month" data-cal="next">›</button></div></div>'+
      '<div class="v25-weekdays">'+['Mon','Tue','Wed','Thu','Fri','Sat','Sun'].map(function(n){return '<span>'+n+'</span>';}).join('')+'</div><div class="v25-month-grid">'+cells+'</div><div class="v25-cal-legend">'+Object.keys(CAL_COLORS).map(function(k){return '<span><i class="'+CAL_COLORS[k]+'"></i>'+k+'</span>';}).join('')+'</div></section>'+
      '<aside class="v25-agenda"><section><div class="v25-agenda-head"><div><small>SELECTED DAY</small><h2>'+esc(dayLabel)+'</h2></div><button type="button" data-cal="add" aria-label="Add event on selected day">＋</button></div><p class="v25-cal-summary">'+selected.length+' event'+(selected.length===1?'':'s')+(selected.length?' · '+selected.filter(function(t){return t.done;}).length+' completed':'')+'</p>'+
      (selected.length?selected.map(calCard).join(''):'<div class="v25-cal-empty"><b>Nothing scheduled</b><p>Add a task, event or reminder for this day.</p><button type="button" data-cal="add">Add event</button></div>')+'</section>'+
      '<section><h2>Upcoming</h2>'+(next.length?next.map(function(t){return '<div class="v25-up-date">'+esc(dateLabel(t.date))+'</div>'+calCard(t);}).join(''):'<p class="v25-cal-summary">No upcoming events.</p>')+'</section>'+
      '<section class="v25-reminder-note"><b>Reminder notifications</b><p>'+(window.ThriveNativeTaskReminders?'Android can notify you while Thrive is closed, if notifications are allowed.':'Browser reminders can notify you while Thrive is open.')+'</p><button type="button" data-cal="permission">Enable notifications</button></section></aside></div></div>';
    $$('#nav [data-page]').forEach(function(b){b.classList.toggle('active',b.dataset.page==='calendar');});
    $$('#v9-tabbar [data-p]').forEach(function(b){b.classList.toggle('active',b.dataset.p==='calendar');});
  }
  function calForm(id) {
    var t=id?calTasks().find(function(x){return String(x.id)===String(id);}):null;
    Cal.editing=t?String(t.id):'';
    var d=t&&t.date||Cal.selected, time=t&&t.time||'',cat=t&&t.category||'Personal',rem=t&&t.remindAt||'';
    if(rem){var rd=new Date(rem);if(isFinite(rd.getTime()))rem=calDate(rd)+'T'+pad2(rd.getHours())+':'+pad2(rd.getMinutes());}
    openSheet('<div class="v24-sheet-head"><div><h3>'+(t?'Edit event':'New event')+'</h3><p class="muted small">Add details and an optional reminder.</p></div><button type="button" class="v24-x" data-v24s="close" aria-label="Close">×</button></div>'+
      '<form id="v25CalendarForm" class="v25-cal-form"><label>Title<input name="title" required maxlength="120" placeholder="What are you planning?" value="'+esc(t&&t.title||'')+'"></label>'+
      '<div class="v25-cal-fields"><label>Date<input type="date" name="date" required value="'+esc(d)+'"></label><label>Time (optional)<input type="time" name="time" value="'+esc(time)+'"></label></div>'+
      '<label>Category<select name="category">'+Array.from(new Set(['Personal','Work','Study','Health','Other',cat])).map(function(k){return '<option'+(cat===k?' selected':'')+'>'+esc(k)+'</option>';}).join('')+'</select></label>'+
      '<label>Duration (minutes)<input type="number" name="mins" min="1" max="1440" value="'+Math.max(1,num(t&&t.mins)||30)+'"></label>'+'<label>Reminder (optional)<input type="datetime-local" name="remindAt" value="'+esc(rem)+'"></label><div class="v25-cal-rem-actions"><button type="button" class="v24-chip" data-cal="rem-at">At event time</button><button type="button" class="v24-chip" data-cal="rem-before">10 min before</button><button type="button" class="v24-chip" data-cal="rem-none">Clear</button></div>'+
      '<label>Notes<textarea rows="3" name="notes" maxlength="1200" placeholder="Optional details">'+esc(t&&t.notes||'')+'</textarea></label><div class="v25-cal-error" aria-live="polite"></div><div class="v24-sticky-actions">'+(t?'<button type="button" class="mv-btn line" data-cal="delete" data-id="'+esc(t.id)+'">Delete</button>':'<button type="button" class="mv-btn line" data-v24s="close">Cancel</button>')+'<button type="submit" class="mv-btn">'+(t?'Save changes':'Create event')+'</button></div></form>');
  }
  var calSyncTimer;
  function calSync() {
    clearTimeout(calSyncTimer);
    // Existing task-reminder native scheduler receives the same complete list.
    calSyncTimer=setTimeout(function(){
      var bridge=window.ThriveNativeTaskReminders;if(!bridge||!bridge.sync)return;
      bridge.sync(calTasks().filter(function(t){return !t.done&&t.remindAt&&new Date(t.remindAt).getTime()>Date.now();}).map(function(t){return{id:t.id,title:t.title,at:t.remindAt,body:t.notes};})).catch(function(e){console.warn('Calendar reminders',e);});
    },350);
  }
  function calAction(b) {
    var a=b.dataset.cal;
    if(a==='prev'||a==='next'){calMonth(a==='prev'?-1:1);return;}
    if(a==='today'){Cal.selected=todayStr();Cal.month=Cal.selected.slice(0,7);paintCalendar();return;}
    if(a==='date'){Cal.selected=b.dataset.date;Cal.month=Cal.selected.slice(0,7);paintCalendar();return;}
    if(a==='add'||a==='edit'){calForm(a==='edit'?b.dataset.id:'');return;}
    var t=calTasks().find(function(x){return String(x.id)===String(b.dataset.id);});
    if(a==='complete'&&t){t.done=!t.done; t.doneAt=t.done?new Date().toISOString():'';save();calSync();paintCalendar();return;}
    if(a==='delete'&&t){if(!confirm('Delete this event and its reminder?'))return;dbx().tasks=calTasks().filter(function(x){return x!==t;});save();calSync();closeSheet();paintCalendar();return;}
    if(a.startsWith('rem-')){
      var form=$('#v25CalendarForm');if(!form)return;
      if(a==='rem-none'){form.elements.remindAt.value='';return;}
      var date=form.elements.date.value,tim=form.elements.time.value||'09:00',dt=new Date(date+'T'+tim);
      if(!isFinite(dt.getTime()))return;if(a==='rem-before')dt.setMinutes(dt.getMinutes()-10);
      form.elements.remindAt.value=calDate(dt)+'T'+pad2(dt.getHours())+':'+pad2(dt.getMinutes());return;
    }
    if(a==='permission'){
      if(window.ThriveFocus&&window.ThriveFocus.openPermission){window.ThriveFocus.openPermission('notifications');return;}
      if('Notification' in window)Notification.requestPermission().then(function(p){say(p==='granted'?'Notifications enabled.':'Notification permission is not enabled.');});
      else say('Notifications are not supported by this browser.');
    }
  }
  function saveCalForm(form) {
    var fd=new FormData(form),title=String(fd.get('title')||'').trim(),date=String(fd.get('date')||''),time=String(fd.get('time')||''),rem=String(fd.get('remindAt')||'');
    if(!title||!/^\d{4}-\d{2}-\d{2}$/.test(date)){form.querySelector('.v25-cal-error').textContent='Enter a title and valid date.';return;}
    if(rem&&!isFinite(new Date(rem).getTime())){form.querySelector('.v25-cal-error').textContent='Choose a valid reminder time.';return;}
    var d=dbx();d.tasks=Array.isArray(d.tasks)?d.tasks:[];
    var t=Cal.editing?d.tasks.find(function(x){return String(x.id)===Cal.editing;}):null;
    if(!t){t={id:uid(),done:false,mins:30,star:''};d.tasks.push(t);}
    if(t.remindAt!==rem)t.remindFired='';
    Object.assign(t,{title:title.slice(0,120),date:date,time:time,category:String(fd.get('category')||'Personal'),mins:clamp(Math.round(num(fd.get('mins'))||30),1,1440),notes:String(fd.get('notes')||'').trim(),remindAt:rem});
    save();calSync();Cal.selected=date;Cal.month=date.slice(0,7);closeSheet();paintCalendar();say('Event saved.');
  }

  /* ============================================================
     J. Event handling
     ============================================================ */
  function addMeal(food, kind, note) {
    food = String(food || '').trim(); if (!food) return false;
    var d = dbx(); if (!d) return false;
    d.meals = Array.isArray(d.meals) ? d.meals : [];
    d.meals.push({ id: uid(), food: food, kind: kind || 'Meal', note: String(note || '').trim(), date: todayStr() });
    save(); return true;
  }
  function openKindSheet() { openSheet(kindSheetHtml()); }
  function openLogSheet() { openSheet(logSheetHtml()); }

  function handleDayAction(act, b) {
    if (!sheetDayDate) return;
    var h = healthDay(sheetDayDate);
    if (act === 'steps') { h.steps = String(Math.max(0, Math.round(num(h.steps) + num(b.dataset.v)))); save(); refreshDaySheet(); paintMove(); return; }
    if (act === 'use-phone') { var ph = Math.round(Math.max(0, num(M.steps.today))); h.steps = String(Math.max(Math.round(num(h.steps)), ph)); h.stepsSource = 'allday'; save(); refreshDaySheet(); paintMove(); say('Steps updated from your phone.'); return; }
    if (act === 'set-steps') {
      var inp = $('#v24dStepsInput'); var v = num(inp && inp.value);
      if (!inp || String(inp.value).trim() === '' || v < 0) { say('Type a step count first.'); return; }
      h.steps = String(Math.min(200000, Math.round(v))); save(); refreshDaySheet(); paintMove(); say('Steps saved.'); return;
    }
    if (act === 'water') { h.water = clamp(Math.round(num(h.water) + num(b.dataset.v)), 0, 60); save(); refreshDaySheet(); paintMove(); return; }
    if (act === 'save-details') {
      var map = [['sleep', 'v24dSleep', 0, 24], ['weight', 'v24dWeight', 20, 400], ['rhr', 'v24dRhr', 25, 240], ['calories', 'v24dCalories', 0, 30000]];
      map.forEach(function (m) {
        var el = $('#' + m[1]); if (!el) return;
        var raw = String(el.value || '').trim();
        if (raw === '') { delete h[m[0]]; return; }
        var val = clamp(num(raw), m[2], m[3]);
        h[m[0]] = m[0] === 'weight' ? Math.round(val * 10) / 10 : Math.round(val);
      });
      if (h.rhr) h.hrRest = h.rhr; else delete h.hrRest;
      save(); refreshDaySheet(); paintMove(); say('Day details saved.'); return;
    }
  }
  function handleQuickAction(act, b) {
    var t = todayStr(), h = healthDay(t);
    if (act === 'steps') { h.steps = String(Math.max(0, Math.round(num(h.steps) + num(b.dataset.v)))); save(); refreshQuickSheet(); paintMove(); return; }
    if (act === 'use-phone') { h.steps = String(Math.max(Math.round(num(h.steps)), Math.round(Math.max(0, num(M.steps.today))))); h.stepsSource = 'allday'; save(); refreshQuickSheet(); paintMove(); say('Steps updated from your phone.'); return; }
    if (act === 'water') { h.water = clamp(Math.round(num(h.water) + num(b.dataset.v)), 0, 60); save(); refreshQuickSheet(); paintMove(); return; }
    if (act === 'quick-meal') { if (addMeal(b.dataset.food, b.dataset.kind || 'Meal', '')) { refreshQuickSheet(); paintMove(); say('Meal recorded.'); } return; }
    if (act === 'start-workout') { closeSheet(); openKindSheet(); return; }
    if (act === 'log-workout') { closeSheet(); openLogSheet(); return; }
    if (act === 'goto-meals') { closeSheet(); M.tab = 'meals'; paintMove(); setTimeout(function () { var f = $('#mvMealFood'); if (f) f.focus(); }, 80); return; }
  }
  function handleSheetAction(a) {
    if (a === 'pick-done') { commitPicker(); return; }
    if (a === 'log-open') { closeSheet(); openLogSheet(); return; }
    closeSheet();
    if (typeof page !== 'undefined' && (page === 'health' || page === 'workout')) setTimeout(paintMove, 0);
  }
  function handleMoveClick(act, b) {
    if (act === 'mtab') {
      var t = b.dataset.t; if (!t || t === M.tab) return;
      M.tab = t; paintMove();
      try { window.scrollTo({ top: 0, behavior: 'smooth' }); } catch (_) {}
      return;
    }
    if (act === 'water') { var h = healthDay(todayStr()); h.water = clamp(Math.round(num(h.water) + num(b.dataset.d)), 0, 60); save(); paintMove(); return; }
    if (act === 'quicklog') { M.quickTab = 'steps'; openSheet(quickSheetHtml()); return; }
    if (act === 'start-workout') { if (live()) { M.tab = 'workouts'; paintMove(); } else openKindSheet(); return; }
    if (act === 'begin') { beginLive(b.dataset.k); return; }
    if (act === 'log-workout') { openLogSheet(); return; }
    if (act === 'day') { openDaySheet(b.dataset.date); return; }
    if (act === 'add-meal') { M.tab = 'meals'; paintMove(); setTimeout(function () { var f = $('#mvMealFood'); if (f) f.focus(); }, 80); return; }
    if (act === 'clear-summary') { M.summary = null; paintMove(); return; }
    if (act === 'live-pause') { var l = live(); if (l) { if (l.pausedAt) resumeLive(); else pauseLive(); } paintMove(); return; }
    if (act === 'live-finish') { finishLive(); return; }
    if (act === 'live-discard') { discardLive(); return; }
    if (act === 'del-workout') {
      var id = b.dataset.id, arr = workouts(), i = -1;
      for (var k = 0; k < arr.length; k++) if (String(arr[k].id) === String(id)) { i = k; break; }
      if (i < 0) return;
      var removed = arr.splice(i, 1)[0]; save(); paintMove();
      if (window.ThriveUndo && typeof window.ThriveUndo.offer === 'function') {
        window.ThriveUndo.offer('Workout deleted', function () { arr.splice(Math.min(i, arr.length), 0, removed); save(); paintMove(); });
      }
      return;
    }
    if (act === 'del-meal') { if (typeof window.delMeal === 'function') window.delMeal(b.dataset.id); return; }
    if (act === 'meal-kind') {
      M.mealKind = b.dataset.kind; var inp = $('#mvMealKind'); if (inp) inp.value = M.mealKind;
      var grp = b.closest('.mv-meal-kinds');
      if (grp) $$('[data-mv="meal-kind"]', grp).forEach(function (x) { var on = x === b; x.classList.toggle('on', on); x.setAttribute('aria-pressed', on ? 'true' : 'false'); });
      return;
    }
    if (act === 'meal-suggest') {
      var kk = b.dataset.kind || 'Meal'; var f = $('#mvMealFood'); if (f) { f.value = b.dataset.food || ''; try { f.focus(); } catch (_) {} }
      var kinp = $('#mvMealKind'); if (kinp) kinp.value = kk; M.mealKind = kk;
      var g2 = $('.mv-meal-kinds');
      if (g2) $$('[data-mv="meal-kind"]', g2).forEach(function (x) { var on = x.dataset.kind === kk; x.classList.toggle('on', on); x.setAttribute('aria-pressed', on ? 'true' : 'false'); });
      return;
    }
    if (act === 'steps-toggle') { toggleSteps(b); return; }
    if (act === 'hc-connect') { connectHc(b); return; }
    if (act === 'hc-sync') { if (typeof window.v23HcPreview === 'function') window.v23HcPreview(); return; }
  }
  function handleFocusClick(b) {
    var act = b.dataset.foc, fx = focusPrefs();
    if (act === 'refresh') { Foc.checked = false; Foc.error = ''; paintFocus(); refreshFocus(false); return; }
    if (act === 'dur') { Foc.custom = false; fx.durationSec = clamp(Math.round(num(b.dataset.m) || 45)*60, 1, 86399); save(); paintFocus(); return; }
    if (act === 'dur-custom') { Foc.custom = true; paintFocus(); var ci = $('#v25fHours'); if (ci) { try { ci.focus(); ci.select(); } catch (_) {} } return; }
    if (act === 'custom-set') {
      var h=num(($('#v25fHours')||{}).value),m=num(($('#v25fMinutes')||{}).value),sec=num(($('#v25fSeconds')||{}).value);
      if(![h,m,sec].every(Number.isInteger)||h<0||h>23||m<0||m>59||sec<0||sec>59||h+m+sec===0){say('Choose a duration from 1 second to 23:59:59.');return;}
      fx.durationSec=h*3600+m*60+sec; Foc.custom = false; save(); paintFocus(); return;
    }
    if (act === 'daily-toggle') { applyDaily(!(Foc.status||{}).dailyEnabled); return; }
    if (act === 'strict') { fx.strict = !fx.strict; save(); paintFocus(); return; }
    if (act === 'pick') { openAppPicker(); return; }
    if (act === 'perm') { openFocusPermission(b.dataset.which); return; }
    if (act === 'start') { startFocus(); return; }
    if (act === 'end') { endFocus(); return; }
  }

  document.addEventListener('click', function (e) {
    var t = e.target; var el = t && t.nodeType === 1 ? t : t && t.parentElement; if (!el || !el.closest) return;
    var calBtn=el.closest('[data-cal]'); if(calBtn){e.preventDefault();calAction(calBtn);return;}
    if (el.id === 'v24SheetBackdrop') { closeSheet(); return; }
    var clockTab = el.closest('.v10-tabs [data-v10-tab]');
    if (clockTab) { setTimeout(function () { try { decorateClock(); } catch (_) {} }, 0); return; }
    var fb = el.closest('[data-foc]');
    if (fb && fb.closest('#v24Focus') && !fb.disabled) { handleFocusClick(fb); return; }
    var sb = el.closest('[data-v24s]');
    if (sb && sb.closest('#v24SheetBackdrop')) { handleSheetAction(sb.dataset.v24s); return; }
    var feel = el.closest('[data-v24feel]');
    if (feel && feel.closest('#v24SheetBackdrop')) {
      var fInp = $('#mvFinFeel'); if (fInp) fInp.value = feel.dataset.v24feel;
      var grp = feel.closest('.v24-chips');
      if (grp) $$('[data-v24feel]', grp).forEach(function (x) { var on = x === feel; x.classList.toggle('on', on); x.setAttribute('aria-pressed', on ? 'true' : 'false'); });
      return;
    }
    var preset = el.closest('[data-preset]');
    if (preset && preset.closest('#v24PickPresets') && !preset.disabled) {
      var p = preset.dataset.preset;
      if (p === 'clear') Foc.draft = {};
      else pickerMatches(p).forEach(function (a) { Foc.draft[a.pkg] = { pkg: a.pkg, label: a.label }; });
      paintPicker();
      return;
    }
    var dbtn = el.closest('[data-v24d]');
    if (dbtn && dbtn.closest('#v24SheetBackdrop')) { handleDayAction(dbtn.dataset.v24d, dbtn); return; }
    var qtab = el.closest('[data-v24q]');
    if (qtab && qtab.closest('#v24SheetBackdrop')) { M.quickTab = qtab.dataset.v24q; refreshQuickSheet(); return; }
    var qact = el.closest('[data-v24qact]');
    if (qact && qact.closest('#v24SheetBackdrop')) { handleQuickAction(qact.dataset.v24qact, qact); return; }
    var kbtn = el.closest('[data-v24k]');
    if (kbtn && kbtn.closest('#v24SheetBackdrop')) { var kk = kbtn.dataset.v24k; closeSheet(true); beginLive(kk); return; }
    var mb = el.closest('[data-mv]');
    if (mb && mb.closest('.v24-move') && !mb.disabled) { handleMoveClick(mb.dataset.mv, mb); return; }
  });

  document.addEventListener('change', function (e) {
    var t = e.target; if (!t || !t.matches) return;
    if (t.matches('#v24PickList input[data-pkg]')) {
      var pkg = t.dataset.pkg; if (!pkg) return;
      if (t.checked) {
        var a = null, list = Foc.appsList || [];
        for (var i = 0; i < list.length; i++) if (list[i].pkg === pkg) { a = list[i]; break; }
        Foc.draft[pkg] = { pkg: pkg, label: a ? a.label : pkg };
      } else delete Foc.draft[pkg];
      paintPicker();
    }
  });
  document.addEventListener('input', function (e) {
    var t = e.target; if (!t || !t.id) return;
    if (t.id === 'v24PickSearch') paintPicker();
  });
  document.addEventListener('keydown', function (e) {
    var t = e.target;
    if (e.key === 'Enter' && t && /^v25f(?:Hours|Minutes|Seconds)$/.test(t.id||'')) {
      e.preventDefault(); var btn = $('[data-foc="custom-set"]'); if (btn) handleFocusClick(btn); return;
    }
    if (e.key === 'Escape' && activeSheet) { e.preventDefault(); closeSheet(); }
  });

  document.addEventListener('submit', function (e) {
    var f = e.target; if (!f || !f.id || !f.closest) return;
    var d = dbx(); if (!d) return;
    if (f.id === 'v25CalendarForm') { e.preventDefault();saveCalForm(f);return; }
    if (f.id === 'mvMealForm') {
      e.preventDefault();
      var fd = new FormData(f), food = String(fd.get('food') || '').trim(); if (!food) return;
      var kind = String(fd.get('kind') || M.mealKind || 'Meal');
      M.mealKind = kind;
      if (addMeal(food, kind, fd.get('note'))) { paintMove(); say('Meal recorded.'); }
      return;
    }
    if (f.id === 'mvFinishForm') {
      e.preventDefault();
      var l = M.live; if (!l) { closeSheet(true); return; }
      var fm = new FormData(f), k = kindOf(l.kind, l.name);
      var sec = Math.max(1, Math.round(liveElapsedMs(l) / 1000)), mins = Math.max(1, Math.round(sec / 60));
      var km = Math.round(clamp(num(fm.get('km')), 0, 300) * 100) / 100;
      var hh = readHealth(todayStr());
      var w = {
        id: uid(), name: k[1], kind: l.kind in KINDS ? l.kind : 'other', date: todayStr(), minutes: mins, seconds: sec,
        kcal: Math.round(k[2] * weightKg() * (mins / 60)), distanceKm: km || '',
        paceMinKm: km > 0.05 ? +(mins / km).toFixed(2) : '',
        effort: String(fm.get('effort') || 'Moderate'), feel: String(fm.get('feel') || 'Good'),
        notes: String(fm.get('notes') || '').trim().slice(0, 300),
        hrAvg: Math.round(num(hh.hrAvg) || num(hh.hrLast) || 0) || '',
        source: 'live', createdAt: new Date().toISOString()
      };
      saveWorkout(w); stopGeo(); M.live = null; saveLive(); M.summary = w; M.tab = 'workouts';
      closeSheet(true); paintMove(); say('Workout saved.');
      try { window.scrollTo({ top: 0, behavior: 'smooth' }); } catch (_) {}
      return;
    }
    if (f.id === 'mvLogForm') {
      e.preventDefault();
      var fm2 = new FormData(f), kind2 = String(fm2.get('kind') || 'other'), k2 = KINDS[kind2] || KINDS.other;
      if (!KINDS[kind2]) kind2 = 'other';
      if (String(fm2.get('minutes') || '').trim() === '' || num(fm2.get('minutes')) < 1) { say('Enter how many minutes the workout took.'); return; }
      var mins2 = clamp(Math.round(num(fm2.get('minutes'))), 1, 600);
      var km2 = Math.round(clamp(num(fm2.get('km')), 0, 300) * 100) / 100;
      var date = String(fm2.get('date') || ''); if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > todayStr()) date = todayStr();
      var w2 = {
        id: uid(), name: k2[1], kind: kind2, date: date, minutes: mins2,
        kcal: Math.round(k2[2] * weightKg() * (mins2 / 60)), distanceKm: km2 || '',
        paceMinKm: km2 > 0.05 ? +(mins2 / km2).toFixed(2) : '',
        effort: String(fm2.get('effort') || 'Moderate'), feel: String(fm2.get('feel') || 'Good'),
        notes: String(fm2.get('notes') || '').trim().slice(0, 300), source: 'manual', createdAt: new Date().toISOString()
      };
      saveWorkout(w2); M.summary = w2; M.tab = 'workouts'; closeSheet(true); paintMove(); say('Workout saved.');
      try { window.scrollTo({ top: 0, behavior: 'smooth' }); } catch (_) {}
      return;
    }
    if (f.id === 'mvGoalsForm') {
      e.preventDefault();
      var fm3 = new FormData(f), g = goals();
      g.steps = clamp(Math.round(num(fm3.get('steps')) || 8000), 500, 100000);
      g.active = clamp(Math.round(num(fm3.get('active')) || 30), 5, 600);
      g.water = clamp(Math.round(num(fm3.get('water')) || 8), 1, 30);
      g.sleep = clamp(Math.round((num(fm3.get('sleep')) || 8) * 2) / 2, 4, 14);
      save(); paintMove(); say('Goals updated.');
      return;
    }
  });

  /* ============================================================
     K. Native steps + Health Connect status
     ============================================================ */
  function refreshStepsState(paint) {
    var NS = window.ThriveNativeSteps;
    if (M._stepsBusy) return Promise.resolve();
    if (!NS || typeof NS.status !== 'function') {
      M.steps = { checked: true, available: false, granted: false, enabled: false, today: -1 };
      if (paint) paintMove(); return Promise.resolve();
    }
    M._stepsBusy = true;
    return Promise.resolve().then(function () { return NS.status(); }).then(function (s) {
      s = s || {};
      M.steps = { checked: true, available: !!s.available, granted: !!s.granted, enabled: !!s.enabled, today: s.today != null ? num(s.today) : -1 };
    }).catch(function (e) {
      M.steps = { checked: true, available: false, granted: false, enabled: false, today: -1, error: String((e && e.message) || e) };
    }).then(function () { M._stepsBusy = false; if (paint) paintMove(); });
  }
  function toggleSteps(btn) {
    var NS = window.ThriveNativeSteps; if (!NS) return;
    var wasOn = !!M.steps.enabled;
    if (btn) btn.disabled = true;
    Promise.resolve().then(function () { return wasOn ? NS.disable() : NS.enable(); }).then(function (r) {
      if (!wasOn) {
        if (r && r.enabled) say('All-day step counting is on.');
        else if (r && r.available === false) say('This phone has no built-in step sensor.');
        else if (r && !r.granted) say('Physical activity permission is needed to count steps.');
        else say('All-day step counting is off until you allow it.');
      } else say('All-day step counting stopped.');
      if (typeof window.thriveStepsSync === 'function') { try { return Promise.resolve(window.thriveStepsSync()); } catch (_) {} }
    }).catch(function (e) { say('Could not change step counting: ' + ((e && e.message) || e)); }).then(function () { return refreshStepsState(true); });
  }
  function refreshHcState(paint) {
    var HC = window.ThriveHealthConnect;
    if (M._hcBusy) return Promise.resolve();
    if (!HC || typeof HC.status !== 'function') {
      M.hc = { checked: true, available: false, authorized: false, message: '' };
      if (paint) paintMove(); return Promise.resolve();
    }
    M._hcBusy = true;
    return Promise.resolve().then(function () { return HC.status(); }).then(function (s) {
      s = s || {};
      M.hc = { checked: true, available: !!s.available, authorized: !!s.authorized, granted: !!s.granted, message: String(s.message || '') };
    }).catch(function (e) {
      M.hc = { checked: true, available: false, authorized: false, message: String((e && e.message) || e) };
    }).then(function () { M._hcBusy = false; if (paint) paintMove(); });
  }
  function connectHc(btn) {
    var HC = window.ThriveHealthConnect; if (!HC) return;
    if (btn) btn.disabled = true;
    Promise.resolve().then(function () { return HC.requestPermissions(); }).then(function (s) {
      if (s && s.message) say(s.message);
      return refreshHcState(true);
    }).catch(function (e) { say('Health Connect could not be opened: ' + ((e && e.message) || e)); });
  }

  /* ============================================================
     L. Render hooks, polling and boot
     ============================================================ */
  function afterRenderV24(p) {
    p = String(p || '');
    if (p === 'health' || p === 'workout') {
      if (M.page !== 'health' && M.page !== 'workout') M.tab = p === 'workout' ? 'workouts' : 'today';
      M.page = p;
      paintMove();
      return;
    }
    if ((M.page === 'health' || M.page === 'workout') && activeSheet) closeSheet(true);
    M.page = p;
    if (p === 'clock') { try { decorateClock(); } catch (e) { console.error('Thrive v24 clock decorate', e); } }
  }
  var prevRender = window.render;
  if (typeof prevRender === 'function' && !prevRender.__v24) {
    var wrappedRender = function () {
      if(arguments[0]==='calendar'){
        try{page='calendar';if(typeof applyTheme==='function')applyTheme();paintCalendar();}catch(e){console.error('Calendar',e);}
        return;
      }
      var out = prevRender.apply(this, arguments);
      try { afterRenderV24(arguments[0]); } catch (e) { console.error('Thrive v24 render hook', e); }
      return out;
    };
    wrappedRender.__v24 = true;
    window.render = wrappedRender;
    try { render = wrappedRender; } catch (_) {}
  }

  setInterval(function () {
    try { paintLiveDom(); } catch (_) {}
    try {
      if (onFocusTab() && Foc.checked && Foc.status) {
        updateFocusCountdown();
        Foc.tickCount++;
        var st = Foc.status;
        var running = !!st.running && num(st.endsAt) > Date.now();
        if ((running||st.dailyEnabled&&!Foc.custom) && Foc.tickCount % 16 === 0 && !Foc.loading) refreshFocus(true);
      }
    } catch (_) {}
  }, 250);

  document.addEventListener('visibilitychange', function () {
    if (document.hidden) return;
    if (onFocusTab()) refreshFocus(true);
    if (typeof page !== 'undefined' && (page === 'health' || page === 'workout')) { refreshStepsState(false); refreshHcState(false); }
  });
  window.addEventListener('focus', function () { if (onFocusTab()) refreshFocus(true); });

  function installConnectivity() {
    var old=null,busy=false,lastNative=0;
    function paint(online){
      window.ThriveOnline=online;
      var p=$('#netpill');if(p){p.textContent=online?'● Online':'● Offline · saved on this device';p.classList.toggle('off',!online);}
    }
    function check(){
      if(busy)return;
      var native=window.ThriveFocus&&window.ThriveFocus.networkStatus;
      if(!native){paint(navigator.onLine);return;}
      busy=true;
      Promise.resolve(native()).then(function(st){
        var on=!!(st&&st.connected);
        paint(on);
        if(old!==null&&old!==on){window.dispatchEvent(new Event(on?'online':'offline'));paint(on);}
        old=on;lastNative=Date.now();
      }).catch(function(){if(Date.now()-lastNative>15000)paint(navigator.onLine);}).finally(function(){busy=false;});
    }
    check();setInterval(function(){if(!document.hidden)check();},2000);
    window.addEventListener('focus',check);document.addEventListener('visibilitychange',function(){if(!document.hidden)check();});
  }
  function bootV24() {
    installWheel();
    installConnectivity();
    live();
    refreshStepsState(false);
    refreshHcState(false);
    if (onFocusTab() && hasFocusBridge()) refreshFocus(false);
  }
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', bootV24, { once: true });
  else setTimeout(bootV24, 30);

  window.ThriveV25 = window.ThriveV24 = {
    version: VERSION, paint: paintMove, openDay: openDaySheet,
    quick: function () { M.quickTab = 'steps'; openSheet(quickSheetHtml()); },
    focusRefresh: refreshFocus, closeSheet: function () { closeSheet(true); }
  };

})();
