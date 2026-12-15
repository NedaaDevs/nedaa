package dev.nedaa.android.widgets.prayer

import android.appwidget.AppWidgetManager
import android.content.Context
import android.os.Bundle
import androidx.glance.appwidget.GlanceAppWidget
import dev.nedaa.android.widgets.common.WidgetPlacement
import dev.nedaa.android.widgets.common.WidgetReceiver
import dev.nedaa.android.widgets.notification.PrayerNotificationPublisher

/** Every prayer receiver draws the one responsive widget and shares its worker. */
abstract class PrayerWidgetReceiver : WidgetReceiver() {

    override val glanceAppWidget: GlanceAppWidget = PrayerTimesWidget()

    override fun onEnabled(context: Context) {
        super.onEnabled(context)
        PrayerTimesWorker.scheduleUpdate(context)
    }

    override fun onDisabled(context: Context) {
        super.onDisabled(context)
        // Another receiver may still be placed, and the shade card rides this chain.
        val placed = WidgetPlacement.has(context, WidgetPlacement.Family.PRAYER)
        if (!placed && !PrayerNotificationPublisher.isEnabled(context)) {
            PrayerEdgeAlarm.cancel(context)
            PrayerTimesWorker.cancelUpdates(context)
        }
    }

    // A resize can change whether the widget shows a count, so the edge alarm is decided again.
    override fun onAppWidgetOptionsChanged(
        context: Context,
        appWidgetManager: AppWidgetManager,
        appWidgetId: Int,
        newOptions: Bundle,
    ) {
        super.onAppWidgetOptionsChanged(context, appWidgetManager, appWidgetId, newOptions)
        PrayerTimesWorker.scheduleUpdate(context)
    }

    override fun redraw(context: Context) = PrayerTimesWorker.scheduleUpdate(context)
}

/** The picker's prayer widget. */
class PrayerTimesReceiver : PrayerWidgetReceiver()
