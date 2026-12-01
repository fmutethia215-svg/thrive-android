package __PACKAGE__;
__R_IMPORT__
import android.content.Context;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

/** Receives today's steps, tasks and verses from the Thrive web app and redraws the home screen widgets. */
@CapacitorPlugin(name = "ThriveWidget")
public class ThriveWidgetPlugin extends Plugin {
    @PluginMethod
    public void update(PluginCall call) {
        String json = call.getString("data");
        if (json == null || json.isEmpty()) {
            call.reject("No widget data");
            return;
        }
        Context ctx = getContext();
        ctx.getSharedPreferences(ThriveWidgets.PREFS, Context.MODE_PRIVATE).edit().putString("data", json).apply();
        ThriveWidgets.refreshAll(ctx);
        call.resolve();
    }
}
