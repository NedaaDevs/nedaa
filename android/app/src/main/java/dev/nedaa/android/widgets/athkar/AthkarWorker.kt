package dev.nedaa.android.widgets.athkar

import android.content.Context
import android.util.Log
import androidx.work.CoroutineWorker
import androidx.work.ExistingWorkPolicy
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import dev.nedaa.android.widgets.common.SkyRedraw
import dev.nedaa.android.widgets.common.WidgetBoundaries
import dev.nedaa.android.widgets.common.WidgetConfig
import dev.nedaa.android.widgets.common.WidgetRedraw
import dev.nedaa.android.widgets.data.AthkarDataService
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
         * One-time update that re-chains to the next boundary: the period's turn at
         * Fajr or Asr, a sky change, or midnight.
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
            val wait = WidgetBoundaries.redrawThenWait(System::currentTimeMillis, { WidgetRedraw.all(context, AthkarWidget(), it) }, ::nextUpdate)
            scheduleUpdate(context, wait)
            Result.success()
        } catch (e: Exception) {
            Log.e(TAG, "Error updating widget", e)
            Result.retry()
        }
    }

    // Re-render when the athkar period turns (Fajr, Asr, or the clock's noon split
    // without stored times), and at each sky change and midnight.
    private fun nextUpdate(now: Long): Long {
        // A turn inside the minimum lead redraws just after it, not at the next sky change.
        val turn = WidgetBoundaries.soon(now, AthkarDataService(context).periodNow(now).until)
        return now + SkyRedraw.delay(context, WidgetConfig.get(context), now, listOf(turn))
    }
}
