package dev.nedaa.android.widgets.common

import android.content.Context
import android.util.Log
import androidx.compose.runtime.Composable
import androidx.datastore.preferences.core.longPreferencesKey
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.GlanceAppWidgetManager
import androidx.glance.appwidget.state.updateAppWidgetState
import androidx.glance.currentState
import kotlinx.coroutines.CancellationException

// A running session recomposes only when its Glance state changes,
// so each redraw writes the instant it draws there first.
object WidgetRedraw {
    internal val DRAWN_AT = longPreferencesKey("drawnAt")
    private const val TAG = "WidgetRedraw"

    suspend fun all(context: Context, widget: GlanceAppWidget, drawnAt: Long) = each(
        GlanceAppWidgetManager(context).getGlanceIds(widget.javaClass),
        stamp = { id -> updateAppWidgetState(context, id) { it[DRAWN_AT] = drawnAt } },
        draw = { id -> widget.update(context, id) },
        failed = { Log.w(TAG, "Widget redraw step failed", it) },
    )

    // A failed stamp still draws, and one widget's failure leaves the others
    // drawn and the caller free to schedule its next redraw.
    internal suspend fun <T> each(
        ids: List<T>,
        stamp: suspend (T) -> Unit,
        draw: suspend (T) -> Unit,
        failed: (Exception) -> Unit,
    ) = ids.forEach { id ->
        guarded(failed) { stamp(id) }
        guarded(failed) { draw(id) }
    }

    private suspend fun guarded(failed: (Exception) -> Unit, step: suspend () -> Unit) {
        try {
            step()
        } catch (e: CancellationException) {
            throw e
        } catch (e: Exception) {
            failed(e)
        }
    }

    /** [stamp] when it is at most [lead] ms ahead of [clock], else [clock]. */
    fun drawnAt(stamp: Long?, clock: Long, lead: Long = 0): Long =
        if (stamp != null && stamp > clock && stamp - clock <= lead) stamp else clock
}

/** The last redraw's instant; reading it recomposes a running session. */
@Composable
fun redrawStamp(): Long? = currentState(WidgetRedraw.DRAWN_AT)
