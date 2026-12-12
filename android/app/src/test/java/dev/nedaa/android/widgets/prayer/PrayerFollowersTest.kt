package dev.nedaa.android.widgets.prayer

import dev.nedaa.android.widgets.data.PrayerData
import org.junit.Assert.assertEquals
import org.junit.Test
import java.util.Date

// The prayers under the hero are the ones after it, in every mode.
class PrayerFollowersTest {
    private val minute = 60_000L
    private val hour = 60 * minute
    private val names = listOf(PrayerData.FAJR, PrayerData.DHUHR, PrayerData.ASR, PrayerData.MAGHRIB, PrayerData.ISHA)
    private fun day(offset: Long) = names.zip(listOf(5L, 12L, 15L, 18L, 19L)).map { (n, h) -> PrayerData(n, Date(offset + h * hour)) }
    private val today = day(0)
    private val tomorrow = day(24 * hour)
    private val following = listOf(PrayerLayout.SLIM_WIDE, PrayerLayout.ROW_WIDE, PrayerLayout.SQUARE)

    private fun at(now: Long, ticking: Boolean = true, imsak: PrayerData? = null): Pair<PrayerRows, Hero> {
        val rows = PrayerRows.build(now, today, tomorrow)!!
        return rows to PrayerHero.pick(now, rows.previous, rows.next, imsak, ticking)
    }

    private fun names(layout: PrayerLayout, now: Long, ticking: Boolean = true, imsak: PrayerData? = null) =
        at(now, ticking, imsak).let { (rows, hero) -> layout.followers(rows, hero).map { it.name } }

    @Test
    fun `counting up after Dhuhr, the next prayer Asr leads the followers`() {
        val now = 12 * hour + 10 * minute
        assertEquals(HeroMode.COUNT_UP, at(now).second.mode)
        assertEquals(listOf(PrayerData.ASR), names(PrayerLayout.SQUARE, now))
        assertEquals(listOf(PrayerData.ASR, PrayerData.MAGHRIB), names(PrayerLayout.SLIM_WIDE, now))
        assertEquals(listOf(PrayerData.ASR, PrayerData.MAGHRIB), names(PrayerLayout.ROW_WIDE, now))
    }

    @Test
    fun `counting down to Asr and showing its time, the prayers after Asr follow`() {
        val down = 14 * hour + 30 * minute
        assertEquals(HeroMode.COUNTDOWN, at(down).second.mode)
        assertEquals(listOf(PrayerData.MAGHRIB), names(PrayerLayout.SQUARE, down))
        val time = 13 * hour
        following.forEach {
            assertEquals(HeroMode.TIME, at(time).second.mode)
            assertEquals("$it", listOf(PrayerData.MAGHRIB, PrayerData.ISHA), names(it, time))
            assertEquals("$it off", listOf(PrayerData.MAGHRIB, PrayerData.ISHA), names(it, time, ticking = false))
        }
    }

    @Test
    fun `at the athan instant the counting prayer is not its own follower`() {
        val now = 15 * hour
        assertEquals(PrayerData.ASR, at(now).second.prayer.name)
        assertEquals(listOf(PrayerData.MAGHRIB, PrayerData.ISHA), names(PrayerLayout.ROW_WIDE, now))
    }

    @Test
    fun `counting up after Isha, tomorrow's Fajr and Dhuhr follow`() {
        val now = 19 * hour + 10 * minute
        val (rows, hero) = at(now)
        assertEquals(HeroMode.COUNT_UP to today.last(), hero.mode to hero.prayer)
        assertEquals(tomorrow, rows.prayers)
        assertEquals(listOf(PrayerData.FAJR, PrayerData.DHUHR), names(PrayerLayout.SLIM_WIDE, now))
        assertEquals(listOf(PrayerData.FAJR), names(PrayerLayout.SQUARE, now))
    }

    @Test
    fun `counting down to Imsak, Fajr follows`() {
        val imsak = PrayerData(PrayerData.IMSAK, Date(24 * hour + 4 * hour + 50 * minute))
        val now = 24 * hour + 4 * hour + 20 * minute
        assertEquals(true, at(now, imsak = imsak).second.isImsak)
        assertEquals(listOf(PrayerData.FAJR, PrayerData.DHUHR), names(PrayerLayout.ROW_WIDE, now, imsak = imsak))
    }

    @Test
    fun `layouts without a follower line draw none`() {
        PrayerLayout.entries.filter { it !in following }.forEach {
            assertEquals("$it", emptyList<String>(), names(it, 12 * hour + 10 * minute))
            assertEquals("$it", emptyList<String>(), names(it, 13 * hour))
        }
    }
}
