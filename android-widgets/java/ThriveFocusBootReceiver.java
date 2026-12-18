package __PACKAGE__;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/**
 * Restores a running focus session after the phone restarts or Thrive is updated.
 * The session itself is stored on the device (SharedPreferences "thrive_focus").
 */
public class ThriveFocusBootReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        if (context == null || intent == null) return;
        String action = intent.getAction();
        if (action == null) return;
        if (Intent.ACTION_BOOT_COMPLETED.equals(action)
            || Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)
            || "android.intent.action.QUICKBOOT_POWERON".equals(action)) {
            try { ThriveFocus.resumeIfNeeded(context); } catch (Exception ignored) {}
        }
    }
}
