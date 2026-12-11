package dev.nedaa.android.widgets.prayer

import dev.nedaa.android.widgets.data.PrayerData
import org.junit.Assert.assertEquals
import org.junit.Test
import java.util.Date

// A 2x2 shows two following prayers, and one while a count and its caption show.
class SquareFollowersTest {

    private val minute = 60_000L
    private val dhuhr = PrayerData(PrayerData.DHUHR, Date(1_000 * minute))
    private val asr = PrayerData(PrayerData.ASR, Date(1_200 * minute))

    private fun followersAt(now: Long, ticking: Boolean = true): Int {
        val (previous, next) = if (now < asr.time.time) dhuhr to asr else asr to asr
        return PrayerLayout.SQUARE.followers(PrayerHero.pick(now, previous, next, ticking = ticking))
    }

    @Test
    fun `with Show Timer on and no count showing, two follow`() {
        assertEquals(2, followersAt(dhuhr.time.time + 90 * minute))
    }

    @Test
    fun `while a count shows, one follows`() {
        assertEquals(1, followersAt(asr.time.time - 10 * minute))
        assertEquals(1, followersAt(dhuhr.time.time + 10 * minute))
    }

    @Test
    fun `with the count off, two follow at every moment`() {
        listOf(-30L, 10L, 140L, 190L).forEach {
            assertEquals(2, followersAt(dhuhr.time.time + it * minute, ticking = false))
        }
    }

    @Test
    fun `the row changes at each edge of the windows`() {
        val opens = asr.time.time - 60 * minute + 1_000
        assertEquals(2, followersAt(opens - 1))
        assertEquals(1, followersAt(opens))
        // The count-up after Dhuhr ends at +30 min.
        val ends = dhuhr.time.time + 30 * minute
        assertEquals(1, followersAt(ends - 1))
        assertEquals(2, followersAt(ends))
        // Each change falls on a redraw.
        val redraws = PrayerHero.redraws(dhuhr, asr, ticking = true)
        assertEquals(true, opens in redraws && ends in redraws)
    }

    @Test
    fun `other layouts keep two either way`() {
        PrayerLayout.entries.filter { it != PrayerLayout.SQUARE }.forEach {
            assertEquals(2, it.followers(counting = true))
            assertEquals(2, it.followers(counting = false))
        }
    }
}
