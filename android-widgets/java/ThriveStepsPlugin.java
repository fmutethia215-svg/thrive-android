package __PACKAGE__;

import android.Manifest;
import android.content.Context;
import android.os.Build;
import com.getcapacitor.JSObject;
import com.getcapacitor.PermissionState;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;
import com.getcapacitor.annotation.Permission;
import com.getcapacitor.annotation.PermissionCallback;

/** All-day steps for the Thrive web app: status, turn on (asks for Physical activity), turn off, read. */
@CapacitorPlugin(
    name = "ThriveSteps",
    permissions = { @Permission(alias = "activity", strings = { Manifest.permission.ACTIVITY_RECOGNITION }) }
)
public class ThriveStepsPlugin extends Plugin {
    private JSObject state() {
        Context c = getContext();
        JSObject o = new JSObject();
        o.put("available", ThriveSteps.available(c));
        o.put("granted", ThriveSteps.granted(c));
        o.put("enabled", ThriveSteps.enabled(c));
        o.put("today", ThriveSteps.day(System.currentTimeMillis()));
        JSObject days;
        try {
            days = new JSObject(ThriveSteps.days(c).toString());
        } catch (Exception e) {
            days = new JSObject();
        }
        o.put("days", days);
        return o;
    }

    @PluginMethod
    public void status(PluginCall call) {
        call.resolve(state());
    }

    @PluginMethod
    public void enable(PluginCall call) {
        if (!ThriveSteps.available(getContext())) {
            call.reject("This phone has no built-in step sensor.");
            return;
        }
        if (Build.VERSION.SDK_INT >= 29 && getPermissionState("activity") != PermissionState.GRANTED) {
            requestPermissionForAlias("activity", call, "afterPermission");
            return;
        }
        turnOn(call);
    }

    @PermissionCallback
    private void afterPermission(PluginCall call) {
        if (ThriveSteps.granted(getContext())) turnOn(call);
        else call.resolve(state());
    }

    private void turnOn(final PluginCall call) {
        final Context c = getContext();
        ThriveSteps.setEnabled(c, true);
        ThriveSteps.sample(c, new Runnable() {
            @Override
            public void run() {
                try { ThriveWidgets.refreshAll(c); } catch (Exception ignored) {}
                call.resolve(state());
            }
        });
    }

    @PluginMethod
    public void disable(PluginCall call) {
        Context c = getContext();
        ThriveSteps.setEnabled(c, false);
        try { ThriveWidgets.refreshAll(c); } catch (Exception ignored) {}
        call.resolve(state());
    }

    @PluginMethod
    public void read(final PluginCall call) {
        if (!ThriveSteps.enabled(getContext())) {
            call.resolve(state());
            return;
        }
        ThriveSteps.sample(getContext(), new Runnable() {
            @Override
            public void run() {
                call.resolve(state());
            }
        });
    }
}
