package dev.nedaa.android.widgets.prayer

import android.content.Context
import android.util.Log
import androidx.work.CoroutineWorker
import androidx.work.ExistingWorkPolicy
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import dev.nedaa.android.widgets.common.WidgetBoundaries
import dev.nedaa.android.widgets.common.WidgetConfig
import dev.nedaa.android.widgets.common.WidgetRedraw
import dev.nedaa.android.widgets.data.PrayerDataService
import dev.nedaa.android.widgets.notification.PrayerNotificationPublisher
import java.util.concurrent.TimeUnit

/**
 * Redraws the prayer widgets, then chains the next run at the next prayer or
 * sunrise, midnight, or hero tick; see [WidgetBoundaries.nextPrayerRedraw].
 */
class PrayerTimesWorker(
    private val context: Context,
    params: WorkerParameters
) : CoroutineWorker(context, params) {

    companion object {
        private const val TAG = "PrayerTimesWorker"
        private const val WORK_NAME = "prayer_times_widget_update"

        // Chains of the widgets merged into this one; a 2.x install may still hold them.
        private val LEGACY_WORK_NAMES = listOf("prayer_athkar_widget_update", "all_prayers_widget_update")

        /**
         * Schedule widget update with optional delay
         */
        fun scheduleUpdate(context: Context, delayMillis: Long = 0) {
            val workRequest = OneTimeWorkRequestBuilder<PrayerTimesWorker>()
                .setInitialDelay(delayMillis, TimeUnit.MILLISECONDS)
                .build()

            WorkManager.getInstance(context)
                .enqueueUniqueWork(
                    WORK_NAME,
                    ExistingWorkPolicy.REPLACE,
                    workRequest
                )

            Log.d(TAG, "Scheduled widget update in ${delayMillis / 1000}s (${delayMillis / 60000}min)")
        }

        /**
         * Redraws the prayer widgets and the shade card, arms the next edge alarm, and chains the
         * next run. The worker runs it, and so does [PrayerEdgeReceiver] at an edge.
         */
        suspend fun refresh(context: Context) {
            // One read of the times serves the stamp and the edges it arms.
            val prayers = PrayerDataService(context)
            val wait = WidgetBoundaries.redrawThenWait(System::currentTimeMillis, { now ->
                // Repaints every receiver class, old ones included.
                WidgetRedraw.all(context, PrayerTimesWidget(), drawnAt(context, prayers, now))
                // A notification failure must not prevent the widget refresh or its next boundary.
                try {
                    PrayerNotificationPublisher.publish(context, now)
                } catch (e: Exception) {
                    Log.e(TAG, "Error updating prayer notification", e)
                }
            }, { nextUpdate(context, prayers, it) })
            scheduleUpdate(context, wait)
        }

        private fun drawnAt(context: Context, prayers: PrayerDataService, now: Long): Long {
            val ticking = CountdownSwitch.on(context, WidgetConfig.get(context))
            val shown = listOfNotNull(prayers, PlaceTurn.current(context, prayers.places, now)?.place?.let(prayers::at))
            return PrayerHero.drawnAt(now, shown.flatMap { PrayerHero.ends(it.rows(now), it.getRamadanImsak(now), ticking) })
        }

        private fun nextUpdate(context: Context, prayers: PrayerDataService, now: Long): Long {
            val ticking = CountdownSwitch.on(context, WidgetConfig.get(context))
            // The small sizes and the shade stay on the user's own place while the arrows
            // hold another, so both have their say.
            val turn = PlaceTurn.current(context, prayers.places, now)
            val shown = listOfNotNull(prayers, turn?.place?.let(prayers::at))
            // The same rows the widget draws from, so each tick is a change of its figure.
            val ticks = shown.flatMap { PrayerHero.ticks(it.rows(now), it.getRamadanImsak(now), ticking) } +
                listOfNotNull(turn?.until)
            // Never throws, so the chain below is always scheduled.
            PrayerEdgeAlarm.sync(
                context, now, ticks,
                wakeAt = shown.flatMap { PrayerHero.earlyEnds(it.rows(now), it.getRamadanImsak(now), ticking) },
            )
            return shown.minOf {
                WidgetBoundaries.nextPrayerRedraw(
                    now,
                    it.getNextPrayer(now, showSunrise = true)?.time?.time,
                    ticks,
                    it.zone,
                )
            }
        }

        /**
         * Cancel widget updates
         */
        fun cancelUpdates(context: Context) {
            WorkManager.getInstance(context).cancelUniqueWork(WORK_NAME)
            Log.d(TAG, "Canceled widget updates")
        }
    }

    override suspend fun doWork(): Result {
        return try {
            Log.d(TAG, "Updating Prayer Times widgets")
            val workManager = WorkManager.getInstance(context)
            LEGACY_WORK_NAMES.forEach { workManager.cancelUniqueWork(it) }
            refresh(context)
            Result.success()
        } catch (e: Exception) {
            Log.e(TAG, "Error updating widget", e)
            Result.retry()
        }
    }
}
