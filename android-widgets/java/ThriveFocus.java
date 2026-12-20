package __PACKAGE__;

import android.app.AppOpsManager;
import android.app.Notification;
import android.app.NotificationChannel;
import android.app.NotificationManager;
import android.app.PendingIntent;
import android.app.usage.UsageEvents;
import android.app.usage.UsageStatsManager;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.content.pm.ResolveInfo;
import android.net.Uri;
import android.os.Build;
import android.os.Process;
import android.provider.Settings;

import androidx.core.app.NotificationCompat;

import java.util.ArrayList;
import java.util.Collections;
import java.util.Comparator;
import java.util.HashSet;
import java.util.Iterator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Map;
import java.util.Set;

import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Focus mode for Thrive (v24). Local-only state kept in SharedPreferences "thrive_focus".
 *
 * A session runs for a fixed number of minutes. Two foreground services keep it alive:
 * ThriveFocusService counts down and logs the session when time is up, and
 * ThriveFocusGuardService watches the foreground app through UsageStatsManager and
 * shows ThriveFocusOverlayActivity over apps the person chose to block.
 *
 * Never blocked: phone, messages, emergency dialer, Settings, Thrive itself and home/system UI.
 * Strict mode: no breaks. Gentle mode: two 5-minute breaks per session, each after a 10-second wait.
 */
public final class ThriveFocus {
    public static final String PREFS = "thrive_focus";
    public static final String CHANNEL_TIMER = "thrive-focus";
    public static final String CHANNEL_GUARD = "thrive-focus-guard";
    public static final String CHANNEL_DONE = "thrive-focus-done";
    public static final int NOTIF_TIMER = 7301;
    public static final int NOTIF_GUARD = 7302;
    public static final int NOTIF_DONE = 7303;
    public static final String ACTION_SESSION_ENDED = "thrive.focus.SESSION_ENDED";
    public static final String ACTION_FINISH_OVERLAY = "thrive.focus.FINISH_OVERLAY";
    public static final int MAX_BREAKS = 2;
    public static final long BREAK_WAIT_MS = 10000L;
    public static final long BREAK_LENGTH_MS = 5L * 60L * 1000L;
    private static final int KEEP_HISTORY = 60;

    /** True while ThriveFocusOverlayActivity is on screen (same process). */
    public static volatile boolean overlayVisible = false;

    private static final Object LOCK = new Object();
    private static Set<String> protectedCache = null;

    private ThriveFocus() {}

    static SharedPreferences prefs(Context c) {
        return c.getApplicationContext().getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    /* ---------------- session state ---------------- */

    public static boolean isRunning(Context c) {
        return prefs(c).getBoolean("running", false);
    }

    public static boolean sessionActive(Context c, long now) {
        return isRunning(c) && prefs(c).getLong("endsAt", 0L) > now;
    }

    public static long startedAt(Context c) { return prefs(c).getLong("startedAt", 0L); }
    public static long endsAt(Context c) { return prefs(c).getLong("endsAt", 0L); }
    public static int durationSec(Context c) {
        return prefs(c).getInt("durationSec", Math.max(1, prefs(c).getInt("durationMin", 45)) * 60);
    }
    public static int durationMin(Context c) { return Math.max(1, (int) Math.ceil(durationSec(c) / 60.0)); }
    public static int clampSeconds(int seconds) { return Math.max(1, Math.min(86399, seconds)); }
    public static boolean dailyEnabled(Context c) { return prefs(c).getBoolean("dailyEnabled", false); }
    private static String localDay() { return new java.text.SimpleDateFormat("yyyy-MM-dd", java.util.Locale.ROOT).format(new java.util.Date()); }
    public static boolean dailyDone(Context c) { return localDay().equals(prefs(c).getString("dailyDay", "")); }
    public static boolean dailyVerified(Context c) { return dailyDone(c) && prefs(c).getBoolean("dailyVerified", false); }
    public static JSONArray dailyApps(Context c) {
        try { return new JSONArray(prefs(c).getString("dailyApps", "[]")); } catch (Exception e) { return new JSONArray(); }
    }
    private static boolean contains(JSONArray list, String pkg) {
        if (pkg == null || pkg.isEmpty()) return false;
        for (int i=0;i<list.length();i++) {
            JSONObject row=list.optJSONObject(i);
            if (row!=null && pkg.equals(row.optString("pkg"))) return true;
        }
        return false;
    }
    public static boolean dailyDue(Context c, String pkg) {
        return dailyEnabled(c) && !dailyDone(c) && !isProtected(c,pkg) && contains(dailyApps(c),pkg);
    }
    public static void finishDaily(Context c, boolean verified) {
        synchronized (LOCK) {
            if (!dailyDone(c)) prefs(c).edit().putString("dailyDay",localDay()).putBoolean("dailyVerified",verified).commit();
        }
    }
    public static void setDaily(Context c, boolean enabled, JSONArray apps) {
        synchronized (LOCK) {
            boolean previousEnabled = dailyEnabled(c);
            String previousApps = prefs(c).getString("dailyApps", "[]");
            if (!prefs(c).edit().putBoolean("dailyEnabled", enabled).putString("dailyApps", apps == null ? "[]" : apps.toString()).commit()) {
                throw new IllegalStateException("Could not save the daily setting");
            }
            if (enabled) {
                try {
                    ensureChannels(c);
                    Intent guard = new Intent(c, ThriveFocusGuardService.class);
                    if (Build.VERSION.SDK_INT >= 26) c.startForegroundService(guard); else c.startService(guard);
                } catch (RuntimeException e) {
                    prefs(c).edit().putBoolean("dailyEnabled", previousEnabled).putString("dailyApps", previousApps).commit();
                    throw new IllegalStateException("Android refused to start the daily Focus service: " + e.getMessage(), e);
                }
            } else if (!isRunning(c)) stopServices(c);
        }
    }
    public static boolean guardNeeded(Context c,long now) { return dailyEnabled(c) || sessionActive(c,now); }
    public static boolean timerBlocks(Context c,String pkg,long now) {
        return sessionActive(c,now) && !breakActive(c,now) && !isProtected(c,pkg) && contains(apps(c),pkg);
    }
    public static boolean strict(Context c) { return prefs(c).getBoolean("strict", false); }
    public static int breaksUsed(Context c) { return prefs(c).getInt("breaksUsed", 0); }
    public static long breakUntil(Context c) { return prefs(c).getLong("breakUntil", 0L); }
    public static long pendingBreak(Context c) { return prefs(c).getLong("pendingBreak", 0L); }
    public static int breaksLeft(Context c) { return Math.max(0, MAX_BREAKS - breaksUsed(c)); }
    public static boolean breakActive(Context c, long now) { return breakUntil(c) > now; }

    /** Session length in whole minutes, clamped to 5..180. */
    public static int clampMinutes(int m) {
        return Math.max(5, Math.min(180, m));
    }

    public static JSONArray apps(Context c) {
        try {
            return new JSONArray(prefs(c).getString("apps", "[]"));
        } catch (Exception e) {
            return new JSONArray();
        }
    }

    public static JSONArray history(Context c) {
        try {
            return new JSONArray(prefs(c).getString("history", "[]"));
        } catch (Exception e) {
            return new JSONArray();
        }
    }

    /** Starts a fresh session. apps is a JSONArray of {pkg,label}. */
    public static void startSession(Context c, int seconds, boolean strictMode, JSONArray apps, long now) {
        int secs = clampSeconds(seconds);
        synchronized (LOCK) {
            SharedPreferences.Editor e = prefs(c).edit();
            e.putBoolean("running", true);
            e.putLong("startedAt", now);
            e.putLong("endsAt", now + secs * 1000L);
            e.putInt("durationSec", secs);
            e.putInt("durationMin", Math.max(1, (int) Math.ceil(secs / 60.0)));
            e.putBoolean("strict", strictMode);
            e.putString("apps", apps == null ? "[]" : apps.toString());
            e.putInt("breaksUsed", 0);
            e.putLong("breakUntil", 0L);
            e.putLong("pendingBreak", 0L);
            e.commit();
        }
        ensureChannels(c);
        startServices(c);
    }

    /** Ends the session, keeps the history entry if it was running, stops everything. */
    public static void finishSession(Context c, boolean completed, long now) {
        c = c.getApplicationContext();
        boolean notifyDone = false;
        boolean wasRunning;
        synchronized (LOCK) {
            SharedPreferences p = prefs(c);
            wasRunning = p.getBoolean("running", false);
            if (!wasRunning) return;
            long started = p.getLong("startedAt", now);
            long ends = p.getLong("endsAt", now);
            int plannedSec = durationSec(c);
            int planned = Math.max(1, (int) Math.ceil(plannedSec / 60.0));
            boolean strictMode = p.getBoolean("strict", false);
            int appCount = apps(c).length();
            boolean done = completed || now >= ends;
            long endedAt = done ? Math.min(Math.max(now, started), Math.max(ends, started)) : now;
            long elapsed = Math.max(0L, endedAt - started);
            int minutes = done ? planned : Math.max(1, (int) Math.round(elapsed / 60000.0));
            JSONArray hist = history(c);
            try {
                JSONObject row = new JSONObject();
                row.put("id", String.valueOf(started));
                row.put("startedAt", started);
                row.put("endedAt", endedAt);
                row.put("minutes", minutes);
                row.put("plannedMin", planned);
                row.put("plannedSec", plannedSec);
                row.put("seconds", Math.max(0, Math.round(elapsed / 1000.0)));
                row.put("strict", strictMode);
                row.put("apps", appCount);
                row.put("completed", done);
                JSONArray next = new JSONArray();
                next.put(row);
                for (int i = 0; i < hist.length() && next.length() < KEEP_HISTORY; i++) {
                    JSONObject old = hist.optJSONObject(i);
                    if (old != null && !String.valueOf(started).equals(old.optString("id"))) next.put(old);
                }
                hist = next;
            } catch (Exception ignored) { /* keep old history */ }
            p.edit()
                .putBoolean("running", false)
                .putInt("breaksUsed", 0)
                .putLong("breakUntil", 0L)
                .putLong("pendingBreak", 0L)
                .putString("history", hist.toString())
                .commit();
            notifyDone = done;
        }
        stopServices(c);
        if (notifyDone) {
            try {
                NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
                if (nm != null) nm.notify(NOTIF_DONE, doneNotification(c));
            } catch (Exception ignored) {}
        }
    }

    /* ---------------- breaks ---------------- */

    /** Asks for a break: starts the 10-second wait. Returns false when not allowed. */
    public static boolean requestBreak(Context c, long now) {
        synchronized (LOCK) {
            SharedPreferences p = prefs(c);
            if (!p.getBoolean("running", false) || p.getLong("endsAt", 0L) <= now) return false;
            if (p.getBoolean("strict", false)) return false;
            if (p.getInt("breaksUsed", 0) >= MAX_BREAKS) return false;
            if (p.getLong("breakUntil", 0L) > now) return false;
            long pending = p.getLong("pendingBreak", 0L);
            if (pending > 0L && pending <= now + BREAK_WAIT_MS) return true;
            p.edit().putLong("pendingBreak", now + BREAK_WAIT_MS).commit();
            return true;
        }
    }

    public static void cancelBreakRequest(Context c) {
        synchronized (LOCK) { prefs(c).edit().putLong("pendingBreak", 0L).commit(); }
    }

    /** Turns a finished 10-second wait into a 5-minute break. */
    public static boolean confirmBreak(Context c, long now) {
        synchronized (LOCK) {
            SharedPreferences p = prefs(c);
            if (!p.getBoolean("running", false)) return false;
            if (p.getBoolean("strict", false)) return false;
            if (p.getInt("breaksUsed", 0) >= MAX_BREAKS) return false;
            long pending = p.getLong("pendingBreak", 0L);
            if (pending <= 0L) return false;
            p.edit()
                .putInt("breaksUsed", p.getInt("breaksUsed", 0) + 1)
                .putLong("breakUntil", now + BREAK_LENGTH_MS)
                .putLong("pendingBreak", 0L)
                .commit();
            return true;
        }
    }

    /* ---------------- permissions ---------------- */

    public static boolean hasUsageAccess(Context c) {
        try {
            AppOpsManager ops = (AppOpsManager) c.getSystemService(Context.APP_OPS_SERVICE);
            if (ops == null) return false;
            int mode;
            if (Build.VERSION.SDK_INT >= 29) {
                mode = ops.unsafeCheckOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), c.getPackageName());
            } else {
                mode = ops.checkOpNoThrow(AppOpsManager.OPSTR_GET_USAGE_STATS, Process.myUid(), c.getPackageName());
            }
            if (mode == AppOpsManager.MODE_ALLOWED) return true;
            if (mode == AppOpsManager.MODE_DEFAULT) {
                return c.checkCallingOrSelfPermission(android.Manifest.permission.PACKAGE_USAGE_STATS) == PackageManager.PERMISSION_GRANTED;
            }
        } catch (Exception ignored) {}
        return false;
    }

    public static boolean canDrawOverlays(Context c) {
        try {
            return Build.VERSION.SDK_INT < 23 || Settings.canDrawOverlays(c);
        } catch (Exception e) {
            return false;
        }
    }

    public static boolean notificationsEnabled(Context c) {
        try {
            if (Build.VERSION.SDK_INT >= 33 && c.checkSelfPermission("android.permission.POST_NOTIFICATIONS") != PackageManager.PERMISSION_GRANTED) return false;
            NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
            return nm == null || nm.areNotificationsEnabled();
        } catch (Exception e) {
            return false;
        }
    }

    /* ---------------- which apps are never blocked ---------------- */

    private static void addResolved(Context c, Set<String> out, Intent intent) {
        try {
            PackageManager pm = c.getPackageManager();
            List<ResolveInfo> list = pm.queryIntentActivities(intent, 0);
            if (list == null) return;
            for (ResolveInfo ri : list) {
                if (ri != null && ri.activityInfo != null && ri.activityInfo.packageName != null) out.add(ri.activityInfo.packageName);
            }
        } catch (Exception ignored) {}
    }

    /** Phone, messages, emergency, Settings, launchers, system UI and Thrive are never blocked. */
    public static Set<String> protectedPackages(Context c) {
        Set<String> cached = protectedCache;
        if (cached != null) return cached;
        Set<String> out = new HashSet<>();
        out.add(c.getPackageName());
        out.add("android");
        out.add("com.android.systemui");
        out.add("com.android.settings");
        out.add("com.android.phone");
        out.add("com.android.server.telecom");
        out.add("com.android.localphone");
        out.add("com.android.emergency");
        out.add("com.android.dialer");
        out.add("com.google.android.dialer");
        out.add("com.android.contacts");
        out.add("com.google.android.contacts");
        out.add("com.android.mms");
        out.add("com.android.messaging");
        out.add("com.google.android.apps.messaging");
        out.add("com.samsung.android.messaging");
        out.add("com.samsung.android.dialer");
        out.add("com.android.intentresolver");
        out.add("com.google.android.permissioncontroller");
        out.add("com.android.permissioncontroller");
        out.add("com.android.packageinstaller");
        out.add("com.google.android.packageinstaller");
        try {
            PackageManager pm = c.getPackageManager();
            Intent dial = new Intent(Intent.ACTION_DIAL);
            addResolved(c, out, dial);
            addResolved(c, out, new Intent(Intent.ACTION_DIAL, Uri.parse("tel:112")));
            addResolved(c, out, new Intent(Intent.ACTION_SENDTO, Uri.parse("smsto:0")));
            addResolved(c, out, new Intent(Intent.ACTION_SENDTO, Uri.parse("sms:0")));
            for (ResolveInfo ri : pm.queryIntentActivities(new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_HOME), 0)) {
                if (ri != null && ri.activityInfo != null && ri.activityInfo.packageName != null) out.add(ri.activityInfo.packageName);
            }
        } catch (Exception ignored) {}
        protectedCache = out;
        return out;
    }

    public static boolean isProtected(Context c, String pkg) {
        if (pkg == null || pkg.isEmpty()) return true;
        return protectedPackages(c).contains(pkg);
    }

    /** Transient system panels that may take focus briefly without meaning the person left. */
    public static boolean isTransientPanel(String pkg) {
        return "android".equals(pkg) || "com.android.systemui".equals(pkg);
    }

    public static boolean isBlocked(Context c, String pkg) {
        if (pkg == null || pkg.isEmpty() || isProtected(c, pkg)) return false;
        return dailyDue(c,pkg) || timerBlocks(c,pkg,System.currentTimeMillis());
    }

    public static String labelFor(Context c, String pkg) {
        JSONArray list = apps(c);
        for (int i = 0; i < list.length(); i++) {
            JSONObject o = list.optJSONObject(i);
            if (o != null && pkg != null && pkg.equals(o.optString("pkg"))) {
                String l = o.optString("label", "");
                if (!l.isEmpty()) return l;
            }
        }
        try {
            PackageManager pm = c.getPackageManager();
            return String.valueOf(pm.getApplicationLabel(pm.getApplicationInfo(pkg, 0)));
        } catch (Exception e) {
            return "This app";
        }
    }

    /* ---------------- installed apps (for the picker) ---------------- */

    /** Launchable apps the person is allowed to block, sorted by name. */
    public static JSONArray listApps(Context c) {
        JSONArray out = new JSONArray();
        try {
            PackageManager pm = c.getPackageManager();
            Intent main = new Intent(Intent.ACTION_MAIN).addCategory(Intent.CATEGORY_LAUNCHER);
            List<ResolveInfo> list = pm.queryIntentActivities(main, 0);
            Map<String, String> seen = new LinkedHashMap<>();
            for (ResolveInfo ri : list) {
                if (ri == null || ri.activityInfo == null) continue;
                String pkg = ri.activityInfo.packageName;
                if (pkg == null || pkg.isEmpty() || seen.containsKey(pkg)) continue;
                if (isProtected(c, pkg)) continue;
                if (pm.getLaunchIntentForPackage(pkg) == null) continue;
                String label;
                try {
                    CharSequence cs = ri.loadLabel(pm);
                    label = cs == null ? "" : cs.toString().trim();
                } catch (Exception e) {
                    label = "";
                }
                if (label.isEmpty()) label = pkg;
                seen.put(pkg, label);
            }
            List<Map.Entry<String, String>> rows = new ArrayList<>(seen.entrySet());
            Collections.sort(rows, new Comparator<Map.Entry<String, String>>() {
                @Override public int compare(Map.Entry<String, String> a, Map.Entry<String, String> b) {
                    return a.getValue().compareToIgnoreCase(b.getValue());
                }
            });
            for (Map.Entry<String, String> row : rows) {
                JSONObject o = new JSONObject();
                o.put("pkg", row.getKey());
                o.put("label", row.getValue());
                out.put(o);
            }
        } catch (Exception ignored) {}
        return out;
    }

    public static boolean isInstalled(Context c, String pkg) {
        try {
            return c.getPackageManager().getLaunchIntentForPackage(pkg) != null;
        } catch (Exception e) {
            return false;
        }
    }

    /* ---------------- foreground app detection (UsageStatsManager, no Accessibility) ---------------- */

    /** Package of the app most recently brought to the front, or null when unknown. */
    public static String lastForegroundPackage(Context c, long now) {
        try {
            UsageStatsManager usm = (UsageStatsManager) c.getSystemService(Context.USAGE_STATS_SERVICE);
            if (usm == null) return null;
            UsageEvents events = usm.queryEvents(now - 30000L, now + 1L);
            if (events == null) return null;
            UsageEvents.Event ev = new UsageEvents.Event();
            String last = null;
            while (events.hasNextEvent()) {
                if (!events.getNextEvent(ev)) break;
                if (ev.getEventType() == UsageEvents.Event.MOVE_TO_FOREGROUND) {
                    String p = ev.getPackageName();
                    if (p != null && !p.isEmpty()) last = p;
                }
            }
            return last;
        } catch (Exception e) {
            return null;
        }
    }

    /* ---------------- notifications ---------------- */

    public static void ensureChannels(Context c) {
        if (Build.VERSION.SDK_INT < 26) return;
        try {
            NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm == null) return;
            if (nm.getNotificationChannel(CHANNEL_TIMER) == null) {
                NotificationChannel ch = new NotificationChannel(CHANNEL_TIMER, "Focus session", NotificationManager.IMPORTANCE_LOW);
                ch.setDescription("Time left in a running focus session");
                ch.setShowBadge(false);
                ch.setSound(null, null);
                nm.createNotificationChannel(ch);
            }
            if (nm.getNotificationChannel(CHANNEL_GUARD) == null) {
                NotificationChannel ch = new NotificationChannel(CHANNEL_GUARD, "Focus guard", NotificationManager.IMPORTANCE_MIN);
                ch.setDescription("Keeps blocked apps covered while a focus session runs");
                ch.setShowBadge(false);
                ch.setSound(null, null);
                nm.createNotificationChannel(ch);
            }
            if (nm.getNotificationChannel(CHANNEL_DONE) == null) {
                NotificationChannel ch = new NotificationChannel(CHANNEL_DONE, "Focus finished", NotificationManager.IMPORTANCE_DEFAULT);
                ch.setDescription("Tells you when a focus session is complete");
                nm.createNotificationChannel(ch);
            }
        } catch (Exception ignored) {}
    }

    private static PendingIntent openAppIntent(Context c) {
        Intent launch = c.getPackageManager().getLaunchIntentForPackage(c.getPackageName());
        if (launch == null) launch = new Intent();
        launch.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        int flags = PendingIntent.FLAG_UPDATE_CURRENT;
        if (Build.VERSION.SDK_INT >= 23) flags |= PendingIntent.FLAG_IMMUTABLE;
        return PendingIntent.getActivity(c, 7301, launch, flags);
    }

    public static String fmt(long ms) {
        long sec = Math.max(0L, ms / 1000L);
        long h = sec / 3600L, m = (sec % 3600L) / 60L, s = sec % 60L;
        if (h > 0) return h + ":" + (m < 10 ? "0" : "") + m + ":" + (s < 10 ? "0" : "") + s;
        return (m < 10 ? "0" : "") + m + ":" + (s < 10 ? "0" : "") + s;
    }

    public static Notification timerNotification(Context c, long now) {
        long remain = Math.max(0L, endsAt(c) - now);
        String text = fmt(remain) + " left" + (strict(c) ? " · Strict mode" : " · Gentle mode");
        NotificationCompat.Builder b = new NotificationCompat.Builder(c, CHANNEL_TIMER)
            .setSmallIcon(android.R.drawable.ic_lock_idle_lock)
            .setContentTitle("Focus session running")
            .setContentText(text)
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .setCategory(NotificationCompat.CATEGORY_STOPWATCH)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setContentIntent(openAppIntent(c));
        if (Build.VERSION.SDK_INT >= 31) {
            try { b.setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE); } catch (Throwable ignored) {}
        }
        return b.build();
    }

    public static Notification guardNotification(Context c) {
        NotificationCompat.Builder b = new NotificationCompat.Builder(c, CHANNEL_GUARD)
            .setSmallIcon(android.R.drawable.ic_lock_idle_lock)
            .setContentTitle("Focus is on")
            .setContentText(dailyEnabled(c) ? "Daily Focus is active. Your challenge resets each day." : "Blocked apps stay covered while your session runs.")
            .setOngoing(true)
            .setOnlyAlertOnce(true)
            .setSilent(true)
            .setPriority(NotificationCompat.PRIORITY_MIN)
            .setContentIntent(openAppIntent(c));
        if (Build.VERSION.SDK_INT >= 31) {
            try { b.setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE); } catch (Throwable ignored) {}
        }
        return b.build();
    }

    public static Notification doneNotification(Context c) {
        NotificationCompat.Builder b = new NotificationCompat.Builder(c, CHANNEL_DONE)
            .setSmallIcon(android.R.drawable.ic_lock_idle_lock)
            .setContentTitle("Focus session complete")
            .setContentText("You stayed with it for the whole session. Well done.")
            .setAutoCancel(true)
            .setPriority(NotificationCompat.PRIORITY_DEFAULT)
            .setContentIntent(openAppIntent(c));
        return b.build();
    }

    /* ---------------- keeping services alive across restarts ---------------- */

    private static void startOne(Context c, Intent intent) {
        try {
            if (Build.VERSION.SDK_INT >= 26) c.startForegroundService(intent); else c.startService(intent);
        } catch (Exception ignored) {}
    }

    /** Starts only the guard (used by the timer service so the two do not keep starting each other). */
    public static void startGuardService(Context c) {
        c = c.getApplicationContext();
        startOne(c, new Intent(c, ThriveFocusGuardService.class));
    }

    public static void startServices(Context c) {
        c = c.getApplicationContext();
        startOne(c, new Intent(c, ThriveFocusService.class));
        startOne(c, new Intent(c, ThriveFocusGuardService.class));
    }

    public static void stopServices(Context c) {
        c = c.getApplicationContext();
        if (!dailyEnabled(c)) { try { c.stopService(new Intent(c, ThriveFocusGuardService.class)); } catch (Exception ignored) {} }
        try { c.stopService(new Intent(c, ThriveFocusService.class)); } catch (Exception ignored) {}
        try {
            NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null) { nm.cancel(NOTIF_TIMER); if (!dailyEnabled(c)) nm.cancel(NOTIF_GUARD); }
        } catch (Exception ignored) {}
        try {
            Intent end = new Intent(ACTION_SESSION_ENDED).setPackage(c.getPackageName());
            c.sendBroadcast(end);
        } catch (Exception ignored) {}
    }

    /** Called after a reboot or an app update: bring a still-running session back. */
    public static void resumeIfNeeded(Context c) {
        c = c.getApplicationContext();
        long now = System.currentTimeMillis();
        if (!isRunning(c)) { if(dailyEnabled(c)) { ensureChannels(c); startGuardService(c); } return; }
        if (prefs(c).getLong("endsAt", 0L) <= now) {
            finishSession(c, true, now);
        } else {
            ensureChannels(c);
            startServices(c);
        }
    }

    /** Removes any leftover timer/guard notifications (for example after an app update). */
    public static void clearStaleNotifications(Context c) {
        if (isRunning(c)) return;
        try {
            NotificationManager nm = (NotificationManager) c.getSystemService(Context.NOTIFICATION_SERVICE);
            if (nm != null) { nm.cancel(NOTIF_TIMER); if (!dailyEnabled(c)) nm.cancel(NOTIF_GUARD); }
        } catch (Exception ignored) {}
    }
}
