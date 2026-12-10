package dev.nedaa.android.widgets.ramadan

import dev.nedaa.android.widgets.common.Occasion
import dev.nedaa.android.widgets.common.SnapshotRamadan
import dev.nedaa.android.widgets.data.PrayerData
import dev.nedaa.android.widgets.prayer.SkyPhase
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.Calendar
import java.util.Date
import java.util.TimeZone

class RamadanDaysTest {

    private val riyadh = TimeZone.getTimeZone("Asia/Riyadh")
    private val window = SnapshotRamadan("2027-02-08", 29)
    private val hour = 3_600_000L
    private val fajr = PrayerData(PrayerData.FAJR, Date(5 * hour))
    private val maghrib = PrayerData(PrayerData.MAGHRIB, Date(18 * hour))
    private val tomorrowFajr = PrayerData(PrayerData.FAJR, Date(29 * hour))

    private fun at(year: Int, month: Int, day: Int, h: Int = 12): Long =
        Calendar.getInstance(riyadh).apply {
            clear()
            set(year, month - 1, day, h, 0, 0)
        }.timeInMillis

    @Test
    fun `the day counts from the app's first of Ramadan`() {
        assertEquals(1, RamadanDays.day(window, riyadh, at(2027, 2, 8)))
        assertEquals(14, RamadanDays.day(window, riyadh, at(2027, 2, 21)))
        assertEquals(29, RamadanDays.day(window, riyadh, at(2027, 3, 8)))
    }

    @Test
    fun `outside the window there is no day`() {
        assertNull(RamadanDays.day(window, riyadh, at(2027, 2, 7)))
        assertNull(RamadanDays.day(window, riyadh, at(2027, 3, 9)))
    }

    @Test
    fun `the occasions alone say Ramadan when Eid comes before it`() {
        val eid = Occasion("eid-al-fitr", "Eid al-Fitr", 16)
        assertTrue(RamadanDays.inRamadan(listOf(Occasion("ramadan", "Ramadan", 340), eid)))
        assertFalse(RamadanDays.inRamadan(listOf(Occasion("ramadan", "Ramadan", 60), eid.copy(days = 89))))
        assertFalse(RamadanDays.inRamadan(listOf(Occasion("ramadan", "Ramadan", 60))))
    }

    @Test
    fun `suhoor leads before Fajr, iftar until Maghrib, then tomorrow's suhoor`() {
        assertEquals(MealTime(Meal.SUHOOR, fajr), RamadanDays.lead(4 * hour, fajr, maghrib, tomorrowFajr, false))
        assertEquals(MealTime(Meal.IFTAR, maghrib), RamadanDays.lead(12 * hour, fajr, maghrib, tomorrowFajr, false))
        assertEquals(MealTime(Meal.SUHOOR, tomorrowFajr), RamadanDays.lead(19 * hour, fajr, maghrib, tomorrowFajr, false))
    }

    @Test
    fun `the last evening keeps iftar, with no suhoor after it`() {
        assertEquals(MealTime(Meal.IFTAR, maghrib), RamadanDays.lead(19 * hour, fajr, maghrib, tomorrowFajr, true))
        assertEquals(MealTime(Meal.IFTAR, maghrib), RamadanDays.lead(19 * hour, fajr, maghrib, null, false))
    }

    @Test
    fun `missing times lead with nothing`() {
        assertNull(RamadanDays.lead(4 * hour, null, maghrib, tomorrowFajr, false))
    }

    @Test
    fun `rows light the lead and dim what has passed`() {
        val afternoon = RamadanDays.rows(12 * hour, MealTime(Meal.IFTAR, maghrib), fajr, maghrib)
        assertEquals(listOf(false to true, true to false), afternoon.map { it.lit to it.past })
        val evening = RamadanDays.rows(19 * hour, MealTime(Meal.SUHOOR, tomorrowFajr), fajr, maghrib)
        assertEquals(tomorrowFajr, evening[0].prayer)
        assertEquals(listOf(true to false, false to true), evening.map { it.lit to it.past })
    }

    @Test
    fun `each cell size gets its layout`() {
        assertEquals(RamadanLayout.SLIM, RamadanLayout.forSize(130f, 50f))
        assertEquals(RamadanLayout.ROW, RamadanLayout.forSize(130f, 102f))
        assertEquals(RamadanLayout.ROW_WIDE, RamadanLayout.forSize(276f, 102f))
        assertEquals(RamadanLayout.SQUARE, RamadanLayout.forSize(130f, 220f))
        assertEquals(RamadanLayout.WIDE, RamadanLayout.forSize(276f, 220f))
    }

    @Test
    fun `the widget state follows the day, the times and the app's data`() {
        val lead = MealTime(Meal.IFTAR, maghrib)
        fun data(day: Int?, lead: MealTime?, unknown: Boolean = false) =
            RamadanWidgetData(SkyPhase.DAY, day, 29, lead, emptyList(), null, unknown)
        assertEquals(RamadanState.IN_RAMADAN, data(14, lead).state)
        assertEquals(RamadanState.UNAVAILABLE, data(14, null).state)
        assertEquals(RamadanState.OFF_SEASON, data(null, null).state)
        assertEquals(RamadanState.UNAVAILABLE, data(null, null, unknown = true).state)
        assertEquals(0.5f, data(14, lead).copy(length = 28).fraction, 0.0001f)
    }
}
