package __PACKAGE__;

import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Build;
import android.provider.Settings;

import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.util.HashSet;
import java.util.Set;

import org.json.JSONArray;
import org.json.JSONObject;

/**
 * Capacitor bridge for Focus mode (window.ThriveFocus in src/native-bridge.js).
 * All state stays on the phone in SharedPreferences "thrive_focus".
 */
@CapacitorPlugin(name = "ThriveFocus")
public class ThriveFocusPlugin extends Plugin {

    private JSObject permissionsObject(Context c) {
        JSObject o = new JSObject();
        o.put("usageAccess", ThriveFocus.hasUsageAccess(c));
        o.put("overlay", ThriveFocus.canDrawOverlays(c));
        o.put("notifications", ThriveFocus.notificationsEnabled(c));
        return o;
    }

    private JSObject statusObject(Context c) {
        JSObject o;
        try {
            o = new JSObject(statusJson(c).toString());
        } catch (Exception e) {
            o = new JSObject();
        }
        return o;
    }

    private JSONObject statusJson(Context c) throws Exception {
        long now = System.currentTimeMillis();
        JSONObject o = new JSONObject();
        o.put("running", ThriveFocus.sessionActive(c, now));
        o.put("startedAt", ThriveFocus.startedAt(c));
        o.put("endsAt", ThriveFocus.endsAt(c));
        o.put("durationMin", ThriveFocus.durationMin(c));
        o.put("durationSec", ThriveFocus.durationSec(c));
        o.put("dailyEnabled", ThriveFocus.dailyEnabled(c));
        o.put("dailyDone", ThriveFocus.dailyDone(c));
        o.put("dailyVerified", ThriveFocus.dailyVerified(c));
        o.put("dailyApps", ThriveFocus.dailyApps(c));
        o.put("strict", ThriveFocus.strict(c));
        JSONArray apps = new JSONArray();
        JSONArray stored = ThriveFocus.apps(c);
        for (int i = 0; i < stored.length(); i++) {
            JSONObject a = stored.optJSONObject(i);
            if (a == null || a.optString("pkg", "").isEmpty()) continue;
            String pkg = a.optString("pkg");
            JSONObject row = new JSONObject();
            row.put("pkg", pkg);
            row.put("label", a.optString("label", pkg));
            apps.put(row);
        }
        o.put("apps", apps);
        o.put("breaksUsed", ThriveFocus.breaksUsed(c));
        o.put("breaksLeft", ThriveFocus.breaksLeft(c));
        o.put("breakUntil", ThriveFocus.breakUntil(c));
        o.put("pendingBreak", ThriveFocus.pendingBreak(c));
        o.put("breakActive", ThriveFocus.breakActive(c, now));
        o.put("usageAccess", ThriveFocus.hasUsageAccess(c));
        o.put("overlay", ThriveFocus.canDrawOverlays(c));
        o.put("notifications", ThriveFocus.notificationsEnabled(c));
        o.put("history", ThriveFocus.history(c));
        return o;
    }

    @PluginMethod
    public void status(PluginCall call) {
        call.resolve(statusObject(getContext()));
    }

    @PluginMethod
    public void permissions(PluginCall call) {
        call.resolve(permissionsObject(getContext()));
    }

    @PluginMethod
    public void openPermission(PluginCall call) {
        Context c = getContext();
        String which = call.getString("which", "usage");
        try {
            Intent i;
            if ("overlay".equals(which)) {
                i = new Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, Uri.parse("package:" + c.getPackageName()));
            } else if ("notifications".equals(which)) {
                if (Build.VERSION.SDK_INT >= 26) {
                    i = new Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS);
                    i.putExtra(Settings.EXTRA_APP_PACKAGE, c.getPackageName());
                } else {
                    i = new Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:" + c.getPackageName()));
                }
            } else {
                i = new Intent(Settings.ACTION_USAGE_ACCESS_SETTINGS, Uri.parse("package:" + c.getPackageName()));
            }
            i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK);
            c.startActivity(i);
            call.resolve(permissionsObject(c));
        } catch (Exception e) {
            call.reject("Could not open that setting: " + String.valueOf(e.getMessage()), e);
        }
    }

    @PluginMethod
    public void listApps(PluginCall call) {
        try {
            JSONArray list = ThriveFocus.listApps(getContext());
            JSArray arr = new JSArray();
            for (int i = 0; i < list.length(); i++) {
                JSONObject a = list.optJSONObject(i);
                if (a == null) continue;
                JSObject row = new JSObject();
                row.put("pkg", a.optString("pkg"));
                row.put("label", a.optString("label"));
                arr.put(row);
            }
            JSObject out = new JSObject();
            out.put("apps", arr);
            call.resolve(out);
        } catch (Exception e) {
            call.reject("Could not read installed apps.", e);
        }
    }

    @PluginMethod
    public void start(PluginCall call) {
        Context c = getContext();
        long now = System.currentTimeMillis();
        try {
            if (ThriveFocus.sessionActive(c, now)) {
                call.reject("A focus session is already running.");
                return;
            }
            if (!ThriveFocus.hasUsageAccess(c) || !ThriveFocus.canDrawOverlays(c)) {
                call.reject("Usage access and display over other apps are needed first.");
                return;
            }
            int seconds = ThriveFocus.clampSeconds(call.getInt("seconds", call.getInt("minutes",45) * 60));
            boolean strict = Boolean.TRUE.equals(call.getBoolean("strict", false));
            JSArray apps = call.getArray("apps");
            JSObject labels = call.getObject("labels", new JSObject());
            if (apps == null || apps.length() == 0) {
                call.reject("Choose at least one app to block.");
                return;
            }
            JSONArray clean = new JSONArray();
            Set<String> seen = new HashSet<>();
            for (int i = 0; i < apps.length(); i++) {
                String pkg = apps.getString(i);
                if (pkg == null || pkg.isEmpty() || seen.contains(pkg)) continue;
                if (ThriveFocus.isProtected(c, pkg)) continue;
                if (!ThriveFocus.isInstalled(c, pkg)) continue;
                String label = labels != null ? labels.optString(pkg, pkg) : pkg;
                if (label == null || label.isEmpty()) label = pkg;
                JSONObject row = new JSONObject();
                row.put("pkg", pkg);
                row.put("label", label);
                clean.put(row);
                seen.add(pkg);
            }
            if (clean.length() == 0) {
                call.reject("None of those apps can be blocked. Calls, messages, emergency, Settings and Thrive are never blocked.");
                return;
            }
            ThriveFocus.overlayVisible = false;
            ThriveFocus.startSession(c, seconds, strict, clean, now);
            call.resolve(statusObject(c));
        } catch (Exception e) {
            call.reject("Focus could not start: " + String.valueOf(e.getMessage()), e);
        }
    }

    @PluginMethod
    public void setDaily(PluginCall call) {
        Context c=getContext();
        boolean enabled=Boolean.TRUE.equals(call.getBoolean("enabled",false));
        try {
            if (enabled && (!ThriveFocus.hasUsageAccess(c) || !ThriveFocus.canDrawOverlays(c))) {
                call.reject("Allow usage access and display over other apps first."); return;
            }
            JSArray selected=call.getArray("apps");
            JSObject labels=call.getObject("labels",new JSObject());
            JSONArray clean=new JSONArray(); Set<String> seen=new HashSet<>();
            if (selected!=null) for(int i=0;i<selected.length();i++) {
                String pkg=selected.optString(i,"");
                if(pkg.isEmpty() || !seen.add(pkg) || ThriveFocus.isProtected(c,pkg) || !ThriveFocus.isInstalled(c,pkg)) continue;
                JSONObject row=new JSONObject();row.put("pkg",pkg);row.put("label",labels.optString(pkg,pkg));clean.put(row);
            }
            if(enabled && clean.length()==0) { call.reject("Choose at least one app first."); return; }
            ThriveFocus.setDaily(c,enabled,clean);
            call.resolve(statusObject(c));
        } catch(Exception e) { call.reject("Could not update daily Focus: "+e.getMessage(),e); }
    }

    @PluginMethod
    public void networkStatus(PluginCall call) {
        JSObject out=new JSObject();
        try {
            android.net.ConnectivityManager cm=(android.net.ConnectivityManager)getContext().getSystemService(Context.CONNECTIVITY_SERVICE);
            android.net.Network n=cm==null?null:cm.getActiveNetwork();
            android.net.NetworkCapabilities cap=n==null?null:cm.getNetworkCapabilities(n);
            out.put("connected",cap!=null && cap.hasCapability(android.net.NetworkCapabilities.NET_CAPABILITY_INTERNET) && cap.hasCapability(android.net.NetworkCapabilities.NET_CAPABILITY_VALIDATED));
            out.put("networkAvailable",cap!=null);
        } catch(Exception e) { call.reject("Network status unavailable",e); return; }
        call.resolve(out);
    }

    @PluginMethod
    public void stop(PluginCall call) {
        Context c = getContext();
        try {
            if (ThriveFocus.isRunning(c)) ThriveFocus.finishSession(c, false, System.currentTimeMillis());
            call.resolve(statusObject(c));
        } catch (Exception e) {
            call.reject("Could not end the session: " + String.valueOf(e.getMessage()), e);
        }
    }
}
