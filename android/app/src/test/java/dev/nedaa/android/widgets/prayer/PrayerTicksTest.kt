package dev.nedaa.android.widgets.prayer

import dev.nedaa.android.widgets.data.PrayerData
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.Date

// The worker redraws at its ticks and at each prayer; between two redraws the figure must not change.
class PrayerTicksTest {

    private val minute = 60_000L
    private val day = 24 * 60 * minute
    private val names = listOf(PrayerData.FAJR, PrayerData.DHUHR, PrayerData.ASR, PrayerData.MAGHRIB, PrayerData.ISHA)

    // Minutes after midnight; Isha late enough that its count-up crosses midnight.
    private val minutes = listOf(4 * 60 + 15L, 12 * 60 + 20L, 15 * 60 + 40L, 19 * 60L, 23 * 60 + 45L)
    private fun prayers(dayIndex: Int) = names.zip(minutes).map { (n, m) -> PrayerData(n, Date(dayIndex * day + m * minute)) }
    private val days = (0..3).map(::prayers)

    private fun rows(now: Long): PrayerRows? {
        val i = (now / day).toInt()
        return PrayerRows.build(now, days[i], days[i + 1], days.getOrElse(i - 1) { emptyList() })
    }

    private fun hero(now: Long) = rows(now)?.let { PrayerHero.pick(now, it.previous, it.next, ticking = true) }

    // A redraw at [now] draws a count's end when it is inside the lead.
    private fun drawn(now: Long) = hero(PrayerHero.drawnAt(now, PrayerHero.ends(rows(now), null, ticking = true)))

    @Test
    fun `Isha's count-up runs past midnight and stops at its 30 minutes`() {
        val isha = days[0].last()
        val afterMidnight = day + 5 * minute
        assertEquals(isha, rows(afterMidnight)!!.previous)
        assertEquals(Hero(HeroMode.COUNT_UP, isha), hero(afterMidnight))
        assertEquals(HeroMode.TIME, hero(isha.time.time + 30 * minute)!!.mode)
        assertTrue(PrayerHero.ticks(rows(afterMidnight), null, ticking = true).contains(isha.time.time + 30 * minute))
    }

    @Test
    fun `every change of the figure falls on one of its ticks, the edges the alarm arms`() {
        var now = day
        while (now < 2 * day) {
            val r = rows(now)!!
            val nextRedraw = PrayerHero.ticks(r, null, ticking = true).filter { it > now }.min()
            // Second by second up to that redraw, the figure stays what was drawn at now.
            val drawn = drawn(now)
            var t = now + 1_000
            while (t < nextRedraw) {
                assertEquals("drawn at $now, changed by $t", drawn, drawn(t))
                t += 1_000
            }
            now = nextRedraw
        }
    }
}
