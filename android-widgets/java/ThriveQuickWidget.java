package __PACKAGE__;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.os.Bundle;

/** v21: two-tap quick add for water, a task or an expense. */
public class ThriveQuickWidget extends AppWidgetProvider {
    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        ThriveWidgets.update(context, manager, ids, ThriveWidgets.QUICK);
    }

    @Override
    public void onAppWidgetOptionsChanged(Context context, AppWidgetManager manager, int id, Bundle options) {
        ThriveWidgets.update(context, manager, new int[] { id }, ThriveWidgets.QUICK);
    }
}
