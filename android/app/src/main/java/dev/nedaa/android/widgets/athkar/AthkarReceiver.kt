package dev.nedaa.android.widgets.athkar

import android.content.Context
import androidx.glance.appwidget.GlanceAppWidget
import dev.nedaa.android.widgets.common.WidgetPlacement
import dev.nedaa.android.widgets.common.WidgetReceiver

/**
 * The Athkar widget; its subclasses keep 2.x placements bound.
 */
open class AthkarReceiver : WidgetReceiver() {
    override val glanceAppWidget: GlanceAppWidget = AthkarWidget()

    override fun onEnabled(context: Context) {
        super.onEnabled(context)
        AthkarWorker.scheduleUpdate(context, 0)
    }

    override fun onDisabled(context: Context) {
        super.onDisabled(context)
        // Every Athkar receiver shares this chain.
        if (!WidgetPlacement.has(context, WidgetPlacement.Family.ATHKAR)) AthkarWorker.cancelUpdates(context)
    }

    override fun redraw(context: Context) = AthkarWorker.scheduleUpdate(context)
}
