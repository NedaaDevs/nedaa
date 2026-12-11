package dev.nedaa.android.widgets.ramadan

import android.content.Context
import android.util.Log
import androidx.glance.GlanceId
import androidx.glance.LocalSize
import androidx.glance.LocalState
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.GlanceAppWidgetReceiver
import androidx.glance.appwidget.SizeMode
import androidx.glance.appwidget.provideContent
import androidx.glance.appwidget.updateAll
import androidx.work.CoroutineWorker
import androidx.work.ExistingWorkPolicy
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import dev.nedaa.android.widgets.common.NedaaWidgetTheme
import dev.nedaa.android.widgets.common.Occasions
import dev.nedaa.android.widgets.common.SkyRedraw
import dev.nedaa.android.widgets.common.WidgetBoundaries
import dev.nedaa.android.widgets.common.WidgetConfig
import dev.nedaa.android.widgets.common.WidgetLanguage
import dev.nedaa.android.widgets.common.WidgetSnapshot
import dev.nedaa.android.widgets.data.PrayerData
import dev.nedaa.android.widgets.data.PrayerDataService
import dev.nedaa.android.widgets.prayer.CountdownSwitch
import dev.nedaa.android.widgets.prayer.WidgetClock
import java.util.concurrent.TimeUnit

/** Suhoor and iftar in Ramadan, and the days until it outside: from 2x1 up to 4x2. */
class SuhoorIftarWidget : GlanceAppWidget() {

    override val sizeMode = SizeMode.Responsive(RamadanLayout.sizes)

    override suspend fun provideGlance(context: Context, id: GlanceId) {
        provideContent {
            // Observe update events so the reads below rerun in a warm session.
            LocalState.current
            val config = WidgetConfig.get(context)
            val local = config.localized(context)
            val data = load(local, config, System.currentTimeMillis())
            val size = LocalSize.current
            WidgetLanguage(config) {
                NedaaWidgetTheme {
                    RamadanWidgetContent(
                        data,
                        RamadanLayout.forSize(size.width.value, size.height.value),
                        config,
                        WidgetClock(local, config),
                    )
                }
            }
        }
    }

    private fun load(context: Context, config: WidgetConfig, now: Long): RamadanWidgetData {
        val window = WidgetSnapshot.load(context)?.ramadan
        val occasions = Occasions.upcoming(context, config, OCCASIONS, now)
        val day = window?.let { RamadanDays.day(it, config.timezone, now) }
        val phase = SkyRedraw.phase(context, now)
        val coming = occasions.firstOrNull { it.id == Occasions.RAMADAN }
        if (day == null) {
            val unknown = window == null && RamadanDays.inRamadan(occasions)
            return RamadanWidgetData(phase, null, 0, null, emptyList(), coming, unknown)
        }
        val service = PrayerDataService(context)
        val today = service.getTodaysPrayerTimes(now)?.prayers.orEmpty()
        val fajr = today.firstOrNull { it.name == PrayerData.FAJR }
        val maghrib = today.firstOrNull { it.name == PrayerData.MAGHRIB }
        val tomorrowFajr = service.getTomorrowsPrayerTimes(now)?.prayers?.firstOrNull { it.name == PrayerData.FAJR }
        val lead = RamadanDays.lead(now, fajr, maghrib, tomorrowFajr, lastDay = day == window.length)
        val rows = if (lead != null && fajr != null && maghrib != null) RamadanDays.rows(now, lead, fajr, maghrib) else emptyList()
        return RamadanWidgetData(
            phase, day, window.length, lead, rows, coming,
            ticking = CountdownSwitch.ENABLED, now = now,
        )
    }

    private companion object {
        // Enough rows to find Ramadan and Eid al-Fitr.
        const val OCCASIONS = 10
    }
}

class SuhoorIftarReceiver : GlanceAppWidgetReceiver() {
    override val glanceAppWidget: GlanceAppWidget = SuhoorIftarWidget()

    override fun onEnabled(context: Context) {
        super.onEnabled(context)
        SuhoorIftarWorker.scheduleUpdate(context, 0)
    }

    override fun onDisabled(context: Context) {
        super.onDisabled(context)
        SuhoorIftarWorker.cancelUpdates(context)
    }
}

/** Redraws the Ramadan widget at each sky change, Fajr and Maghrib among them, and at midnight. */
class SuhoorIftarWorker(
    private val context: Context,
    params: WorkerParameters
) : CoroutineWorker(context, params) {

    companion object {
        private const val TAG = "SuhoorIftarWorker"
        private const val WORK_NAME = "suhoor_iftar_widget_update"

        fun scheduleUpdate(context: Context, delayMillis: Long = 0) {
            val workRequest = OneTimeWorkRequestBuilder<SuhoorIftarWorker>()
                .setInitialDelay(delayMillis, TimeUnit.MILLISECONDS)
                .build()
            WorkManager.getInstance(context)
                .enqueueUniqueWork(WORK_NAME, ExistingWorkPolicy.REPLACE, workRequest)
        }

        fun cancelUpdates(context: Context) {
            WorkManager.getInstance(context).cancelUniqueWork(WORK_NAME)
        }
    }

    override suspend fun doWork(): Result {
        return try {
            val wait = WidgetBoundaries.redrawThenWait(System::currentTimeMillis, { SuhoorIftarWidget().updateAll(context) }) {
                it + SkyRedraw.delay(context, WidgetConfig.get(context), it)
            }
            scheduleUpdate(context, wait)
            Result.success()
        } catch (e: Exception) {
            Log.e(TAG, "Error updating widget", e)
            Result.retry()
        }
    }
}
