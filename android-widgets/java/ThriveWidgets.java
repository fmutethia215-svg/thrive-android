package __PACKAGE__;
__R_IMPORT__
import android.app.PendingIntent;
import android.appwidget.AppWidgetManager;
import android.content.ComponentName;
import android.content.Context;
import android.content.Intent;
import android.net.Uri;
import android.os.Bundle;
import android.view.View;
import android.widget.RemoteViews;
import java.text.NumberFormat;
import java.text.SimpleDateFormat;
import java.util.Date;
import java.util.Locale;
import org.json.JSONArray;
import org.json.JSONObject;

/** Draws the three Thrive home screen widgets from the data the app last saved. */
public final class ThriveWidgets {
    public static final String PREFS = "thrive_widget";
    public static final int TODAY = 0;
    public static final int STEPS = 1;
    public static final int VERSE = 2;

    private ThriveWidgets() {}

    public static void refreshAll(Context ctx) {
        AppWidgetManager m = AppWidgetManager.getInstance(ctx);
        update(ctx, m, m.getAppWidgetIds(new ComponentName(ctx, ThriveTodayWidget.class)), TODAY);
        update(ctx, m, m.getAppWidgetIds(new ComponentName(ctx, ThriveStepsWidget.class)), STEPS);
        update(ctx, m, m.getAppWidgetIds(new ComponentName(ctx, ThriveVerseWidget.class)), VERSE);
    }

    public static void update(Context ctx, AppWidgetManager m, int[] ids, int kind) {
        if (ids == null || ids.length == 0) return;
        JSONObject d = read(ctx);
        String day = new SimpleDateFormat("yyyy-MM-dd", Locale.US).format(new Date());
        boolean fresh = d != null && day.equals(d.optString("date"));
        for (int id : ids) {
            Bundle opts = m.getAppWidgetOptions(id);
            int minHeight = opts == null ? 0 : opts.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, 0);
            RemoteViews v;
            if (kind == STEPS) v = steps(ctx, d, fresh);
            else if (kind == VERSE) v = verse(ctx, d, day);
            else v = today(ctx, d, fresh, day, minHeight);
            m.updateAppWidget(id, v);
        }
    }

    private static JSONObject read(Context ctx) {
        try {
            String raw = ctx.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString("data", null);
            return raw == null ? null : new JSONObject(raw);
        } catch (Exception e) {
            return null;
        }
    }

    private static PendingIntent open(Context ctx, String page) {
        Intent i = new Intent(Intent.ACTION_VIEW, Uri.parse("thrive://open/" + page));
        i.setClass(ctx, MainActivity.class);
        i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK | Intent.FLAG_ACTIVITY_SINGLE_TOP);
        return PendingIntent.getActivity(ctx, page.hashCode(), i, PendingIntent.FLAG_UPDATE_CURRENT | PendingIntent.FLAG_IMMUTABLE);
    }

    private static String fmt(long n) {
        return NumberFormat.getIntegerInstance().format(n);
    }

    private static int pct(long value, long goal) {
        if (goal <= 0) return 0;
        return (int) Math.max(0, Math.min(100, Math.round(value * 100.0 / goal)));
    }

    private static String dateLabel() {
        return new SimpleDateFormat("EEE d MMM", Locale.getDefault()).format(new Date());
    }

    private static long goal(JSONObject d) {
        return d == null ? 8000 : Math.max(1, d.optLong("stepGoal", 8000));
    }

    /** [reference, text] for the given day, or the app's own fallback verse. */
    private static String[] verseFor(Context ctx, JSONObject d, String day) {
        JSONObject all = d == null ? null : d.optJSONObject("verses");
        JSONArray v = all == null ? null : all.optJSONArray(day);
        if (v != null && v.length() >= 2 && !v.optString(1).isEmpty()) return new String[] { v.optString(0), v.optString(1) };
        return new String[] { ctx.getString(R.string.thrive_widget_fallback_ref), ctx.getString(R.string.thrive_widget_fallback_text) };
    }

    private static RemoteViews today(Context ctx, JSONObject d, boolean fresh, String day, int minHeight) {
        RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.thrive_widget_today);
        v.setTextViewText(R.id.tw_date, dateLabel());
        long goal = goal(d);
        if (fresh) {
            long steps = Math.max(0, d.optLong("steps", 0));
            v.setTextViewText(R.id.tw_steps, fmt(steps));
            v.setTextViewText(R.id.tw_steps_label, ctx.getString(R.string.thrive_widget_steps_of, fmt(goal)));
            v.setProgressBar(R.id.tw_steps_bar, 100, pct(steps, goal), false);
            int total = Math.max(0, d.optInt("tasksTotal", 0));
            int done = Math.max(0, Math.min(total, d.optInt("tasksDone", 0)));
            v.setTextViewText(R.id.tw_tasks, done + "/" + total);
            v.setTextViewText(R.id.tw_tasks_label, ctx.getString(total == 0 ? R.string.thrive_widget_no_tasks : R.string.thrive_widget_tasks_done));
            v.setProgressBar(R.id.tw_tasks_bar, 100, total == 0 ? 0 : pct(done, total), false);
            JSONArray open = d.optJSONArray("tasks");
            int openCount = Math.max(0, d.optInt("openCount", 0));
            String first = open != null && open.length() > 0 ? open.optString(0) : null;
            String second = open != null && open.length() > 1 ? open.optString(1) : null;
            if (first == null) {
                v.setTextViewText(R.id.tw_task1, ctx.getString(total > 0 ? R.string.thrive_widget_all_done : R.string.thrive_widget_nothing));
                v.setViewVisibility(R.id.tw_task2, View.GONE);
            } else {
                v.setTextViewText(R.id.tw_task1, ctx.getString(R.string.thrive_widget_task, first));
                if (second == null) {
                    v.setViewVisibility(R.id.tw_task2, View.GONE);
                } else {
                    int more = openCount - 2;
                    v.setTextViewText(R.id.tw_task2, more > 0
                        ? ctx.getString(R.string.thrive_widget_task_more, second, more)
                        : ctx.getString(R.string.thrive_widget_task, second));
                    v.setViewVisibility(R.id.tw_task2, View.VISIBLE);
                }
            }
        } else {
            v.setTextViewText(R.id.tw_steps, "\u2013");
            v.setTextViewText(R.id.tw_steps_label, ctx.getString(R.string.thrive_widget_steps_of, fmt(goal)));
            v.setProgressBar(R.id.tw_steps_bar, 100, 0, false);
            v.setTextViewText(R.id.tw_tasks, "\u2013");
            v.setTextViewText(R.id.tw_tasks_label, ctx.getString(R.string.thrive_widget_tasks_done));
            v.setProgressBar(R.id.tw_tasks_bar, 100, 0, false);
            v.setTextViewText(R.id.tw_task1, ctx.getString(R.string.thrive_widget_open));
            v.setViewVisibility(R.id.tw_task2, View.GONE);
        }
        String[] verse = verseFor(ctx, d, day);
        v.setTextViewText(R.id.tw_verse, "“" + verse[1] + "”");
        v.setTextViewText(R.id.tw_verse_ref, verse[0]);
        // Smaller sizes drop the verse first, then the task lines.
        v.setViewVisibility(R.id.tw_verse_box, minHeight > 0 && minHeight < 190 ? View.GONE : View.VISIBLE);
        v.setViewVisibility(R.id.tw_task_box, minHeight > 0 && minHeight < 140 ? View.GONE : View.VISIBLE);
        v.setOnClickPendingIntent(R.id.tw_root, open(ctx, "dashboard"));
        v.setOnClickPendingIntent(R.id.tw_steps_box, open(ctx, "health"));
        v.setOnClickPendingIntent(R.id.tw_tasks_box, open(ctx, "dashboard"));
        v.setOnClickPendingIntent(R.id.tw_verse_box, open(ctx, "bible"));
        return v;
    }

    private static RemoteViews steps(Context ctx, JSONObject d, boolean fresh) {
        RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.thrive_widget_steps);
        long goal = goal(d);
        long steps = fresh ? Math.max(0, d.optLong("steps", 0)) : 0;
        v.setTextViewText(R.id.ts_steps, fresh ? fmt(steps) : "\u2013");
        v.setProgressBar(R.id.ts_ring, 100, fresh ? pct(steps, goal) : 0, false);
        v.setTextViewText(R.id.ts_goal, fresh
            ? ctx.getString(R.string.thrive_widget_ring_goal, pct(steps, goal), fmt(goal))
            : ctx.getString(R.string.thrive_widget_open_short));
        v.setOnClickPendingIntent(R.id.ts_root, open(ctx, "health"));
        return v;
    }

    private static RemoteViews verse(Context ctx, JSONObject d, String day) {
        RemoteViews v = new RemoteViews(ctx.getPackageName(), R.layout.thrive_widget_verse);
        String[] verse = verseFor(ctx, d, day);
        v.setTextViewText(R.id.tv_date, dateLabel());
        v.setTextViewText(R.id.tv_text, "“" + verse[1] + "”");
        v.setTextViewText(R.id.tv_ref, verse[0]);
        v.setOnClickPendingIntent(R.id.tv_root, open(ctx, "bible"));
        return v;
    }
}
