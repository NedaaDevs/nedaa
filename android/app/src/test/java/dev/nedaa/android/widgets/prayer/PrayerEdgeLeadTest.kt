package dev.nedaa.android.widgets.prayer

import dev.nedaa.android.widgets.common.WidgetRedraw
import dev.nedaa.android.widgets.data.PrayerData
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.Date
import kotlin.math.roundToLong

// A Ramadan day redrawn at each tick the alarm arms, each redraw landing late.
class PrayerEdgeLeadTest {

    private val minute = 60_000L
    private val day = 24 * 60 * minute
    private val names = listOf(PrayerData.FAJR, PrayerData.DHUHR, PrayerData.ASR, PrayerData.MAGHRIB, PrayerData.ISHA)
    private val minutes = listOf(4 * 60 + 15L, 12 * 60 + 20L, 15 * 60 + 40L, 19 * 60L, 23 * 60 + 45L)
    private fun prayers(dayIndex: Int) = names.zip(minutes).map { (n, m) -> PrayerData(n, Date(dayIndex * day + m * minute)) }
    private val days = (0..3).map(::prayers)
    private val imsaks = (0..3).map { PrayerData(PrayerData.IMSAK, Date(it * day + (4 * 60 + 5L) * minute)) }

    private fun rows(now: Long): PrayerRows {
        val i = (now / day).toInt()
        return PrayerRows.build(now, days[i], days[i + 1], days.getOrElse(i - 1) { emptyList() })!!
    }

    private fun imsak(now: Long) = PrayerHero.nextImsak(now, imsaks) { true }

    private fun ticks(now: Long) = PrayerHero.ticks(rows(now), imsak(now), ticking = true)

    // What the refresh at [now] stamps.
    private fun stamp(now: Long) = PrayerHero.drawnAt(now, PrayerHero.ends(rows(now), imsak(now), ticking = true))

    // What a composition at [clock] draws; [stamp] is null in a new session.
    private fun hero(stamp: Long?, clock: Long): Hero {
        val now = PrayerHero.drawInstant(stamp, clock) { PrayerHero.ends(rows(it), imsak(it), ticking = true) }
        val r = rows(now)
        return PrayerHero.pick(now, r.previous, r.next, imsak(now), ticking = true)
    }

    // The Chronometer's whole seconds: rounded from API 37 on, truncated before it.
    private fun shown(countDown: Boolean, target: Long, at: Long): List<Long> {
        val ms = if (countDown) target - at else at - target
        val rounded = ((if (countDown) ms - 499 else ms) / 1000f).roundToLong()
        return listOf(rounded, ms / 1000)
    }

    private fun redraws(): List<Long> {
        val out = mutableListOf(day)
        while (out.last() < 2 * day) out += ticks(out.last()).filter { it > out.last() }.min()
        return out
    }

    @Test
    fun `no figure reads negative while a redraw is late by up to the lead`() {
        val all = redraws()
        for (late in listOf(0L, 300L, 1_030L, 1_330L, PrayerHero.EDGE_LEAD_MS)) {
            all.zipWithNext().forEach { (at, nextAt) ->
                val drawnFrom = at + late
                val hero = hero(stamp(at), drawnFrom)
                if (hero.mode == HeroMode.TIME) return@forEach
                val countDown = hero.mode == HeroMode.COUNTDOWN
                val target = PrayerHero.tickerTarget(hero, drawnFrom)
                // Down is lowest when replaced; up is lowest when drawn.
                val worst = if (countDown) nextAt + late else drawnFrom
                shown(countDown, target, worst).forEach {
                    assertTrue("$hero from $drawnFrom (late $late) reads $it at $worst", it >= 0)
                }
            }
        }
    }

    @Test
    fun `a countdown's end is never past when the next redraw is due`() {
        redraws().zipWithNext().forEach { (at, nextAt) ->
            val hero = hero(stamp(at), at)
            if (hero.mode == HeroMode.COUNTDOWN) {
                assertTrue("$hero drawn at $at, next redraw $nextAt", hero.prayer.time.time - nextAt >= PrayerHero.EDGE_LEAD_MS)
            }
        }
    }

    @Test
    fun `the count-up's first figure is 0 or 1 second`() {
        val dhuhr = days[1][1].time.time
        for (late in listOf(0L, 300L, 1_030L, 1_330L, PrayerHero.EDGE_LEAD_MS)) {
            val at = dhuhr - PrayerHero.EDGE_LEAD_MS
            val hero = hero(stamp(at), at + late)
            assertEquals(Hero(HeroMode.COUNT_UP, days[1][1]), hero)
            val first = shown(false, PrayerHero.tickerTarget(hero, at + late), at + late)
            first.forEach { assertTrue("late $late reads $it", it in 0..1) }
        }
    }

    @Test
    fun `the athan redraws early and again on time`() {
        val dhuhr = days[1][1].time.time
        val t = ticks(dhuhr - 5 * minute)
        assertTrue(dhuhr - PrayerHero.EDGE_LEAD_MS in t)
        assertTrue(dhuhr in t)
        // On time, the count-up starts at the athan itself.
        val onTime = hero(stamp(dhuhr), dhuhr + 300)
        assertEquals(dhuhr, PrayerHero.tickerTarget(onTime, dhuhr + 300))
    }

    @Test
    fun `Imsak's end redraws early, to the count to Fajr`() {
        val imsak = imsaks[1].time.time
        assertTrue(imsak - PrayerHero.EDGE_LEAD_MS in ticks(imsak - 5 * minute))
        assertEquals(Hero(HeroMode.COUNTDOWN, days[1][0]), hero(stamp(imsak - PrayerHero.EDGE_LEAD_MS), imsak - 1_500))
    }

    @Test
    fun `a session drawn without a fresh stamp inside the lead draws the end`() {
        val lead = PrayerHero.EDGE_LEAD_MS
        val ends = days[1].map { it.time.time } + imsaks[1].time.time
        for (end in ends) {
            for (clock in (end - lead) until end step 50) {
                // A cold session has no stamp; a resize finds the last one.
                for (stamp in listOf(null, clock - 10 * minute)) {
                    val hero = hero(stamp, clock)
                    if (hero.mode == HeroMode.TIME) continue
                    val countDown = hero.mode == HeroMode.COUNTDOWN
                    if (countDown) assertTrue("$hero at $clock", hero.prayer.time.time - end > lead)
                    // The on-time redraw has landed by the end plus the lead.
                    val target = PrayerHero.tickerTarget(hero, clock)
                    for (at in listOf(clock, end + lead)) {
                        shown(countDown, target, at).forEach { assertTrue("$hero from $clock reads $it at $at", it >= 0) }
                    }
                }
            }
        }
    }

    @Test
    fun `only the early redraw before each end wakes the phone`() {
        val ends = (days[1] + imsaks[1]).map { it.time.time }.toSet()
        val waking = mutableListOf<Long>()
        redraws().dropLast(1).forEach { at ->
            val armed = PrayerEdgeAlarm.edge(at, ticks(at), counting = true, exactAllowed = true) ?: return@forEach
            val wakes = PrayerEdgeAlarm.wakes(armed, PrayerHero.earlyEnds(rows(at), imsak(at), ticking = true))
            assertEquals("edge $armed armed at $at", armed + PrayerHero.EDGE_LEAD_MS in ends, wakes)
            if (wakes) waking += armed
        }
        // Each athan and Imsak, once: the openings and the on-time edges stay plain.
        assertEquals(ends.map { it - PrayerHero.EDGE_LEAD_MS }.sorted(), waking.filter { it < 2 * day }.sorted())
    }

    @Test
    fun `only an end inside the lead is drawn ahead`() {
        val end = 10_000_000L
        assertEquals(end, PrayerHero.drawnAt(end - PrayerHero.EDGE_LEAD_MS, listOf(end)))
        assertEquals(end - PrayerHero.EDGE_LEAD_MS - 1, PrayerHero.drawnAt(end - PrayerHero.EDGE_LEAD_MS - 1, listOf(end)))
        assertEquals(end, PrayerHero.drawnAt(end, listOf(end)))
        assertEquals(end - 1, PrayerHero.drawnAt(end - 1, emptyList()))
    }

    @Test
    fun `a stamp is kept only while it is ahead of the clock and inside the lead`() {
        val lead = PrayerHero.EDGE_LEAD_MS
        assertEquals(5_000L, WidgetRedraw.drawnAt(5_000L, 4_000L, lead))
        assertEquals(4_000L, WidgetRedraw.drawnAt(3_000L, 4_000L, lead))
        assertEquals(1_000L, WidgetRedraw.drawnAt(5_000L, 1_000L, lead))
        assertEquals(4_000L, WidgetRedraw.drawnAt(null, 4_000L, lead))
        assertEquals(4_000L, WidgetRedraw.drawnAt(5_000L, 4_000L))
    }
}
