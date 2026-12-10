package dev.nedaa.android.widgets.hijri

import android.content.Context
import android.icu.text.DateFormat
import android.icu.util.IslamicCalendar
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
import dev.nedaa.android.widgets.common.WidgetConfig
import dev.nedaa.android.widgets.common.WidgetPlacement
import dev.nedaa.android.widgets.common.WidgetSnapshot
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import java.util.concurrent.TimeUnit

/** The Hijri label JS computed for today, from the widget snapshot. */
class HijriTodayService(private val context: Context) {

    /**
     * The stored label, or null when it was computed for a different day.
     *
     * JS writes the snapshot only when the app runs. A widget waking after midnight would
     * otherwise show yesterday's Hijri date beside today's Gregorian one, so a stale entry
     * falls through to the on-device computation.
     */
    fun get(todayDateInt: Int): String? =
        WidgetSnapshot.load(context)?.hijriToday?.takeIf { it.date == todayDateInt }?.hijriLabel
}

/**
 * Umm al-Qura Hijri date, computed on-device.
 *
 * This is the ONE sanctioned Kotlin Hijri computation in the widget code — only used
 * when the app hasn't written `widget_hijri_today` yet, or when what it wrote is for a
 * previous day. Must stay Umm al-Qura to match the app's hijri-native source, and applies
 * the user's day offset the way that source does.
 */
private fun computeHijriLabelFallback(locale: Locale, zone: TimeZone, daysOffset: Int): String {
    // ICU keeps its own TimeZone type, so the java.util zone is converted by id.
    val calendar = IslamicCalendar(android.icu.util.TimeZone.getTimeZone(zone.id)).apply {
        calculationType = IslamicCalendar.CalculationType.ISLAMIC_UMALQURA
        if (daysOffset != 0) add(IslamicCalendar.DAY_OF_MONTH, daysOffset)
    }
    val day = calendar.get(IslamicCalendar.DAY_OF_MONTH)
    val year = calendar.get(IslamicCalendar.YEAR)
    val monthName = DateFormat.getPatternInstance(calendar, "MMMM", locale)
        .format(calendar.time)
    return "$day $monthName $year"
}

/** Today's Hijri date in the configured zone, from the snapshot or computed. */
internal fun hijriTodayLabel(context: Context, config: WidgetConfig): String {
    val today = Calendar.getInstance(config.timezone).let {
        it.get(Calendar.YEAR) * 10000 + (it.get(Calendar.MONTH) + 1) * 100 + it.get(Calendar.DAY_OF_MONTH)
    }
    return HijriTodayService(context).get(today)
        ?: config.localizeNumber(computeHijriLabelFallback(config.locale, config.timezone, config.hijriDaysOffset))
}

/** Today's Hijri date and the coming occasions: from 2x1 up to 4x2. */
class HijriDateWidget : GlanceAppWidget() {

    override val sizeMode = SizeMode.Responsive(HijriLayout.sizes)

    override suspend fun provideGlance(context: Context, id: GlanceId) {
        provideContent {
            // Observe update events so the reads below rerun in a warm session.
            LocalState.current
            val config = WidgetConfig.get(context)
            val now = System.currentTimeMillis()
            val data = HijriWidgetData(
                label = hijriTodayLabel(context, config),
                weekday = format(config, "EEEE", now),
                gregorian = config.localizeNumber(format(config, "d MMMM yyyy", now)),
                occasions = Occasions.upcoming(context, config, OCCASIONS, now),
                phase = SkyRedraw.phase(context, now),
            )
            val size = LocalSize.current
            NedaaWidgetTheme {
                HijriWidgetContent(data, HijriLayout.forSize(size.width.value, size.height.value), config)
            }
        }
    }

    private fun format(config: WidgetConfig, pattern: String, now: Long): String =
        SimpleDateFormat(pattern, config.locale).apply { timeZone = config.timezone }.format(Date(now))

    private companion object {
        // Enough rows to find Ramadan.
        const val OCCASIONS = 10
    }
}

/** The Hijri widget; its subclass keeps Islamic Occasions widgets from 2.x bound. */
open class HijriDateReceiver : GlanceAppWidgetReceiver() {
    override val glanceAppWidget: GlanceAppWidget = HijriDateWidget()

    override fun onEnabled(context: Context) {
        super.onEnabled(context)
        HijriDateWorker.scheduleUpdate(context, 0)
    }

    override fun onDisabled(context: Context) {
        super.onDisabled(context)
        // Every Hijri receiver shares this chain.
        if (!WidgetPlacement.has(context, WidgetPlacement.Family.HIJRI_DATE)) HijriDateWorker.cancelUpdates(context)
    }
}

/** Redraws the Hijri widget at each sky change and at midnight. */
class HijriDateWorker(
    private val context: Context,
    params: WorkerParameters
) : CoroutineWorker(context, params) {

    companion object {
        private const val TAG = "HijriDateWorker"
        private const val WORK_NAME = "hijri_date_widget_update"

        // The Islamic Occasions chain this one replaces.
        private const val LEGACY_WORK_NAME = "important_days_widget_update"

        fun scheduleUpdate(context: Context, delayMillis: Long = 0) {
            val workRequest = OneTimeWorkRequestBuilder<HijriDateWorker>()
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
            WorkManager.getInstance(context).cancelUniqueWork(LEGACY_WORK_NAME)
            HijriDateWidget().updateAll(context)
            val now = System.currentTimeMillis()
            scheduleUpdate(context, SkyRedraw.delay(context, WidgetConfig.get(context), now))
            Result.success()
        } catch (e: Exception) {
            Log.e(TAG, "Error updating widget", e)
            Result.retry()
        }
    }
}
