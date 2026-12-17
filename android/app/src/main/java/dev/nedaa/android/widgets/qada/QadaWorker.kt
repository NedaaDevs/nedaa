package dev.nedaa.android.widgets.qada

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
import java.util.concurrent.TimeUnit

/** Redraws the Qada widget at each sky change, at midnight and when Undo ends. */
class QadaWorker(
    private val context: Context,
    params: WorkerParameters
) : CoroutineWorker(context, params) {

    companion object {
        private const val TAG = "QadaWorker"
        private const val WORK_NAME = "qada_widget_redraw"

        // The hourly periodic job this chain replaces.
        private const val LEGACY_WORK_NAME = "qada_widget_update"

        fun scheduleUpdate(context: Context, delayMillis: Long = 0) {
            val workRequest = OneTimeWorkRequestBuilder<QadaWorker>()
                .setInitialDelay(delayMillis, TimeUnit.MILLISECONDS)
                .build()
            WorkManager.getInstance(context)
                .enqueueUniqueWork(WORK_NAME, ExistingWorkPolicy.REPLACE, workRequest)
        }

        /** To the next sky change, midnight, or the end of the Undo offer. */
        fun waitAfter(context: Context, now: Long): Long =
            SkyRedraw.delay(context, WidgetConfig.get(context), now, listOf(QadaTaps.offerEnd(context, now)))

        fun cancelUpdates(context: Context) {
            WorkManager.getInstance(context).cancelUniqueWork(WORK_NAME)
            WorkManager.getInstance(context).cancelUniqueWork(LEGACY_WORK_NAME)
        }
    }

    override suspend fun doWork(): Result {
        return try {
            WorkManager.getInstance(context).cancelUniqueWork(LEGACY_WORK_NAME)
            QadaTaps.prune(context)
            val wait = WidgetBoundaries.redrawThenWait(System::currentTimeMillis, { WidgetRedraw.all(context, QadaWidget(), it) }) {
                it + waitAfter(context, it)
            }
            scheduleUpdate(context, wait)
            Result.success()
        } catch (e: Exception) {
            Log.e(TAG, "Error updating widget", e)
            Result.retry()
        }
    }
}
