package dev.nedaa.android.widgets.common

import android.content.Context
import androidx.compose.runtime.Composable
import androidx.datastore.preferences.core.longPreferencesKey
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.GlanceAppWidgetManager
import androidx.glance.appwidget.state.updateAppWidgetState
import androidx.glance.currentState

// A running session recomposes only when its Glance state changes,
// so each redraw writes the instant it draws there first.
object WidgetRedraw {
    internal val DRAWN_AT = longPreferencesKey("drawnAt")

    suspend fun all(context: Context, widget: GlanceAppWidget, drawnAt: Long) {
        GlanceAppWidgetManager(context).getGlanceIds(widget.javaClass).forEach { id ->
            updateAppWidgetState(context, id) { it[DRAWN_AT] = drawnAt }
            widget.update(context, id)
        }
    }

    /** [stamp] when it is at most [lead] ms ahead of [clock], else [clock]. */
    fun drawnAt(stamp: Long?, clock: Long, lead: Long = 0): Long =
        if (stamp != null && stamp > clock && stamp - clock <= lead) stamp else clock
}

/** The last redraw's instant; reading it recomposes a running session. */
@Composable
fun redrawStamp(): Long? = currentState(WidgetRedraw.DRAWN_AT)
