package dev.nedaa.android.widgets.importantdays

import org.junit.Assert.assertEquals
import org.junit.Test
import java.util.Calendar
import java.util.TimeZone

class ImportantDaysDataServiceTest {
    private val riyadh = TimeZone.getTimeZone("Asia/Riyadh")
    private val newYork = TimeZone.getTimeZone("America/New_York")

    private fun at(zone: TimeZone, year: Int, month: Int, day: Int, hour: Int): Long =
        Calendar.getInstance(zone).apply {
            clear()
            set(year, month - 1, day, hour, 0, 0)
        }.timeInMillis

    @Test
    fun `future date counts whole days ahead`() {
        val now = at(riyadh, 2026, 12, 10, 12)
        assertEquals(10, ImportantDaysDataService.daysUntil("2026-12-20", riyadh, now))
    }

    @Test
    fun `today's date returns zero`() {
        val now = at(riyadh, 2026, 12, 10, 12)
        assertEquals(0, ImportantDaysDataService.daysUntil("2026-12-10", riyadh, now))
    }

    @Test
    fun `past date is coerced to zero, never negative`() {
        val now = at(riyadh, 2026, 12, 10, 12)
        assertEquals(0, ImportantDaysDataService.daysUntil("2026-12-05", riyadh, now))
    }

    @Test
    fun `today is the configured zone's date, not the device's`() {
        // 01:30 on 2 March in Riyadh is still 1 March in UTC and in New York.
        val now = at(riyadh, 2026, 3, 2, 1) + 30 * 60_000L
        assertEquals(1, ImportantDaysDataService.daysUntil("2026-03-03", riyadh, now))
        assertEquals(2, ImportantDaysDataService.daysUntil("2026-03-03", newYork, now))
    }

    @Test
    fun `a 23-hour day still counts as a whole day`() {
        // Clocks in New York go forward on 8 March 2026.
        val now = at(newYork, 2026, 3, 7, 12)
        assertEquals(2, ImportantDaysDataService.daysUntil("2026-03-09", newYork, now))
    }

    @Test
    fun `daysBetween is negative for a past date, where daysUntil stops at zero`() {
        val now = at(riyadh, 2026, 12, 10, 12)
        assertEquals(-3, ImportantDaysDataService.daysBetween("2026-12-07", riyadh, now))
        assertEquals(0, ImportantDaysDataService.daysUntil("2026-12-07", riyadh, now))
    }
}
