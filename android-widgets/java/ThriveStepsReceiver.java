package __PACKAGE__;

import android.content.BroadcastReceiver;
import android.content.Context;
import android.content.Intent;

/** Reads the step counter every 15 minutes, after a restart and before the phone shuts down. */
public class ThriveStepsReceiver extends BroadcastReceiver {
    @Override
    public void onReceive(Context context, Intent intent) {
        final Context c = context.getApplicationContext();
        if (!ThriveSteps.enabled(c)) return;
        String action = intent == null ? null : intent.getAction();
        if (Intent.ACTION_BOOT_COMPLETED.equals(action) || Intent.ACTION_MY_PACKAGE_REPLACED.equals(action)) {
            ThriveSteps.schedule(c);
        }
        final PendingResult result = goAsync();
        ThriveSteps.sample(c, new Runnable() {
            @Override
            public void run() {
                try { ThriveWidgets.refreshAll(c); } catch (Exception ignored) {}
                result.finish();
            }
        });
    }
}
