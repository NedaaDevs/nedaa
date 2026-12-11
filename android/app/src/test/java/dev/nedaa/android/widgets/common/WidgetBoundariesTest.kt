package dev.nedaa.android.widgets.common

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import kotlinx.coroutines.runBlocking
import org.junit.Test
import java.util.Calendar
import java.util.TimeZone

class WidgetBoundariesTest {
    private val now = 1_000_000_000_000L

    @Test
    fun `picks the earliest future candidate`() {
        val next = WidgetBoundaries.nextBoundary(now, listOf(now + 7_200_000, now + 3_600_000, null))
        assertEquals(now + 3_600_000, next)
    }

    @Test
    fun `skips candidates in the past or within the minimum lead`() {
        val next = WidgetBoundaries.nextBoundary(now, listOf(now - 1, now + 30_000, now + 600_000))
        assertEquals(now + 600_000, next)
    }

    @Test
    fun `falls back to fifteen minutes when nothing is upcoming`() {
        assertEquals(now + 15 * 60_000, WidgetBoundaries.nextBoundary(now, listOf(null, now - 5)))
    }

    @Test
    fun `nextMidnight lands at midnight of the following day in the zone`() {
        val tz = TimeZone.getTimeZone("Asia/Riyadh")
        val midnight = WidgetBoundaries.nextMidnight(now, tz)
        val cal = Calendar.getInstance(tz).apply { timeInMillis = midnight }
        assertEquals(0, cal.get(Calendar.HOUR_OF_DAY))
        assertEquals(0, cal.get(Calendar.MINUTE))
        assertTrue(midnight > now)
    }

    private val riyadh = TimeZone.getTimeZone("Asia/Riyadh")

    /** [hour]:[minute] on 2026-12-11 in Riyadh. */
    private fun at(hour: Int, minute: Int = 0): Long = Calendar.getInstance(riyadh).apply {
        clear()
        set(2026, Calendar.DECEMBER, 11, hour, minute)
    }.timeInMillis

    @Test
    fun `the prayer widget redraws at the next prayer`() {
        assertEquals(at(15, 10), WidgetBoundaries.nextPrayerRedraw(at(13), at(15, 10), emptyList(), riyadh))
    }

    @Test
    fun `a prayer ten minutes away redraws at the prayer, not after it`() {
        assertEquals(at(15, 10), WidgetBoundaries.nextPrayerRedraw(at(15), at(15, 10), emptyList(), riyadh))
    }

    @Test
    fun `a prayer inside the minimum lead redraws just after the lead`() {
        val now = at(15, 10) - 30_000
        val next = WidgetBoundaries.nextPrayerRedraw(now, at(15, 10), emptyList(), riyadh)
        assertTrue(next > now + WidgetBoundaries.MIN_LEAD_MS)
        assertTrue(next < now + 2 * WidgetBoundaries.MIN_LEAD_MS)
    }

    @Test
    fun `after Isha the prayer widget redraws at midnight in the zone`() {
        val midnight = Calendar.getInstance(riyadh).apply {
            clear()
            set(2026, Calendar.DECEMBER, 12, 0, 0)
        }.timeInMillis
        assertEquals(midnight, WidgetBoundaries.nextPrayerRedraw(at(21), null, emptyList(), riyadh))
    }

    @Test
    fun `midnight comes before a Fajr the next day`() {
        val fajr = at(5) + 24 * 3_600_000L
        val next = WidgetBoundaries.nextPrayerRedraw(at(23), fajr, emptyList(), riyadh)
        assertEquals(at(0) + 24 * 3_600_000L, next)
    }

    @Test
    fun `midnight inside the minimum lead redraws just after the lead`() {
        val now = at(0) + 24 * 3_600_000L - 30_000
        val next = WidgetBoundaries.nextPrayerRedraw(now, at(5) + 24 * 3_600_000L, emptyList(), riyadh)
        assertTrue(next > now + WidgetBoundaries.MIN_LEAD_MS)
        assertTrue(next < now + 2 * WidgetBoundaries.MIN_LEAD_MS)
    }

    @Test
    fun `a hero tick before the prayer comes first`() {
        val tick = at(15)
        assertEquals(tick, WidgetBoundaries.nextPrayerRedraw(at(13), at(15, 10), listOf(tick), riyadh))
    }

    @Test
    fun `a hero tick inside the minimum lead redraws just after it, and a past one adds nothing`() {
        val tick = at(15)
        val now = tick - 30_000
        assertEquals(now + WidgetBoundaries.MIN_LEAD_MS + 1_000, WidgetBoundaries.nextPrayerRedraw(now, at(15, 10), listOf(tick), riyadh))
        assertEquals(at(15, 10), WidgetBoundaries.nextPrayerRedraw(tick + 1, at(15, 10), listOf(tick), riyadh))
    }

    @Test
    fun `an athkar turn inside the minimum lead still redraws just after it`() {
        val turn = 1_800_000_000_000L
        val skyLater = turn + 3 * 3_600_000L
        // Without the clamp the turn is dropped and the chain sleeps to the sky change.
        assertEquals(skyLater, WidgetBoundaries.nextBoundary(turn - 30_000, listOf(turn, skyLater)))
        for ((before, expected) in listOf(30_000L to turn + 31_000, 59_000L to turn + 2_000, 61_000L to turn)) {
            val now = turn - before
            val next = WidgetBoundaries.nextBoundary(now, listOf(WidgetBoundaries.soon(now, turn), skyLater))
            assertEquals("$before ms before the turn", expected, next)
            assertTrue(next >= turn)
        }
    }

    @Test
    fun `the Hijri date redraws just after midnight even from the last minute before it`() {
        val tz = TimeZone.getTimeZone("Asia/Riyadh")
        val midnight = WidgetBoundaries.nextMidnight(1_800_000_000_000L, tz)
        val sunrise = midnight + 6 * 3_600_000L
        // The Hijri widget's call: sky changes only, no extra boundary.
        for ((before, expected) in listOf(30_000L to midnight + 31_000, 61_000L to midnight)) {
            val now = midnight - before
            val next = WidgetBoundaries.nextSkyRedraw(now, listOf(sunrise), emptyList(), tz)
            assertEquals("$before ms before midnight", expected, next)
        }
    }

    @Test
    fun `a sky change inside the minimum lead redraws just after it, and a past one adds nothing`() {
        val tz = TimeZone.getTimeZone("Asia/Riyadh")
        val midnight = WidgetBoundaries.nextMidnight(1_800_000_000_000L, tz)
        val maghrib = midnight - 6 * 3_600_000L
        val now = maghrib - 30_000
        assertEquals(now + WidgetBoundaries.MIN_LEAD_MS + 1_000, WidgetBoundaries.nextSkyRedraw(now, listOf(maghrib), emptyList(), tz))
        val past = maghrib + 1
        assertEquals(midnight, WidgetBoundaries.nextSkyRedraw(past, listOf(maghrib), emptyList(), tz))
    }

    @Test
    fun `a redraw just before a boundary waits for that boundary, though the clock passes it during the redraw`() {
        val fajr = now + 3_600_000
        val asr = fajr + 8 * 3_600_000
        // The period turns at Fajr, then at Asr.
        val next = { at: Long -> WidgetBoundaries.soon(at, if (at < fajr) fajr else asr) }
        var reads = 0
        val clock = { if (reads++ == 0) fajr - 1 else fajr + 5 }
        var drawnAt = -1L
        var drawnFor = -1L
        val wait = runBlocking {
            WidgetBoundaries.redrawThenWait(clock, { drawnFor = it; drawnAt = clock() }, next)
        }
        assertEquals(fajr + 5, drawnAt)
        assertEquals(fajr - 1, drawnFor)
        assertEquals(next(fajr - 1) - (fajr - 1), wait)
        assertTrue("waits past Fajr's lead, not until Asr", fajr - 1 + wait < asr)
    }
}
