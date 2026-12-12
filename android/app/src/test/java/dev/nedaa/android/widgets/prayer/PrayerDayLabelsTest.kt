package dev.nedaa.android.widgets.prayer

import dev.nedaa.android.widgets.common.WidgetConfig
import dev.nedaa.android.widgets.hijri.civilDay
import dev.nedaa.android.widgets.hijri.dayLabels
import org.junit.Assert.assertEquals
import org.junit.Test
import java.util.Calendar
import java.util.Locale
import java.util.TimeZone

// The leaf's three dates name one day, even when a count end is drawn early.
class PrayerDayLabelsTest {
    private val zone = TimeZone.getTimeZone("Asia/Riyadh")
    private val config = WidgetConfig(Locale.ENGLISH, false, zone, 0)

    // Isha at 00:00 on 13 December 2026, and a redraw two seconds before it.
    private val isha = Calendar.getInstance(zone).apply {
        clear()
        set(2026, Calendar.DECEMBER, 13, 0, 0, 0)
    }.timeInMillis
    private val clock = isha - PrayerHero.EDGE_LEAD_MS

    @Test
    fun `the count's end at midnight is drawn on the next day`() {
        assertEquals(isha, PrayerHero.drawInstant(null, clock) { listOf(isha) })
        assertEquals(20261213, civilDay(isha, zone))
    }

    @Test
    fun `the three dates read the wall clock's day`() {
        val day = dayLabels(config, clock) { civilDay(it, zone).toString() }
        assertEquals("20261212", day.hijri)
        assertEquals("Saturday", day.weekday)
        assertEquals("12 December 2026", day.gregorian)
    }
}
