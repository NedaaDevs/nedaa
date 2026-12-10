package dev.nedaa.android.widgets.athkar

import android.content.Context
import android.util.Log
import androidx.glance.appwidget.updateAll
import androidx.work.CoroutineWorker
import androidx.work.ExistingWorkPolicy
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import dev.nedaa.android.widgets.common.SkyRedraw
import dev.nedaa.android.widgets.common.WidgetConfig
import dev.nedaa.android.widgets.data.PrayerData
import dev.nedaa.android.widgets.data.PrayerDataService
import java.util.concurrent.TimeUnit

/**
 * Repaints the Athkar widgets and re-chains itself to the next boundary.
 */
class AthkarWorker(
    private val context: Context,
    params: WorkerParameters
) : CoroutineWorker(context, params) {

    companion object {
        private const val TAG = "AthkarWorker"
        private const val WORK_NAME = "athkar_widget_update"

        /**
         * One-time update that re-chains to the next boundary. The promoted
         * athkar session flips at Dhuhr and Asr, so those (plus midnight) are
         * the boundaries that must re-render the widget.
         */
        fun scheduleUpdate(context: Context, delayMillis: Long = 0) {
            val workRequest = OneTimeWorkRequestBuilder<AthkarWorker>()
                .setInitialDelay(delayMillis, TimeUnit.MILLISECONDS)
                .build()
            WorkManager.getInstance(context)
                .enqueueUniqueWork(WORK_NAME, ExistingWorkPolicy.REPLACE, workRequest)
        }

        /**
         * Cancel the boundary chain
         */
        fun cancelUpdates(context: Context) {
            WorkManager.getInstance(context).cancelUniqueWork(WORK_NAME)
        }
    }

    override suspend fun doWork(): Result {
        return try {
            Log.d(TAG, "Updating Athkar widgets")
            AthkarWidget().updateAll(context)
            scheduleNextUpdate()
            Result.success()
        } catch (e: Exception) {
            Log.e(TAG, "Error updating widget", e)
            Result.retry()
        }
    }

    // Re-render at Dhuhr, when the promoted session flips, and at each sky
    // change and midnight.
    private fun scheduleNextUpdate() {
        val now = System.currentTimeMillis()
        val dhuhr = PrayerDataService(context).getTodaysPrayerTimes()?.prayers?.firstOrNull {
            it.name == PrayerData.DHUHR || it.name == PrayerData.JUMUAH
        }?.time?.time
        scheduleUpdate(context, SkyRedraw.delay(context, WidgetConfig.get(context), now, listOf(dhuhr)))
    }
}
