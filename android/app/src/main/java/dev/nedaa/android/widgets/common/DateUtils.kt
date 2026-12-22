package dev.nedaa.android.widgets.common

import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale
import java.util.TimeZone

/**
 * Utility class for date and time formatting
 */
object DateUtils {

    /**
     * Get weekday name for a given date (locale-aware)
     * Returns the full weekday name e.g., "Friday", "الجمعة"
     */
    fun getWeekdayName(date: Date, timezone: TimeZone? = null, locale: Locale = Locale.getDefault()): String {
        val tz = timezone ?: TimeZone.getDefault()
        val formatter = SimpleDateFormat("EEEE", locale)
        formatter.timeZone = tz
        return formatter.format(date)
    }

    /**
     * Get Gregorian date string (locale-aware)
     */
    fun getGregorianDateString(date: Date, timezone: TimeZone? = null, locale: Locale = Locale.getDefault()): String {
        val tz = timezone ?: TimeZone.getDefault()
        val formatter = SimpleDateFormat("d MMMM yyyy", locale)
        formatter.timeZone = tz
        return formatter.format(date)
    }

    /**
     * Get short Gregorian date string (locale-aware)
     */
    fun getGregorianDateShort(date: Date, timezone: TimeZone? = null, locale: Locale = Locale.getDefault()): String {
        val tz = timezone ?: TimeZone.getDefault()
        val formatter = SimpleDateFormat("d MMM", locale)
        formatter.timeZone = tz
        return formatter.format(date)
    }

    /**
     * Format time in 12-hour format with AM/PM
     */
    fun formatTime12Hour(date: Date, timezone: TimeZone? = null): String {
        val tz = timezone ?: TimeZone.getDefault()
        val locale = Locale.getDefault()
        val formatter = SimpleDateFormat("h:mm a", locale)
        formatter.timeZone = tz
        return formatter.format(date)
    }

    /**
     * Format time in 24-hour format
     */
    fun formatTime24Hour(date: Date, timezone: TimeZone? = null): String {
        val tz = timezone ?: TimeZone.getDefault()
        val formatter = SimpleDateFormat("HH:mm", Locale.US)
        formatter.timeZone = tz
        return formatter.format(date)
    }
}
