package dev.nedaa.android.widgets.hijri

import android.content.Context
import android.icu.text.DateFormatSymbols
import android.icu.util.IslamicCalendar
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
import dev.nedaa.android.widgets.common.Occasions
import dev.nedaa.android.widgets.common.SkyRedraw
import dev.nedaa.android.widgets.common.SnapshotHijriToday
import dev.nedaa.android.widgets.common.WidgetBoundaries
import dev.nedaa.android.widgets.common.WidgetConfig
import dev.nedaa.android.widgets.common.WidgetLanguage
import dev.nedaa.android.widgets.common.WidgetPlacement
import dev.nedaa.android.widgets.common.WidgetReceiver
import dev.nedaa.android.widgets.common.WidgetRedraw
import dev.nedaa.android.widgets.common.WidgetSnapshot
import dev.nedaa.android.widgets.common.redrawStamp
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.GregorianCalendar
import java.util.Locale
import java.util.TimeZone
import java.util.concurrent.TimeUnit

/** The Hijri date JS computed for today, from the widget snapshot. */
class HijriTodayService(private val context: Context) {

    /**
     * The stored date, or null when it was computed for a different day.
     *
     * JS writes the snapshot only when the app runs. A widget waking after midnight would
     * otherwise show yesterday's Hijri date beside today's Gregorian one, so a stale entry
     * falls through to the on-device computation.
     */
    fun get(todayDateInt: Int): SnapshotHijriToday? =
        WidgetSnapshot.load(context)?.hijriToday?.takeIf { it.date == todayDateInt }
}

/** The app's Hijri date: its label, else its parts [named], else [onDevice]. */
// The device's Hijri table can be a day off the app's, so it comes last.
internal fun pickHijriLabel(
    today: SnapshotHijriToday?,
    sameLanguage: (String) -> String?,
    named: (day: Int, month: Int, year: Int) -> String,
    onDevice: () -> String,
): String {
    today?.let { sameLanguage(it.hijriLabel) }?.let { return it }
    today?.takeIf { it.day in 1..30 && it.month in 1..12 && it.year > 0 }
        ?.let { return named(it.day, it.month, it.year) }
    return onDevice()
}

/** The Islamic name of [calendar]'s month in [locale]. */
// Load symbols by calendar: on ICU 63 and older a "MMMM" pattern instance takes
// them from the locale's default calendar, which gives Gregorian names.
private fun hijriMonthName(calendar: IslamicCalendar, locale: Locale): String =
    DateFormatSymbols(calendar, locale)
        .getMonths(DateFormatSymbols.FORMAT, DateFormatSymbols.WIDE)[calendar.get(IslamicCalendar.MONTH)]

/** "14 Rabi I 1448" with ICU's month name in [locale]. */
private fun hijriLabelFromParts(day: Int, month: Int, year: Int, locale: Locale): String {
    val calendar = IslamicCalendar().apply {
        calculationType = IslamicCalendar.CalculationType.ISLAMIC_UMALQURA
        set(year, month - 1, 1)
    }
    return "$day ${hijriMonthName(calendar, locale)} $year"
}

/**
 * Umm al-Qura Hijri date, computed on-device.
 *
 * This is the ONE sanctioned Kotlin Hijri computation in the widget code — only used
 * when the app hasn't written `widget_hijri_today` yet, or when what it wrote is for a
 * previous day. Must stay Umm al-Qura to match the app's hijri-native source, and applies
 * the user's day offset the way that source does.
 */
private fun computeHijriLabelFallback(locale: Locale, zone: TimeZone, daysOffset: Int, at: Long): String {
    // ICU keeps its own TimeZone type, so the java.util zone is converted by id.
    val calendar = IslamicCalendar(android.icu.util.TimeZone.getTimeZone(zone.id)).apply {
        calculationType = IslamicCalendar.CalculationType.ISLAMIC_UMALQURA
        timeInMillis = at
        if (daysOffset != 0) add(IslamicCalendar.DAY_OF_MONTH, daysOffset)
    }
    val day = calendar.get(IslamicCalendar.DAY_OF_MONTH)
    val year = calendar.get(IslamicCalendar.YEAR)
    return "$day ${hijriMonthName(calendar, locale)} $year"
}

/** The civil date of [at] in [zone], as yyyymmdd. */
internal fun civilDay(at: Long, zone: TimeZone): Int = GregorianCalendar(zone).let {
    it.timeInMillis = at
    it.get(Calendar.YEAR) * 10000 + (it.get(Calendar.MONTH) + 1) * 100 + it.get(Calendar.DAY_OF_MONTH)
}

/** The Hijri date on the civil day of [at], from the snapshot or computed. */
internal fun hijriTodayLabel(context: Context, config: WidgetConfig, at: Long): String =
    pickHijriLabel(
        HijriTodayService(context).get(civilDay(at, config.timezone)),
        sameLanguage = config::snapshotText,
        named = { d, m, y -> config.localizeNumber(hijriLabelFromParts(d, m, y, config.locale)) },
        onDevice = {
            config.localizeNumber(computeHijriLabelFallback(config.locale, config.timezone, config.hijriDaysOffset, at))
        },
    )

/** A day's three date labels, all read from one instant. */
internal data class DayLabels(val hijri: String, val weekday: String, val gregorian: String)

internal fun dayLabels(config: WidgetConfig, at: Long, hijri: (Long) -> String) =
    DayLabels(hijri(at), weekdayLabel(config, at), gregorianLabel(config, at))

/** The weekday of [now] in the widget's language and zone. */
internal fun weekdayLabel(config: WidgetConfig, now: Long): String = format(config, "EEEE", now)

/** The Gregorian date of [now], "12 December 2026", in the widget's digits. */
internal fun gregorianLabel(config: WidgetConfig, now: Long): String =
    config.localizeNumber(format(config, "d MMMM yyyy", now))

private fun format(config: WidgetConfig, pattern: String, now: Long): String =
    SimpleDateFormat(pattern, config.locale).apply { timeZone = config.timezone }.format(Date(now))

/** Today's Hijri date and the coming occasions: from 2x1 up to 4x2. */
class HijriDateWidget : GlanceAppWidget() {

    override val sizeMode = SizeMode.Responsive(HijriLayout.sizes)

    override suspend fun provideGlance(context: Context, id: GlanceId) {
        provideContent {
            val now = WidgetRedraw.drawnAt(redrawStamp(), System.currentTimeMillis())
            val config = WidgetConfig.get(context)
            val local = config.localized(context)
            val day = dayLabels(config, now) { hijriTodayLabel(local, config, it) }
            val data = HijriWidgetData(
                label = day.hijri,
                weekday = day.weekday,
                gregorian = day.gregorian,
                occasions = Occasions.upcoming(local, config, OCCASIONS, now),
                phase = SkyRedraw.phase(context, now),
            )
            val size = LocalSize.current
            WidgetLanguage(config) {
                NedaaWidgetTheme {
                    HijriWidgetContent(data, HijriLayout.forSize(size.width.value, size.height.value), config)
                }
            }
        }
    }

    private companion object {
        // Enough rows to find Ramadan.
        const val OCCASIONS = 10
    }
}

/** The Hijri widget; its subclass keeps Islamic Occasions widgets from 2.x bound. */
open class HijriDateReceiver : WidgetReceiver() {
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

    override fun redraw(context: Context) = HijriDateWorker.scheduleUpdate(context)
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
            val wait = WidgetBoundaries.redrawThenWait(System::currentTimeMillis, { WidgetRedraw.all(context, HijriDateWidget(), it) }) {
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
