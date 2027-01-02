package dev.nedaa.android.widgets.places

import android.content.Context
import android.util.Log
import androidx.glance.GlanceId
import androidx.glance.LocalSize
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.SizeMode
import androidx.glance.appwidget.provideContent
import androidx.work.CoroutineWorker
import androidx.work.ExistingWorkPolicy
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import dev.nedaa.android.widgets.common.NedaaWidgetTheme
import dev.nedaa.android.widgets.common.WidgetBoundaries
import dev.nedaa.android.widgets.common.WidgetConfig
import dev.nedaa.android.widgets.common.WidgetLanguage
import dev.nedaa.android.widgets.common.WidgetReceiver
import dev.nedaa.android.widgets.common.WidgetRedraw
import dev.nedaa.android.widgets.common.redrawStamp
import dev.nedaa.android.widgets.data.PrayerDataService
import dev.nedaa.android.widgets.prayer.CountdownSwitch
import dev.nedaa.android.widgets.prayer.SkyPhase
import dev.nedaa.android.widgets.prayer.WidgetClock
import dev.nedaa.android.widgets.prayer.YourClock
import java.util.concurrent.TimeUnit

/** Every place at once: each under its own sky, with its next prayer. */
class PlacesWidget : GlanceAppWidget() {

    override val sizeMode = SizeMode.Exact

    override suspend fun provideGlance(context: Context, id: GlanceId) {
        provideContent {
            val now = WidgetRedraw.drawnAt(redrawStamp(), System.currentTimeMillis())
            val config = WidgetConfig.get(context)
            val local = config.localized(context)
            val own = PrayerDataService(context)
            val clocks = CountdownSwitch.launcherWrites(context, config)
            val bands = (listOf(null) + own.places).take(PlacesLayout.bands(LocalSize.current.height.value)).map { place ->
                val prayers = place?.let(own::at) ?: own
                val there = config.copy(timezone = prayers.zone)
                val next = prayers.getNextPrayer(now, showSunrise = false)
                PlaceBand(
                    name = if (place == null) config.snapshotText(own.city) else place.name,
                    own = place == null,
                    phase = SkyPhase.at(now, prayers.getTodaysPrayerTimes(now)?.prayers.orEmpty()),
                    next = next,
                    yours = if (place == null) null else next?.let(YourClock(local, there)::line),
                    clock = WidgetClock(local, there),
                    zone = prayers.zone.id.takeIf { clocks && place != null },
                )
            }
            WidgetLanguage(config) {
                NedaaWidgetTheme {
                    PlacesWidgetContent(bands)
                }
            }
        }
    }
}

/** How many places fit: each needs a name and a line under it. */
internal object PlacesLayout {
    const val BAND_DP = 52f

    /** Glance draws at most 10 children in a Column. */
    const val MOST = 10

    fun bands(heightDp: Float): Int = (heightDp / BAND_DP).toInt().coerceIn(2, MOST)
}

/** The picker's widget of every place. */
class PlacesReceiver : WidgetReceiver() {

    override val glanceAppWidget: GlanceAppWidget = PlacesWidget()

    override fun onEnabled(context: Context) {
        super.onEnabled(context)
        PlacesWorker.scheduleUpdate(context)
    }

    override fun onDisabled(context: Context) {
        super.onDisabled(context)
        PlacesWorker.cancelUpdates(context)
    }

    override fun redraw(context: Context) = PlacesWorker.scheduleUpdate(context)
}

/** Redraws the widget at each prayer, sunrise and midnight of any place. */
class PlacesWorker(
    private val context: Context,
    params: WorkerParameters,
) : CoroutineWorker(context, params) {

    companion object {
        private const val TAG = "PlacesWorker"
        private const val WORK_NAME = "places_widget_update"

        fun scheduleUpdate(context: Context, delayMillis: Long = 0) {
            val workRequest = OneTimeWorkRequestBuilder<PlacesWorker>()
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
            val wait = WidgetBoundaries.redrawThenWait(System::currentTimeMillis, { WidgetRedraw.all(context, PlacesWidget(), it) }) {
                nextUpdate(it)
            }
            scheduleUpdate(context, wait)
            Result.success()
        } catch (e: Exception) {
            Log.e(TAG, "Error updating widget", e)
            Result.retry()
        }
    }

    private fun nextUpdate(now: Long): Long {
        val own = PrayerDataService(context)
        val times = (listOf(own) + own.places.map(own::at))
            .flatMap { listOfNotNull(it.getTodaysPrayerTimes(now), it.getTomorrowsPrayerTimes(now)) }
            .flatMap { day -> day.prayers.map { it.time.time } }
        // Another place's midnight falls in its night and changes nothing it draws.
        return WidgetBoundaries.nextSkyRedraw(now, times, emptyList(), own.zone)
    }
}
