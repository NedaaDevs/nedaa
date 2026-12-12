package dev.nedaa.android.widgets.prayer

import dev.nedaa.android.widgets.data.PrayerData
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import java.util.Date

class PrayerRowsTest {

    private val hour = 3_600_000L
    private val names = listOf(PrayerData.FAJR, PrayerData.DHUHR, PrayerData.ASR, PrayerData.MAGHRIB, PrayerData.ISHA)
    private val hours = listOf(5L, 12L, 15L, 18L, 19L)
    private fun day(offset: Long) = names.zip(hours).map { (n, h) -> PrayerData(n, Date(offset + h * hour)) }
    private val today = day(0)
    private val tomorrow = day(24 * hour)

    @Test
    fun `lights today's next prayer and dims the ones before it`() {
        val rows = PrayerRows.build(13 * hour, today, tomorrow)!!
        assertEquals(today, rows.prayers)
        assertEquals(2, rows.nextIndex)
        assertEquals(today[1], rows.previous)
        assertEquals(listOf(true, true, false, false, false), rows.prayers.indices.map(rows::isPast))
    }

    @Test
    fun `a prayer at this very minute is still the next one`() {
        assertEquals(2, PrayerRows.build(15 * hour, today, tomorrow)!!.nextIndex)
    }

    @Test
    fun `after midnight without yesterday's times, Fajr shows its time and nothing counts`() {
        val rows = PrayerRows.build(5 * 60_000L, today, tomorrow, yesterday = emptyList())!!
        assertEquals(0, rows.nextIndex)
        assertNull(rows.previous)
        assertEquals(Hero(HeroMode.TIME, today[0]), PrayerHero.pick(5 * 60_000L, rows.previous, rows.next, ticking = true))
    }

    @Test
    fun `after isha the rows turn to tomorrow with fajr lit`() {
        val rows = PrayerRows.build(21 * hour, today, tomorrow)!!
        assertEquals(tomorrow, rows.prayers)
        assertEquals(0, rows.nextIndex)
        assertEquals(today.last(), rows.previous)
        assertEquals(PrayerData.ISHA, rows.prayers[rows.lastPassedIndex].name)
    }

    @Test
    fun `before fajr nothing has passed yet today`() {
        val rows = PrayerRows.build(2 * hour, today, tomorrow)!!
        assertEquals(0, rows.nextIndex)
        assertNull(rows.previous)
    }

    @Test
    fun `no times for today is the unavailable state`() {
        assertNull(PrayerRows.build(13 * hour, emptyList(), tomorrow))
    }

    @Test
    fun `after isha with no times for tomorrow is the unavailable state`() {
        assertNull(PrayerRows.build(21 * hour, today, emptyList()))
    }
}
