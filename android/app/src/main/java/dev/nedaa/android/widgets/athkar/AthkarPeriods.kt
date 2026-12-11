package dev.nedaa.android.widgets.athkar

import dev.nedaa.android.widgets.common.ATHKAR_SESSION_EVENING
import dev.nedaa.android.widgets.common.ATHKAR_SESSION_MORNING
import dev.nedaa.android.widgets.common.AthkarSpan
import dev.nedaa.android.widgets.common.WidgetSnapshot
import java.util.Calendar
import java.util.TimeZone

/**
 * The athkar period now, read from the spans the app writes with its own Fajr and Asr
 * rule. Pure JVM so the shared fixture can drive it.
 */
object AthkarPeriods {

    /** The period at an instant, the day it credits, and when it ends. */
    data class Now(val period: String, val day: Int, val until: Long)

    /**
     * The span holding [now]. Outside every span the clock's noon splits the calendar day
     * in [zone], as the app does with no stored times.
     */
    fun at(now: Long, spans: List<AthkarSpan>, zone: TimeZone): Now {
        spans.firstOrNull { now >= it.from && now < it.until }?.let { return Now(it.period, it.day, it.until) }
        val day = WidgetSnapshot.dateIntFor(now, zone)
        val noon = Calendar.getInstance(zone).apply {
            timeInMillis = now
            set(Calendar.HOUR_OF_DAY, 12)
            set(Calendar.MINUTE, 0)
            set(Calendar.SECOND, 0)
            set(Calendar.MILLISECOND, 0)
        }.timeInMillis
        // A span that starts later in the clock's half ends that half early.
        val nextSpan = spans.map { it.from }.filter { it > now }.minOrNull()
        val (period, end) = if (now < noon) {
            ATHKAR_SESSION_MORNING to noon
        } else {
            ATHKAR_SESSION_EVENING to nextMidnight(now, zone)
        }
        return Now(period, day, minOf(end, nextSpan ?: end))
    }

    private fun nextMidnight(now: Long, zone: TimeZone): Long =
        Calendar.getInstance(zone).apply {
            timeInMillis = now
            add(Calendar.DAY_OF_YEAR, 1)
            set(Calendar.HOUR_OF_DAY, 0)
            set(Calendar.MINUTE, 0)
            set(Calendar.SECOND, 0)
            set(Calendar.MILLISECOND, 0)
        }.timeInMillis
}
