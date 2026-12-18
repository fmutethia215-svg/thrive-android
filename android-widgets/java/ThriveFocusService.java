package __PACKAGE__;

import android.app.NotificationManager;
import android.app.Service;
import android.content.Intent;
import android.content.pm.ServiceInfo;
import android.os.Build;
import android.os.Handler;
import android.os.IBinder;
import android.os.Looper;

import androidx.core.app.ServiceCompat;

/**
 * Focus timer. A foreground service that keeps the countdown notification current, logs the
 * session when the timer reaches zero and notifies the person. The session data itself lives in
 * SharedPreferences (ThriveFocus), so closing Thrive or swiping it from recents does not stop it.
 */
public class ThriveFocusService extends Service {
    private Handler handler;
    private Runnable ticker;
    private long lastNotifiedAt = 0L;

    @Override
    public void onCreate() {
        super.onCreate();
        handler = new Handler(Looper.getMainLooper());
    }

    @Override
    public int onStartCommand(Intent intent, int flags, int startId) {
        long now = System.currentTimeMillis();
        if (!ThriveFocus.sessionActive(this, now)) {
            if (ThriveFocus.isRunning(this)) ThriveFocus.finishSession(this, true, now);
            stopSelf();
            return START_NOT_STICKY;
        }
        ThriveFocus.ensureChannels(this);
        int type = Build.VERSION.SDK_INT >= 34 ? ServiceInfo.FOREGROUND_SERVICE_TYPE_SPECIAL_USE : 0;
        try {
            ServiceCompat.startForeground(this, ThriveFocus.NOTIF_TIMER, ThriveFocus.timerNotification(this, now), type);
        } catch (Exception e) {
            stopSelf();
            return START_NOT_STICKY;
        }
        lastNotifiedAt = now;
        ThriveFocus.startGuardService(this);
        if (handler == null) handler = new Handler(Looper.getMainLooper());
        if (ticker == null) {
            ticker = new Runnable() {
                @Override public void run() {
                    ThriveFocusService.this.tick();
                    if (handler != null) handler.postDelayed(this, 500L);
                }
            };
        }
        handler.removeCallbacks(ticker);
        handler.postDelayed(ticker, 500L);
        return START_STICKY;
    }

    private void tick() {
        long now = System.currentTimeMillis();
        if (!ThriveFocus.isRunning(this)) {
            stopSelf();
            return;
        }
        if (now >= ThriveFocus.endsAt(this)) {
            ThriveFocus.finishSession(this, true, now);
            stopSelf();
            return;
        }
        if (now - lastNotifiedAt >= 5000L) {
            lastNotifiedAt = now;
            try {
                NotificationManager nm = (NotificationManager) getSystemService(NOTIFICATION_SERVICE);
                if (nm != null) nm.notify(ThriveFocus.NOTIF_TIMER, ThriveFocus.timerNotification(this, now));
            } catch (Exception ignored) {}
        }
    }

    @Override
    public void onTaskRemoved(Intent rootIntent) {
        // Keep running when Thrive is swiped away; the session is still on.
    }

    @Override
    public void onDestroy() {
        if (handler != null && ticker != null) handler.removeCallbacks(ticker);
        ticker = null;
        handler = null;
        super.onDestroy();
    }

    @Override
    public IBinder onBind(Intent intent) {
        return null;
    }
}
