package __PACKAGE__;

import android.app.KeyguardManager;
import android.app.Service;
import android.content.Context;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;
import android.os.PowerManager;

import androidx.core.app.ServiceCompat;

/**
 * Focus guard. Polls UsageStatsManager about every 400 ms (no AccessibilityService) and shows
 * ThriveFocusOverlayActivity over apps that the person chose to block. It steps aside during a
 * confirmed gentle-mode break, comes back when the break ends, and lifts the overlay as soon as
 * the person moves to an allowed app (or the home screen).
 */
public class ThriveFocusGuardService extends Service {
    private static final long POLL_MS = 400L;
    private static final long LAUNCH_RETRY_MS = 1500L;

    private Handler handler;
    private long lastLaunchAttempt = 0L;

    private final Runnable tick = new Runnable() {
        @Override public void run() {
            try { scan(); } catch (Exception ignored) {}
            if (handler != null) {
                long now=System.currentTimeMillis();
                long delay=ThriveFocus.sessionActive(ThriveFocusGuardService.this,now)?POLL_MS:
                    ThriveFocus.dailyDone(ThriveFocusGuardService.this)?10000L:650L;
                handler.postDelayed(this,delay);
            }
        }
    };

    @Override
    public void onCreate() {
        super.onCreate();
        handler = new Handler(Looper.getMainLooper());
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        long now = System.currentTimeMillis();
        if (!ThriveFocus.guardNeeded(this, now)) {
            if (ThriveFocus.isRunning(this)) ThriveFocus.finishSession(this, true, now);
            stopSelf();
            return START_NOT_STICKY;
        }
        ThriveFocus.ensureChannels(this);
        int type = Build.VERSION.SDK_INT >= 34 ? ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE : 0;
        try {
            ServiceCompat.startForeground(this, ThriveFocus.NOTIF_GUARD, ThriveFocus.guardNotification(this), type);
        } catch (Exception e) {
            stopSelf();
            return START_NOT_STICKY;
        }
        if (handler == null) handler = new Handler(Looper.getMainLooper());
        handler.removeCallbacks(tick);
        handler.postDelayed(tick, POLL_MS);
        return START_STICKY;
    }

    private void scan() {
        long now = System.currentTimeMillis();
        if (ThriveFocus.isRunning(this) && now >= ThriveFocus.endsAt(this)) {
            ThriveFocus.finishSession(this, true, now);
        }
        if (!ThriveFocus.guardNeeded(this,now)) { stopSelf(); return; }
        // After daily completion, leave the service idle until the next local date.
        if (!ThriveFocus.sessionActive(this,now) && ThriveFocus.dailyDone(this)) return;

        // The screen may be off or locked: do not start anything over the lock screen.
        boolean interactive = true;
        try {
            PowerManager pm = (PowerManager) getSystemService(Context.POWER_SERVICE);
            if (pm != null) interactive = pm.isInteractive();
            KeyguardManager km = (KeyguardManager) getSystemService(Context.KEYGUARD_SERVICE);
            if (km != null && km.isKeyguardLocked()) interactive = false;
        } catch (Exception ignored) {}
        if (!interactive) return;

        // A gentle-mode break request completes after its 10-second wait even if the overlay closed.
        long pending = ThriveFocus.pendingBreak(this);
        if (pending > 0L && now >= pending) ThriveFocus.confirmBreak(this, now);

        String fg = ThriveFocus.lastForegroundPackage(this, now);
        String own = getPackageName();

        if (ThriveFocus.overlayVisible) {
            // Overlay is up. Lift it only when the person has moved on to an allowed app or home.
            if (fg != null && !fg.equals(own) && !ThriveFocus.isTransientPanel(fg) && !ThriveFocus.isBlocked(this, fg)) {
                finishOverlay();
            }
            return;
        }

        if (fg == null || fg.equals(own) || ThriveFocus.isTransientPanel(fg)) {
            // The overlay has just been dismissed and Thrive itself (or the system panel) is in front:
            // give the next app a moment to come forward before deciding again.
            return;
        }

        if (ThriveFocus.isBlocked(this, fg)) {
            if (now - lastLaunchAttempt >= LAUNCH_RETRY_MS) {
                lastLaunchAttempt = now;
                showOverlay(fg);
            }
        }
    }

    private void showOverlay(String pkg) {
        try {
            Intent i = new Intent(this, ThriveFocusOverlayActivity.class);
            i.putExtra(ThriveFocusOverlayActivity.EXTRA_PKG, pkg);
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP | Intent.FLAG_ACTIVITY_CLEAR_TOP);
            startActivity(i);
        } catch (Exception ignored) {}
    }

    private void finishOverlay() {
        try {
            Intent i = new Intent(ThriveFocus.ACTION_FINISH_OVERLAY).setPackage(getPackageName());
            sendBroadcast(i);
        } catch (Exception ignored) {}
    }

    @Override
    public void onDestroy() {
        if (handler != null) handler.removeCallbacks(tick);
        handler = null;
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
