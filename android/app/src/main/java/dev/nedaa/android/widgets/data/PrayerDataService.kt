package dev.nedaa.android.widgets.data

import android.content.Context
import android.util.Log
import dev.nedaa.android.widgets.common.Snapshot
import dev.nedaa.android.widgets.common.SnapshotPlace
import dev.nedaa.android.widgets.common.SnapshotPrayerTimes
import dev.nedaa.android.widgets.common.WidgetDiagnosticEvent
import dev.nedaa.android.widgets.common.WidgetDiagnosticLog
import dev.nedaa.android.widgets.common.WidgetSnapshot
import dev.nedaa.android.widgets.prayer.PrayerHero
import dev.nedaa.android.widgets.prayer.PrayerRows
import dev.nedaa.android.widgets.ramadan.RamadanDays
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale
import java.util.TimeZone
import java.util.concurrent.TimeUnit

/** Prayer times for the widgets, read from the snapshot JS writes: the user's own, or [place]'s. */
class PrayerDataService private constructor(
    private val context: Context,
    private val place: SnapshotPlace?,
    private val loaded: Lazy<Snapshot?>,
) {
    constructor(context: Context) : this(context, null, lazy { WidgetSnapshot.load(context) })

    /** The times of a saved place, from the same read. */
    fun at(place: SnapshotPlace): PrayerDataService = PrayerDataService(context, place, loaded)

    companion object {
        private const val TAG = "PrayerDataService"
        private val maxSnapshotAgeMs = TimeUnit.DAYS.toMillis(1)

        internal fun reportOldSnapshot(snapshot: Snapshot?, now: Long, emit: (Long) -> Unit): Boolean {
            val writtenAt = snapshot?.writtenAt ?: return false
            if (writtenAt <= 0 || now <= writtenAt || now - writtenAt < maxSnapshotAgeMs) return false
            runCatching { emit(now - writtenAt) }
            return true
        }

        private val ISO_FORMATS = listOf(
            "yyyy-MM-dd'T'HH:mm:ssXXX",
            "yyyy-MM-dd'T'HH:mm:ss.SSSXXX",
            "yyyy-MM-dd'T'HH:mm:ssZ",
            "yyyy-MM-dd'T'HH:mm:ss.SSSZ",
            "yyyy-MM-dd'T'HH:mm:ss'Z'",
            "yyyy-MM-dd'T'HH:mm:ss.SSS'Z'",
        )

        /** The snapshot day for [dateInt], or null when the snapshot does not carry it. */
        internal fun dayFrom(
            snapshot: SnapshotPrayerTimes?,
            dateInt: Int,
            showSunrise: Boolean,
            timezone: String,
        ): DayPrayers? {
            val day = snapshot?.days?.firstOrNull { it.date == dateInt } ?: return null
            return DayPrayers(
                date = dateInt,
                timezone = timezone,
                prayers = buildPrayerList(day.timings, day.otherTimings, showSunrise, timezone),
            )
        }

        private fun buildPrayerList(
            timings: JSONObject,
            otherTimings: JSONObject,
            showSunrise: Boolean,
            timezone: String,
        ): List<PrayerData> {
            val tz = TimeZone.getTimeZone(timezone)
            val prayers = mutableListOf<PrayerData>()
            prayers.add(PrayerData(PrayerData.FAJR, parseIsoDate(timings.getString("fajr"))))
            if (showSunrise && otherTimings.has("sunrise")) {
                prayers.add(PrayerData(PrayerData.SUNRISE, parseIsoDate(otherTimings.getString("sunrise"))))
            }
            // Dhuhr is Jumuah on Friday.
            val dhuhrTime = parseIsoDate(timings.getString("dhuhr"))
            val dayOfWeek = Calendar.getInstance(tz).apply { time = dhuhrTime }.get(Calendar.DAY_OF_WEEK)
            val dhuhrName = if (dayOfWeek == Calendar.FRIDAY) PrayerData.JUMUAH else PrayerData.DHUHR
            prayers.add(PrayerData(dhuhrName, dhuhrTime))
            prayers.add(PrayerData(PrayerData.ASR, parseIsoDate(timings.getString("asr"))))
            prayers.add(PrayerData(PrayerData.MAGHRIB, parseIsoDate(timings.getString("maghrib"))))
            prayers.add(PrayerData(PrayerData.ISHA, parseIsoDate(timings.getString("isha"))))
            return prayers.sortedBy { it.time }
        }

        /** The offset travels inside the ISO string, so no zone is applied here. */
        private fun parseIsoDate(isoString: String): Date =
            parseIsoDateOrNull(isoString) ?: Date().also {
                runCatching { Log.e(TAG, "Snapshot prayer time has no matching date format") }
            }

        private fun parseIsoDateOrNull(isoString: String): Date? {
            for (pattern in ISO_FORMATS) {
                try {
                    SimpleDateFormat(pattern, Locale.US).parse(isoString)?.let { return it }
                } catch (_: Exception) {
                    // next format
                }
            }
            return null
        }

        /** Today's and tomorrow's dates (yyyyMMdd) in [tz], both from the one instant [now]. */
        internal fun datesAt(now: Long, tz: TimeZone): Pair<Int, Int> {
            val tomorrow = Calendar.getInstance(tz).apply {
                timeInMillis = now
                add(Calendar.DAY_OF_YEAR, 1)
            }
            return Pair(WidgetSnapshot.dateIntFor(now, tz), WidgetSnapshot.dateIntFor(tomorrow.timeInMillis, tz))
        }

        /** The widget's rows at [now] from yesterday, today and tomorrow. */
        internal fun rowsFrom(snapshot: SnapshotPrayerTimes?, now: Long, timezone: String): PrayerRows? {
            val tz = TimeZone.getTimeZone(timezone)
            val (today, tomorrow) = datesAt(now, tz)
            val dayBefore = Calendar.getInstance(tz).apply {
                timeInMillis = now
                add(Calendar.DAY_OF_YEAR, -1)
            }
            val yesterday = WidgetSnapshot.dateIntFor(dayBefore.timeInMillis, tz)
            fun day(date: Int) = dayFrom(snapshot, date, showSunrise = false, timezone = timezone)?.prayers.orEmpty()
            return PrayerRows.build(now, day(today), day(tomorrow), day(yesterday))
        }

        /** The day's Imsak, or null when the snapshot lacks or garbles it. */
        internal fun imsakFrom(snapshot: SnapshotPrayerTimes?, dateInt: Int): PrayerData? {
            val day = snapshot?.days?.firstOrNull { it.date == dateInt } ?: return null
            val iso = day.otherTimings.optString(PrayerData.IMSAK, "").takeIf { it.isNotBlank() } ?: return null
            return parseIsoDateOrNull(iso)?.let { PrayerData(PrayerData.IMSAK, it) }
        }
    }

    // One read per service instance; every public call on the same instance sees one document.
    private val snapshot: Snapshot? by loaded

    private var reportedOldSnapshot = false

    private fun prayerTimes(now: Long): SnapshotPrayerTimes? {
        val current = snapshot
        if (!reportedOldSnapshot) {
            reportedOldSnapshot = reportOldSnapshot(current, now) { age ->
                WidgetDiagnosticLog.record(context, WidgetDiagnosticEvent.SNAPSHOT_OLD, durationMs = age)
            }
        }
        return place?.times ?: current?.prayerTimes
    }

    private val timezone: String
        get() = (place?.times ?: snapshot?.prayerTimes)?.timezone?.takeIf { it.isNotEmpty() } ?: TimeZone.getDefault().id

    /** The zone the times are kept in. */
    val zone: TimeZone get() = TimeZone.getTimeZone(timezone)

    /** The user's own city, as the app names it. */
    val city: String? get() = snapshot?.city

    /** The places saved beside the user's own. */
    val places: List<SnapshotPlace> get() = snapshot?.places.orEmpty()

    fun getTodaysPrayerTimes(now: Long, showSunrise: Boolean = true): DayPrayers? {
        val tz = timezone
        return dayFrom(prayerTimes(now), datesAt(now, TimeZone.getTimeZone(tz)).first, showSunrise, tz)
    }

    fun getTomorrowsPrayerTimes(now: Long, showSunrise: Boolean = true): DayPrayers? {
        val tz = timezone
        return dayFrom(prayerTimes(now), datesAt(now, TimeZone.getTimeZone(tz)).second, showSunrise, tz)
    }

    /** The next prayer today, or tomorrow's first when today's have all passed. */
    fun getNextPrayer(now: Long, showSunrise: Boolean = true): PrayerData? =
        getTodaysPrayerTimes(now, showSunrise)?.getNextPrayer(now)
            ?: getTomorrowsPrayerTimes(now, showSunrise)?.prayers?.firstOrNull()

    // A draw asks for the same instant more than once; each answer is kept.
    private val imsakAt = LastAt(::ramadanImsak)
    private val rowsAt = LastAt(::buildRows)

    /** The next Imsak that falls on a day of the app's Ramadan, or null. */
    fun getRamadanImsak(now: Long): PrayerData? = imsakAt(now)

    private fun ramadanImsak(now: Long): PrayerData? {
        val window = snapshot?.ramadan ?: return null
        val tz = TimeZone.getTimeZone(timezone)
        val days = datesAt(now, tz).toList()
        val candidates = days.mapNotNull { imsakFrom(prayerTimes(now), it) }
        return PrayerHero.nextImsak(now, candidates) { RamadanDays.day(window, tz, it) != null }
    }

    fun getPreviousPrayer(now: Long, showSunrise: Boolean = true): PrayerData? =
        getTodaysPrayerTimes(now, showSunrise)?.getPreviousPrayer(now)

    /** The prayer widget's rows, without sunrise; the widget and its worker both read these. */
    fun rows(now: Long): PrayerRows? = rowsAt(now)

    private fun buildRows(now: Long): PrayerRows? = rowsFrom(prayerTimes(now), now, timezone)
}

/** [compute] at the last instant asked for, computed once per instant. */
internal class LastAt<T>(private val compute: (Long) -> T) {
    private var last: Pair<Long, T>? = null

    operator fun invoke(now: Long): T {
        val hit = last
        if (hit != null && hit.first == now) return hit.second
        return compute(now).also { last = now to it }
    }
}
