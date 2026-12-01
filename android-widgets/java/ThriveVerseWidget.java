package __PACKAGE__;

import android.appwidget.AppWidgetManager;
import android.appwidget.AppWidgetProvider;
import android.content.Context;
import android.os.Bundle;

public class ThriveVerseWidget extends AppWidgetProvider {
    @Override
    public void onUpdate(Context context, AppWidgetManager manager, int[] ids) {
        ThriveWidgets.update(context, manager, ids, ThriveWidgets.VERSE);
    }

    @Override
    public void onAppWidgetOptionsChanged(Context context, AppWidgetManager manager, int id, Bundle options) {
        ThriveWidgets.update(context, manager, new int[] { id }, ThriveWidgets.VERSE);
    }
}
