import { App } from '@capacitor/app';
import { Capacitor, registerPlugin } from '@capacitor/core';
import { Filesystem, Directory } from '@capacitor/filesystem';
import { Share } from '@capacitor/share';
import { LocalNotifications } from '@capacitor/local-notifications';
import { Health } from '@capgo/capacitor-health';

const isNative = () => Capacitor.isNativePlatform();

function emit(name, detail = {}) {
  window.dispatchEvent(new CustomEvent(name, { detail }));
}

window.ThriveNativeSave = async (name, mime, content) => {
  if (!isNative()) throw new Error('Native file sharing is available only in the installed Android app.');
  const safeName = String(name || 'thrive-export.txt').replace(/[\\/:*?\"<>|]/g, '_');
  const saved = await Filesystem.writeFile({ path: safeName, data: String(content ?? ''), directory: Directory.Cache, recursive: true, encoding: 'utf8' });
  await Share.share({ title: safeName, text: safeName, url: saved.uri, dialogTitle: 'Save or share Thrive file' });
  return true;
};

// Use the Android system Back button to navigate within Thrive first.
// On the dashboard, return the app to the background instead of unexpectedly exiting.
if (isNative()) {
  // This is already an installed app: hide PWA/browser-install prompts in Settings.
  const hideWebInstallHints = () => {
    document.querySelectorAll('#instbtn').forEach(button => {
      const next = button.nextElementSibling;
      button.remove();
      if (next && /Add to Home Screen|browser.s Install option|Install Thrive as an app/i.test(next.textContent || '')) next.remove();
    });
  };
  hideWebInstallHints();
  new MutationObserver(hideWebInstallHints).observe(document.body, { childList: true, subtree: true });

  App.addListener('backButton', async () => {
    const dialog = document.querySelector('#hwpop');
    if (dialog) { dialog.remove(); return; }
    const pin = document.querySelector('#tv18Pin');
    if (pin) { pin.remove(); return; }
    const ai = document.querySelector('#aip');
    if (ai && !ai.classList.contains('hidden')) { try { window.aiToggle?.(); } catch (_) { ai.classList.add('hidden'); } return; }
    const noteEditor = document.body.classList.contains('nb-open');
    if (noteEditor && window.v102?.closeNote) { window.v102.closeNote(); return; }
    const active = document.querySelector('#nav button.active')?.dataset.page || 'dashboard';
    if (active !== 'dashboard' && typeof window.go === 'function') { window.go('dashboard'); return; }
    try { await App.minimizeApp(); } catch (_) { try { await App.exitApp(); } catch (_) {} }
  });

}

// v13: Journal voice typing in the installed app. Android's WebView has no browser speech
// recognition, so dictation goes through the phone's own speech service.
import { SpeechRecognition } from '@capacitor-community/speech-recognition';
window.ThriveNativeSpeech = {
  async available() {
    if (!isNative()) return false;
    try { return !!(await SpeechRecognition.available()).available; } catch (_) { return false; }
  },
  async permission() {
    let p = await SpeechRecognition.checkPermissions();
    if (p.speechRecognition !== 'granted') p = await SpeechRecognition.requestPermissions();
    return p.speechRecognition === 'granted';
  },
  async listen(language) {
    let lastError = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const r = await SpeechRecognition.start({ language: language || 'en-US', maxResults: 1, partialResults: false, popup: false });
        return (r && r.matches && r.matches[0]) || '';
      } catch (error) {
        lastError = error;
        const message = String(error?.message || error || '');
        // Android's speech service sometimes reports a transient network/server error
        // even when the phone is online. Retry once before surfacing a message.
        if (/network|server|busy|timeout/i.test(message) && attempt === 0) {
          await new Promise(resolve => setTimeout(resolve, 450));
          continue;
        }
        break;
      }
    }
    const message = String(lastError?.message || lastError || 'Voice typing could not start.');
    if (/network|server/i.test(message) && navigator.onLine) {
      throw new Error('The phone speech service had a connection hiccup. Tap the microphone and try again.');
    }
    throw lastError || new Error(message);
  },
  async stop() { try { await SpeechRecognition.stop(); } catch (_) {} }
};

// v20/v21: local reminders for water, workouts and the evening review, plus
// per-task reminders. These are scheduled by Android, so they can arrive while
// Thrive is closed.
const THRIVE_NOTIFY_IDS = { water: 2101, workout: 2102, evening: 2104 };
window.ThriveNativeNotify = isNative() ? {
  async permission() {
    try {
      let p = await LocalNotifications.checkPermissions();
      if (p.display !== 'granted') p = await LocalNotifications.requestPermissions();
      return p.display === 'granted' ? 'granted' : 'denied';
    } catch (_) { return 'denied'; }
  },
  async show(title, body) {
    try {
      await LocalNotifications.schedule({
        notifications: [{
          id: Math.floor(Date.now() % 2000000000),
          title: String(title || 'Thrive'),
          body: String(body || ''),
          schedule: { at: new Date(Date.now() + 700), allowWhileIdle: true },
          channelId: 'thrive-reminders'
        }]
      });
      return true;
    } catch (error) {
      console.warn('Native notification failed', error);
      return false;
    }
  },
  async sync(list) {
    try {
      await LocalNotifications.createChannel({
        id: 'thrive-reminders',
        name: 'Thrive reminders',
        description: 'Gentle reminders for water, movement and your evening review',
        importance: 3,
        visibility: 1
      }).catch(() => {});
      const pending = await LocalNotifications.getPending();
      const mine = (pending.notifications || []).filter(n => Object.values(THRIVE_NOTIFY_IDS).includes(n.id));
      if (mine.length) await LocalNotifications.cancel({ notifications: mine.map(n => ({ id: n.id })) });
      const notifications = [];
      (list || []).forEach(r => {
        const id = THRIVE_NOTIFY_IDS[r.key];
        if (!id || !r.on) return;
        const m = /^(\d{1,2}):(\d{2})$/.exec(String(r.time || ''));
        if (!m) return;
        notifications.push({
          id,
          title: 'Thrive - ' + (r.label || r.key),
          body: r.key === 'water' ? 'A glass of water now is a small kindness to yourself.'
            : r.key === 'workout' ? 'A short walk or workout counts. Choose something realistic.'
            : 'Review today, note one win and choose tomorrow\'s first step.',
          channelId: 'thrive-reminders',
          schedule: { on: { hour: Number(m[1]), minute: Number(m[2]) }, repeats: true, allowWhileIdle: true }
        });
      });
      if (notifications.length) await LocalNotifications.schedule({ notifications });
      return notifications.length;
    } catch (error) {
      console.warn('Native reminder sync failed', error);
      return 0;
    }
  }
} : null;

// v21: task reminders. The app sends open tasks with a reminder time; Android
// stores each one so it can fire while Thrive is closed.
function taskNotificationId(id) {
  let h = 0;
  const s = String(id || '');
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return 400000 + (h % 90000);
}
let taskSyncQueue=Promise.resolve(),taskSyncSignature='';
window.ThriveNativeTaskReminders = isNative() ? {
  sync(list) {
    const now=Date.now();
    const future=(list||[]).filter(t=>t&&t.id&&t.at&&new Date(t.at).getTime()>now)
      .map(t=>({id:String(t.id),title:String(t.title||'A task you planned').slice(0,180),at:new Date(t.at).toISOString()}))
      .sort((a,b)=>a.at.localeCompare(b.at)||a.id.localeCompare(b.id)).slice(0,60);
    const signature=JSON.stringify(future);
    taskSyncQueue=taskSyncQueue.catch(()=>{}).then(async()=>{
      if(signature===taskSyncSignature)return future.length;
      try {
        const perm=await LocalNotifications.checkPermissions();
        if(perm.display!=='granted'){taskSyncSignature='';return 0;}
        await LocalNotifications.createChannel({id:'thrive-tasks',name:'Task and calendar reminders',description:'Reminders for events and tasks planned in Thrive',importance:3,visibility:1}).catch(()=>{});
        const pending=await LocalNotifications.getPending();
        const mine=(pending.notifications||[]).filter(n=>n.id>=400000&&n.id<500000);
        if(mine.length)await LocalNotifications.cancel({notifications:mine.map(n=>({id:n.id}))});
        const notifications=future.filter(t=>new Date(t.at).getTime()>Date.now()).map(t=>({
          id:taskNotificationId(t.id),title:'Thrive reminder',body:t.title,channelId:'thrive-tasks',schedule:{at:new Date(t.at),allowWhileIdle:true}
        }));
        if(notifications.length)await LocalNotifications.schedule({notifications});
        taskSyncSignature=signature;return notifications.length;
      } catch(error){taskSyncSignature='';console.warn('Task reminder sync failed',error);return 0;}
    });
    return taskSyncQueue;
  }
} : null;

// v21: Health Connect through the free @capgo/capacitor-health plugin. Steps,
// sleep and heart rate stay on the phone; only daily totals are copied into Thrive.
const THRIVE_HEALTH_TYPES = ['steps', 'sleep', 'heartRate', 'restingHeartRate'];
function healthDate(iso) {
  const d = new Date(iso);
  if (!isFinite(d.getTime())) return '';
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
}
window.ThriveHealthConnect = isNative() ? {
  async status() {
    try {
      const av = await Health.isAvailable();
      if (!av || !av.available) {
        return { available: false, authorized: false, message: (av && av.reason) || 'Health Connect is not available on this phone.' };
      }
      const auth = await Health.checkAuthorization({ read: THRIVE_HEALTH_TYPES, write: [] });
      const read = (auth && auth.readAuthorized) || [];
      return {
        available: true,
        authorized: read.length > 0,
        granted: read.indexOf('steps') >= 0 && read.indexOf('sleep') >= 0,
        message: read.length ? 'Health Connect is allowed.' : 'Allow Health Connect to bring in steps, sleep and heart rate.'
      };
    } catch (error) {
      return { available: false, authorized: false, message: String((error && error.message) || error || 'Health Connect could not be checked.') };
    }
  },
  async requestPermissions() {
    try {
      const av = await Health.isAvailable();
      if (!av || !av.available) return { available: false, authorized: false, message: (av && av.reason) || 'Health Connect is not available on this phone.' };
      const auth = await Health.requestAuthorization({ read: THRIVE_HEALTH_TYPES, write: [], requestHistoryAccess: true });
      const read = (auth && auth.readAuthorized) || [];
      return { available: true, authorized: read.length > 0, granted: read.indexOf('steps') >= 0, message: read.length ? 'Health Connect is allowed.' : 'Health Connect was not allowed.' };
    } catch (error) {
      return { available: true, authorized: false, message: String((error && error.message) || error || 'Health Connect could not be opened.') };
    }
  },
  async read(days) {
    const n = Math.min(30, Math.max(1, Number(days) || 7));
    const end = new Date(); end.setHours(23, 59, 59, 999);
    const start = new Date(); start.setDate(start.getDate() - (n - 1)); start.setHours(0, 0, 0, 0);
    const startIso = start.toISOString(), endIso = end.toISOString();
    const map = new Map();
    const row = d => {
      if (!d) return null;
      if (!map.has(d)) map.set(d, { date: d, steps: 0, sleep: 0, hrRest: 0, hrLast: 0, hrMin: 0, hrMax: 0 });
      return map.get(d);
    };
    try {
      const r = await Health.queryAggregated({ dataType: 'steps', startDate: startIso, endDate: endIso, bucket: 'day', aggregation: 'sum' });
      (r.samples || []).forEach(s => { const x = row(healthDate(s.startDate)); if (x) x.steps += Math.max(0, Number(s.value) || 0); });
    } catch (e) { console.warn('Health steps', e); }
    try {
      const r = await Health.readSamples({ dataType: 'sleep', startDate: startIso, endDate: endIso, limit: 500, ascending: true });
      (r.samples || []).forEach(s => {
        const x = row(healthDate(s.endDate || s.startDate));
        if (!x) return;
        const mins = Number(s.value) || 0;
        if (mins > 0) x.sleep += mins / 60;
      });
    } catch (e) { console.warn('Health sleep', e); }
    try {
      const r = await Health.queryAggregated({ dataType: 'heartRate', startDate: startIso, endDate: endIso, bucket: 'day', aggregation: ['average', 'min', 'max'] });
      (r.samples || []).forEach(s => {
        const x = row(healthDate(s.startDate));
        if (!x) return;
        const v = (s.values || {});
        const avg = Number(v.average != null ? v.average : s.value) || 0;
        const min = Number(v.min) || 0, max = Number(v.max) || 0;
        if (avg > 0) x.hrLast = Math.round(avg);
        if (min > 0) x.hrMin = Math.round(min);
        if (max > 0) x.hrMax = Math.round(max);
      });
    } catch (e) { console.warn('Health heart rate', e); }
    try {
      const r = await Health.queryAggregated({ dataType: 'restingHeartRate', startDate: startIso, endDate: endIso, bucket: 'day', aggregation: 'average' });
      (r.samples || []).forEach(s => {
        const x = row(healthDate(s.startDate));
        if (x && Number(s.value) > 0) x.hrRest = Math.round(Number(s.value));
      });
    } catch (e) { console.warn('Health resting heart rate', e); }
    const out = [];
    for (let i = n - 1; i >= 0; i--) {
      const d = new Date(); d.setDate(d.getDate() - i);
      const key = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
      const x = map.get(key);
      out.push(x ? { date: key, steps: Math.round(x.steps), sleep: Math.round(x.sleep * 10) / 10, hrRest: x.hrRest, hrLast: x.hrLast || 0, hrMin: x.hrMin, hrMax: x.hrMax } : { date: key });
    }
    return { days: out };
  }
} : null;

// v13: open or share a Journal attachment (binary file kept as base64).
window.ThriveNativeSaveBase64 = async (name, mime, base64) => {
  if (!isNative()) throw new Error('Native file sharing is available only in the installed Android app.');
  const safeName = String(name || 'thrive-attachment').replace(/[\\/:*?\"<>|]/g, '_');
  const saved = await Filesystem.writeFile({ path: safeName, data: String(base64 || ''), directory: Directory.Cache, recursive: true });
  await Share.share({ title: safeName, text: safeName, url: saved.uri, dialogTitle: 'Open or share attachment' });
  return true;
};

// v15: email confirmation and password-reset links (thrive://auth) open the app
// and finish signing in there. Handles a link that wakes the app and one that starts it.
if (isNative()) {
  const handleAuthLink = url => {
    if (!url || !/^thrive:\/\/auth/i.test(url)) return;
    const run = () => (typeof window.thriveHandleAuthLink === 'function' ? window.thriveHandleAuthLink(url) : null);
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(run, 300), { once: true });
    else setTimeout(run, 300);
  };
  App.addListener('appUrlOpen', event => handleAuthLink(event && event.url));
  App.getLaunchUrl().then(r => handleAuthLink(r && r.url)).catch(() => {});
}

// v18/v21: home screen widgets. The page sends today's steps and tasks; the native
// ThriveWidget plugin (added by scripts/patch-android-manifest.mjs) saves them and redraws
// the widgets. Tapping a widget opens thrive://open/<page>.
const ThriveWidget = registerPlugin('ThriveWidget');
window.ThriveWidgetPush = async data => {
  if (!isNative()) return false;
  await ThriveWidget.update({ data: JSON.stringify(data) });
  return true;
};
// v19: all-day steps. The ThriveSteps plugin reads the phone's step counter, which keeps
// counting while Thrive is closed. It is off until the person turns it on in Health.
const ThriveSteps = registerPlugin('ThriveSteps');
window.ThriveNativeSteps = isNative() ? {
  status: () => ThriveSteps.status(),
  enable: () => ThriveSteps.enable(),
  disable: () => ThriveSteps.disable(),
  read: () => ThriveSteps.read()
} : null;
// v24: Focus mode. Only works in the installed Android app: it uses usage access to notice the
// app in front and a display-over-other-apps block screen. State stays on the phone. On the
// website window.ThriveFocus stays null, so Thrive never shows the Focus tab there.
const ThriveFocus = registerPlugin('ThriveFocus');
window.ThriveFocus = isNative() ? {
  status: () => ThriveFocus.status(),
  permissions: () => ThriveFocus.permissions(),
  openPermission: which => ThriveFocus.openPermission({ which: String(which || 'usage') }),
  listApps: async () => {
    const r = await ThriveFocus.listApps();
    return r && Array.isArray(r.apps) ? r.apps : [];
  },
  start: opts => ThriveFocus.start({
    seconds: Math.max(1, Math.round(Number(opts && opts.seconds) || 2700)),
    strict: !!(opts && opts.strict),
    apps: Array.isArray(opts && opts.apps) ? opts.apps : [],
    labels: (opts && opts.labels) || {}
  }),
  setDaily: opts => ThriveFocus.setDaily({
    enabled: !!opts.enabled, apps: Array.isArray(opts.apps) ? opts.apps : [], labels: opts.labels || {}
  }),
  networkStatus: () => ThriveFocus.networkStatus(),
  stop: () => ThriveFocus.stop()
} : null;
if (isNative()) {
  const PAGES = ['dashboard', 'health', 'journal', 'planner', 'workout'];
  const openPage = url => {
    const m = /^thrive:\/\/open\/([a-z]+)/i.exec(String(url || ''));
    if (!m) return;
    const target = m[1].toLowerCase();
    if (!PAGES.includes(target)) return;
    let tries = 0;
    const run = () => {
      const ready = typeof window.go === 'function' && document.querySelector('#app') && !document.querySelector('#app').classList.contains('hidden');
      if (ready) { try { window.go(target); } catch (e) { console.warn('Widget link', e); } return; }
      if (++tries < 30) setTimeout(run, 500);
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(run, 300), { once: true });
    else setTimeout(run, 300);
  };
  const openQuick = url => {
    const m = /^thrive:\/\/quick\/([a-z]+)/i.exec(String(url || ''));
    if (!m) return;
    const type = m[1].toLowerCase();
    if (!['water', 'task', 'expense'].includes(type)) return;
    let tries = 0;
    const run = () => {
      const ready = typeof window.go === 'function' && document.querySelector('#app') && !document.querySelector('#app').classList.contains('hidden');
      if (ready) {
        try { window.dispatchEvent(new CustomEvent('thrive-quick-add', { detail: { type } })); } catch (e) { console.warn('Quick add link', e); }
        return;
      }
      if (++tries < 30) setTimeout(run, 500);
    };
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', () => setTimeout(run, 300), { once: true });
    else setTimeout(run, 300);
  };
  const handleLink = url => { if (/^thrive:\/\/quick\//i.test(String(url || ''))) openQuick(url); else openPage(url); };
  App.addListener('appUrlOpen', event => handleLink(event && event.url));
  App.getLaunchUrl().then(r => handleLink(r && r.url)).catch(() => {});
  App.addListener('appStateChange', state => {
    if (!state.isActive && typeof window.thrivePushWidgets === 'function') window.thrivePushWidgets();
    if (state.isActive && typeof window.thriveStepsSync === 'function') window.thriveStepsSync();
  });
}
