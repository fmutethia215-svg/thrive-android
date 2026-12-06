package __PACKAGE__;

import android.Manifest;
import android.app.AlarmManager;
import android.app.PendingIntent;
import android.content.Context;
import android.content.Intent;
import android.content.SharedPreferences;
import android.content.pm.PackageManager;
import android.hardware.Sensor;
import android.hardware.SensorEvent;
import android.hardware.SensorEventListener;
import android.hardware.SensorManager;
import android.os.Build;
import android.os.Handler;
import android.os.Looper;
import android.os.SystemClock;
import androidx.core.content.ContextCompat;
import java.text.SimpleDateFormat;
import java.util.ArrayList;
import java.util.Calendar;
import java.util.Collections;
import java.util.Date;
import java.util.Iterator;
import java.util.Locale;
import org.json.JSONObject;

/**
 * All-day steps. The phone's built-in step counter keeps counting while Thrive is closed;
 * Thrive reads it every 15 minutes (and whenever the app is open) and keeps a total per day.
 * Nothing runs until the person turns it on in Health and allows "Physical activity".
 */
public final class ThriveSteps {
    public static final String PREFS = "thrive_steps";
    static final String ACTION_SAMPLE = "thrive.steps.SAMPLE";
    private static final int KEEP_DAYS = 21;

    private ThriveSteps() {}

    static SharedPreferences prefs(Context c) {
        return c.getSharedPreferences(PREFS, Context.MODE_PRIVATE);
    }

    public static boolean available(Context c) {
        SensorManager sm = (SensorManager) c.getSystemService(Context.SENSOR_SERVICE);
        return sm != null && sm.getDefaultSensor(Sensor.TYPE_STEP_COUNTER) != null;
    }

    public static boolean granted(Context c) {
        if (Build.VERSION.SDK_INT < 29) return true;
        return ContextCompat.checkSelfPermission(c, Manifest.permission.ACTIVITY_RECOGNITION) == PackageManager.PERMISSION_GRANTED;
    }

    public static boolean enabled(Context c) {
        return prefs(c).getBoolean("enabled", false) && granted(c);
    }

    public static void setEnabled(Context c, boolean on) {
        SharedPreferences.Editor e = prefs(c).edit().putBoolean("enabled", on);
        // Start from the counter's next reading, so time spent switched off is never counted.
        e.putLong("last", -1L).putLong("lastAt", 0L).apply();
        if (on) schedule(c); else cancel(c);
    }

    public static String day(long t) {
        return new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date(t));
    }

    private static long midnight(long t) {
        Calendar k = Calendar.getInstance();
        k.setTimeInMillis(t);
        k.set(Calendar.HOUR_OF_DAY, 0);
        k.set(Calendar.MINUTE, 0);
        k.set(Calendar.SECOND, 0);
        k.set(Calendar.MILLISECOND, 0);
        return k.getTimeInMillis();
    }

    public static JSONObject days(Context c) {
        try {
            return new JSONObject(prefs(c).getString("days", "{}"));
        } catch (Exception e) {
            return new JSONObject();
        }
    }

    /** Today's steps, or -1 when all-day counting is off. */
    public static long today(Context c) {
        if (!enabled(c)) return -1;
        return days(c).optLong(day(System.currentTimeMillis()), 0);
    }

    private static void add(JSONObject d, String key, long n) throws Exception {
        if (n <= 0) return;
        d.put(key, d.optLong(key, 0) + n);
    }

    static synchronized void record(Context c, long counter) {
        SharedPreferences s = prefs(c);
        long now = System.currentTimeMillis();
        long last = s.getLong("last", -1L);
        long lastAt = s.getLong("lastAt", 0L);
        JSONObject d = days(c);
        try {
            if (last >= 0 && lastAt > 0) {
                // After a restart the phone's counter begins again from zero.
                long delta = counter >= last ? counter - last : counter;
                if (delta > 0) {
                    String today = day(now);
                    String before = day(lastAt);
                    if (today.equals(before)) {
                        add(d, today, delta);
                    } else {
                        // The reading spans midnight: share the steps by time.
                        double span = Math.max(1, now - lastAt);
                        double share = Math.max(0, Math.min(1, (now - midnight(now)) / span));
                        long todayPart = Math.round(delta * share);
                        add(d, today, todayPart);
                        add(d, before, delta - todayPart);
                    }
                }
            }
            String today = day(now);
            if (!d.has(today)) d.put(today, 0);
            ArrayList<String> keys = new ArrayList<>();
            Iterator<String> it = d.keys();
            while (it.hasNext()) keys.add(it.next());
            Collections.sort(keys);
            for (int i = 0; i < keys.size() - KEEP_DAYS; i++) d.remove(keys.get(i));
        } catch (Exception e) {
            // Keep the previous totals if anything goes wrong.
        }
        s.edit().putLong("last", counter).putLong("lastAt", now).putString("days", d.toString()).apply();
    }

    /** Reads the step counter once, then runs done (on the main thread). */
    public static void sample(Context context, final Runnable done) {
        final Context c = context.getApplicationContext();
        final SensorManager sm = (SensorManager) c.getSystemService(Context.SENSOR_SERVICE);
        final Sensor sensor = sm == null ? null : sm.getDefaultSensor(Sensor.TYPE_STEP_COUNTER);
        final Handler h = new Handler(Looper.getMainLooper());
        if (sensor == null || !granted(c) || !prefs(c).getBoolean("enabled", false)) {
            if (done != null) h.post(done);
            return;
        }
        final boolean[] finished = { false };
        final SensorEventListener[] ref = new SensorEventListener[1];
        final Runnable finish = new Runnable() {
            @Override
            public void run() {
                if (finished[0]) return;
                finished[0] = true;
                try { sm.unregisterListener(ref[0]); } catch (Exception ignored) {}
                if (done != null) done.run();
            }
        };
        ref[0] = new SensorEventListener() {
            @Override
            public void onSensorChanged(SensorEvent event) {
                if (finished[0] || event == null || event.values == null || event.values.length == 0) return;
                record(c, (long) event.values[0]);
                h.post(finish);
            }

            @Override
            public void onAccuracyChanged(Sensor s, int accuracy) {}
        };
        boolean ok;
        try {
            ok = sm.registerListener(ref[0], sensor, SensorManager.SENSOR_DELAY_NORMAL, h);
        } catch (Exception e) {
            ok = false;
        }
        if (!ok) {
            h.post(finish);
            return;
        }
        h.postDelayed(finish, 8000);
    }

    private static PendingIntent alarm(Context c) {
        Intent i = new Intent(c, ThriveStepsReceiver.class).setAction(ACTION_SAMPLE);
        return PendingIntent.getBroadcast(c, 7102, i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    public static void schedule(Context c) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (am == null) return;
        am.setInexactRepeating(AlarmManager.ELAPSED_REALTIME_WAKEUP, SystemClock.elapsedRealtime() + 60000L, AlarmManager.INTERVAL_FIFTEEN_MINUTES, alarm(c));
    }

    public static void cancel(Context c) {
        AlarmManager am = (AlarmManager) c.getSystemService(Context.ALARM_SERVICE);
        if (am != null) am.cancel(alarm(c));
    }
}
