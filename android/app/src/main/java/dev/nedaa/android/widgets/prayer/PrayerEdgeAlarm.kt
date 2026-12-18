package dev.nedaa.android.widgets.prayer

import android.app.AlarmManager
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.util.Log
import android.util.SizeF
import dev.nedaa.android.widgets.common.WidgetDiagnosticEvent
import dev.nedaa.android.widgets.common.WidgetDiagnosticLog
import dev.nedaa.android.widgets.common.WidgetPlacement
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch

// One exact alarm at the next count edge; the worker's chain is the fallback.
// Early end edges wake the phone, in Doze too; others wait until it wakes.
object PrayerEdgeAlarm {
    private const val TAG = "PrayerEdgeAlarm"

    /**
     * Fixed, so each arming replaces the last. A PendingIntent is matched on its intent as well,
     * and this intent names [PrayerEdgeReceiver], which no app alarm targets.
     */
    internal const val REQUEST_CODE = 0x45_44_47_45

    /**
     * The edge to arm: the first of [ticks] still ahead, or null to have none. [ticks] is empty
     * when the count is off (Show Timer, or the language rule), so that cancels it too.
     * [armed] says whether the placed widgets arm edges at all.
     */
    internal fun edge(now: Long, ticks: List<Long>, armed: Boolean): Long? =
        if (!armed) null else ticks.filter { it > now }.minOrNull()

    /**
     * Whether edges are armed: one of the placed widgets [ids], at the sizes [sizesOf] gives,
     * shows the count, and exact alarms are allowed. [sync] and [armsEdges] both decide by this.
     */
    internal fun armed(ids: List<Int>, sizesOf: (Int) -> List<Pair<Float, Float>>, exactAllowed: Boolean): Boolean =
        exactAllowed && countingPlaced(ids, sizesOf)

    /** Whether the edges are armed now; the shade counts only while they are. */
    fun armsEdges(context: Context): Boolean {
        val manager = context.getSystemService(AlarmManager::class.java) ?: return false
        return armedNow(context, manager)
    }

    /** Whether [at] is one of [wakeAt], the early redraws before each end. */
    internal fun wakes(at: Long, wakeAt: List<Long>): Boolean = at in wakeAt

    // Arms the next edge after [now], waking for one in [wakeAt], or cancels.
    // It never throws, so the worker's chain is always scheduled after it.
    fun sync(context: Context, now: Long, ticks: List<Long>, wakeAt: List<Long>) = guarded({ _, error ->
        WidgetDiagnosticLog.record(context, WidgetDiagnosticEvent.EDGE_UPDATE_FAILED, error = error)
    }) {
        val manager = context.getSystemService(AlarmManager::class.java)
        if (manager == null) {
            WidgetDiagnosticLog.record(context, WidgetDiagnosticEvent.EDGE_NO_MANAGER)
            return@guarded
        }
        val at = edge(now, ticks, armedNow(context, manager))
        if (at == null) {
            cancel(context)
            WidgetDiagnosticLog.record(context, WidgetDiagnosticEvent.EDGE_NO_EDGE)
        } else {
            val pending = pending(context, PendingIntent.FLAG_UPDATE_CURRENT)!!
            // Same PendingIntent either way, so either call replaces the armed edge.
            val wake = wakes(at, wakeAt)
            val set: (Long) -> Unit = if (wake) {
                { manager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, it, pending) }
            } else {
                { manager.setExact(AlarmManager.RTC, it, pending) }
            }
            val scheduled = arm(at, set, { _, error ->
                WidgetDiagnosticLog.record(context, WidgetDiagnosticEvent.EDGE_REFUSED, error = error)
            }) { cancel(context) }
            if (scheduled) {
                WidgetDiagnosticLog.record(context, WidgetDiagnosticEvent.EDGE_SCHEDULED, durationMs = at - now, wake = wake)
            }
        }
    }

    fun cancel(context: Context) = guarded({ _, error ->
        WidgetDiagnosticLog.record(context, WidgetDiagnosticEvent.EDGE_UPDATE_FAILED, error = error)
    }) {
        val pending = pending(context, PendingIntent.FLAG_NO_CREATE) ?: return@guarded
        context.getSystemService(AlarmManager::class.java)?.cancel(pending)
        pending.cancel()
        WidgetDiagnosticLog.record(context, WidgetDiagnosticEvent.EDGE_CANCELLED)
    }

    /**
     * Sets the alarm through [set]. A refusal, exact alarms withdrawn (SecurityException) or the
     * app at the system's 500-alarm limit (IllegalStateException), leaves no alarm: the worker's
     * chain turns the figure instead.
     */
    internal fun arm(at: Long, set: (Long) -> Unit, log: (String, Throwable) -> Unit = ::warn, cancel: () -> Unit): Boolean =
        try {
            set(at)
            true
        } catch (e: SecurityException) {
            runCatching { log("Exact alarm refused", e) }
            cancel()
            false
        } catch (e: IllegalStateException) {
            runCatching { log("Alarm limit reached", e) }
            cancel()
            false
        }

    /** Runs [block], logging anything it throws instead of passing it on. */
    internal fun guarded(log: (String, Throwable) -> Unit = ::warn, block: () -> Unit) {
        try {
            block()
        } catch (e: RuntimeException) {
            runCatching { log("Edge alarm not updated", e) }
        }
    }

    private fun warn(message: String, e: Throwable) {
        Log.w(TAG, message + ": " + WidgetDiagnosticLog.cleanMessage(e.message.orEmpty()))
    }

    /**
     * Whether a widget at one of [sizes] (dp, the sizes the launcher may show it at) shows the
     * count. No sizes known counts as yes, so a widget is never left without its alarm.
     */
    internal fun counts(sizes: List<Pair<Float, Float>>): Boolean =
        sizes.isEmpty() || sizes.any { (width, height) -> PrayerLayout.forSize(width, height).holdsCountdown }

    /** [armed] for the prayer widgets placed now. */
    private fun armedNow(context: Context, alarms: AlarmManager): Boolean {
        val widgets = AppWidgetManager.getInstance(context)
        val ids = WidgetPlacement.Family.PRAYER.receivers
            .flatMap { widgets.getAppWidgetIds(ComponentName(context.packageName, it)).toList() }
        return armed(ids, { sizesOf(widgets.getAppWidgetOptions(it)) }, exactAllowed(alarms))
    }

    /** Whether any of the placed widgets [ids], at the sizes [sizesOf] gives, shows the count. */
    internal fun countingPlaced(ids: List<Int>, sizesOf: (Int) -> List<Pair<Float, Float>>): Boolean =
        ids.any { counts(sizesOf(it)) }

    private fun sizesOf(options: Bundle): List<Pair<Float, Float>> {
        val listed = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            @Suppress("DEPRECATION")
            options.getParcelableArrayList<SizeF>(AppWidgetManager.OPTION_APPWIDGET_SIZES)
                ?.map { it.width to it.height }
        } else {
            null
        }
        return sizesOf(
            listed,
            minWidth = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH),
            maxWidth = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH),
            minHeight = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT),
            maxHeight = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT),
        )
    }

    /**
     * The launcher's sizes for a widget: its [listed] sizes (API 31+) when it gives any, else
     * portrait (min width, max height) and landscape (max width, min height). Empty when the
     * launcher has not reported a size yet.
     */
    internal fun sizesOf(
        listed: List<Pair<Float, Float>>?,
        minWidth: Int,
        maxWidth: Int,
        minHeight: Int,
        maxHeight: Int,
    ): List<Pair<Float, Float>> {
        if (!listed.isNullOrEmpty()) return listed
        if (maxWidth == 0 || maxHeight == 0) return emptyList()
        return listOf(
            minWidth.toFloat() to maxHeight.toFloat(),
            maxWidth.toFloat() to minHeight.toFloat(),
        )
    }

    // Without exact alarms the worker's chain alone turns the figure.
    private fun exactAllowed(manager: AlarmManager): Boolean =
        Build.VERSION.SDK_INT < Build.VERSION_CODES.S || manager.canScheduleExactAlarms()

    private fun pending(context: Context, flag: Int): PendingIntent? = PendingIntent.getBroadcast(
        context,
        REQUEST_CODE,
        Intent(context, PrayerEdgeReceiver::class.java),
        flag or PendingIntent.FLAG_IMMUTABLE,
    )
}

/**
 * Asks for the prayer widgets' redraw at an edge, without waiting for the worker's chain. Glance
 * draws a widget in its own session work, which it enqueues here. The run then arms the next edge
 * and chains the worker; if it fails, the worker runs at once instead.
 */
class PrayerEdgeReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        val result = goAsync()
        val app = context.applicationContext
        CoroutineScope(Dispatchers.IO).launch {
            redraw(
                refresh = { PrayerTimesWorker.refresh(app) },
                fallback = { PrayerTimesWorker.scheduleUpdate(app, 0) },
                failed = { message, e ->
                    val event = if (message == REDRAW_FAILED) WidgetDiagnosticEvent.EDGE_REDRAW_FAILED
                        else WidgetDiagnosticEvent.EDGE_FALLBACK_FAILED
                    WidgetDiagnosticLog.record(app, event, error = e)
                },
                finish = result::finish,
            )
        }
    }

    internal companion object {
        private const val REDRAW_FAILED = "Edge redraw failed"
        private const val FALLBACK_FAILED = "Edge fallback failed"

        // No step may throw out of the receiver's root scope: that would end the
        // process, and this one-shot alarm would leave nothing to re-arm the chain.
        suspend fun redraw(
            refresh: suspend () -> Unit,
            fallback: () -> Unit,
            failed: (String, Exception) -> Unit,
            finish: () -> Unit,
        ) {
            try {
                refresh()
            } catch (e: Exception) {
                runCatching { failed(REDRAW_FAILED, e) }
                try {
                    fallback()
                } catch (f: Exception) {
                    runCatching { failed(FALLBACK_FAILED, f) }
                }
            } finally {
                finish()
            }
        }
    }
}
