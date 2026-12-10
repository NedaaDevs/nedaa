package dev.nedaa.android.widgets.importantdays

import android.content.Context
import dev.nedaa.android.widgets.common.WidgetSnapshot
import java.util.Calendar
import java.util.TimeZone

data class ImportantDay(val id: String, val name: String, val hijriLabel: String, val dateISO: String)

/** Reads the important days JS wrote into the widget snapshot. */
class ImportantDaysDataService(private val context: Context) {

    companion object {
        /**
         * Whole days from today in [zone] (the configured timezone) to the ISO date; never
         * negative. Both dates are counted as UTC calendar days, so a 23- or 25-hour day in
         * [zone] still counts as one.
         */
        fun daysUntil(dateISO: String, zone: TimeZone, now: Long = System.currentTimeMillis()): Int =
            daysBetween(dateISO, zone, now).coerceAtLeast(0)

        /** Like [daysUntil], but negative for a date already past. */
        fun daysBetween(dateISO: String, zone: TimeZone, now: Long = System.currentTimeMillis()): Int {
            val (year, month, day) = dateISO.split("-").map { it.toInt() }
            val today = Calendar.getInstance(zone).apply { timeInMillis = now }
            val todayDay = utcDayNumber(
                today.get(Calendar.YEAR),
                today.get(Calendar.MONTH) + 1,
                today.get(Calendar.DAY_OF_MONTH),
            )
            return (utcDayNumber(year, month, day) - todayDay).toInt()
        }

        private fun utcDayNumber(year: Int, month: Int, day: Int): Long =
            Calendar.getInstance(TimeZone.getTimeZone("UTC")).apply {
                clear()
                set(year, month - 1, day)
            }.timeInMillis / 86_400_000L
    }

    /** The next [limit] days in the order JS sorted them; empty when there is no snapshot. */
    fun getUpcoming(limit: Int): List<ImportantDay> =
        WidgetSnapshot.load(context)?.importantDays.orEmpty()
            .take(limit)
            .map { ImportantDay(it.id, it.name, it.hijriLabel, it.dateISO) }
}
