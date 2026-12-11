package dev.nedaa.android.widgets.qada

import android.content.Context
import androidx.glance.appwidget.GlanceAppWidget
import dev.nedaa.android.widgets.common.WidgetPlacement
import dev.nedaa.android.widgets.common.WidgetReceiver

/**
 * The Qada widget; its subclass keeps 2.x placements bound.
 */
open class QadaReceiver : WidgetReceiver() {
    override val glanceAppWidget: GlanceAppWidget = QadaWidget()

    override fun onEnabled(context: Context) {
        super.onEnabled(context)
        QadaWorker.scheduleUpdate(context)
    }

    override fun onDisabled(context: Context) {
        super.onDisabled(context)
        // Every Qada receiver shares this chain.
        if (!WidgetPlacement.has(context, WidgetPlacement.Family.QADA)) QadaWorker.cancelUpdates(context)
    }

    override fun redraw(context: Context) = QadaWorker.scheduleUpdate(context)
}
