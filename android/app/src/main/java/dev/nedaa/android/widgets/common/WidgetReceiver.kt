package dev.nedaa.android.widgets.common

import android.appwidget.AppWidgetManager
import android.content.Context
import androidx.glance.appwidget.GlanceAppWidgetReceiver

/** A widget receiver whose update runs its worker, which stamps the redraw. */
abstract class WidgetReceiver : GlanceAppWidgetReceiver() {

    /** Starts this widget's worker now. */
    protected abstract fun redraw(context: Context)

    // The app's refresh broadcast lands here. Glance's own update leaves a
    // running session as it is, so the worker's stamped redraw follows it.
    override fun onUpdate(context: Context, appWidgetManager: AppWidgetManager, appWidgetIds: IntArray) {
        super.onUpdate(context, appWidgetManager, appWidgetIds)
        redraw(context)
    }
}
