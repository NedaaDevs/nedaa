package dev.nedaa.android.widgets.prayer

import dev.nedaa.android.widgets.common.WidgetBoundaries
import dev.nedaa.android.widgets.data.PrayerData
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import java.util.Date
import java.util.TimeZone

class PrayerEdgeAlarmTest {

    private val minute = 60_000L
    private val dhuhr = PrayerData(PrayerData.DHUHR, Date(1_000 * minute))
    private val asr = PrayerData(PrayerData.ASR, Date(1_200 * minute))
    private val ticks = PrayerHero.redraws(dhuhr, asr, ticking = true)

    private fun edge(now: Long) = PrayerEdgeAlarm.edge(now, ticks, counting = true, exactAllowed = true)

    @Test
    fun `woken exactly at a tick, it arms the next one, never the same`() {
        val sorted = ticks.sorted()
        sorted.forEachIndexed { i, tick ->
            assertEquals("at tick $i", sorted.getOrNull(i + 1), edge(tick))
        }
    }

    @Test
    fun `it arms each edge in turn, the athan included`() {
        assertEquals(dhuhr.time.time + 30 * minute, edge(dhuhr.time.time + 5 * minute))
        assertEquals(asr.time.time - 60 * minute + 1_000, edge(dhuhr.time.time + 30 * minute))
        // Inside the countdown the athan is armed early, then on time.
        assertEquals(asr.time.time - PrayerHero.EDGE_LEAD_MS, edge(asr.time.time - 30 * minute))
        assertEquals(asr.time.time, edge(asr.time.time - PrayerHero.EDGE_LEAD_MS))
        assertEquals(asr.time.time + 30 * minute, edge(asr.time.time))
    }

    @Test
    fun `nothing is armed with the count off, no counting widget placed, or no edge ahead`() {
        val now = dhuhr.time.time + 5 * minute
        assertNull(PrayerEdgeAlarm.edge(now, PrayerHero.redraws(dhuhr, asr, ticking = false), counting = true, exactAllowed = true))
        assertNull(PrayerEdgeAlarm.edge(now, ticks, counting = false, exactAllowed = true))
        assertNull(edge(asr.time.time + 31 * minute))
    }

    @Test
    fun `without exact alarms nothing is armed and the worker's chain still redraws at the edge`() {
        val now = dhuhr.time.time + 5 * minute
        assertNull(PrayerEdgeAlarm.edge(now, ticks, counting = true, exactAllowed = false))
        val redraw = WidgetBoundaries.nextPrayerRedraw(now, asr.time.time, ticks, TimeZone.getTimeZone("UTC"))
        assertEquals(dhuhr.time.time + 30 * minute, redraw)
    }

    @Test
    fun `the early edge before the athan wakes, the opening and the athan itself do not`() {
        val wakeAt = listOf(asr.time.time - PrayerHero.EDGE_LEAD_MS)
        assertTrue(PrayerEdgeAlarm.wakes(asr.time.time - PrayerHero.EDGE_LEAD_MS, wakeAt))
        assertFalse(PrayerEdgeAlarm.wakes(asr.time.time - 60 * minute + 1_000, wakeAt))
        assertFalse(PrayerEdgeAlarm.wakes(asr.time.time, wakeAt))
        assertFalse(PrayerEdgeAlarm.wakes(asr.time.time + 30 * minute, wakeAt))
    }

    @Test
    fun `an armed edge is set once and nothing is cancelled`() {
        val set = mutableListOf<Long>()
        var cancelled = false
        assertTrue(PrayerEdgeAlarm.arm(asr.time.time, { set += it }) { cancelled = true })
        assertEquals(listOf(asr.time.time), set)
        assertFalse(cancelled)
    }

    @Test
    fun `a refused alarm, withdrawn permission or the 500 limit, is cancelled and not thrown`() {
        listOf(SecurityException("withdrawn"), IllegalStateException("500 alarms")).forEach { refusal ->
            var cancelled = false
            val logged = mutableListOf<Throwable>()
            assertFalse(PrayerEdgeAlarm.arm(asr.time.time, { throw refusal }, { _, e -> logged += e }) { cancelled = true })
            assertTrue(cancelled)
            assertEquals(listOf<Throwable>(refusal), logged)
        }
    }

    @Test
    fun `a failing sync never reaches the worker, so its chain is still scheduled`() {
        // Returns normally: the worker's next line, scheduleUpdate, runs.
        val failure = IllegalStateException("anything")
        val logged = mutableListOf<Throwable>()
        PrayerEdgeAlarm.guarded({ _, e -> logged += e }) { throw failure }
        assertEquals(listOf<Throwable>(failure), logged)
    }

    @Test
    fun `only a widget at a size that shows the count gets the alarm`() {
        // 2x1 and 4x1 in both orientations show the time only.
        assertFalse(PrayerEdgeAlarm.counts(listOf(110f to 60f, 250f to 60f)))
        assertFalse(PrayerEdgeAlarm.counts(listOf(250f to 80f)))
        // A 2x2, or a row that a rotation turns into one.
        assertTrue(PrayerEdgeAlarm.counts(listOf(100f to 172f)))
        assertTrue(PrayerEdgeAlarm.counts(listOf(250f to 80f, 100f to 172f)))
        // No sizes from the launcher: keep the alarm.
        assertTrue(PrayerEdgeAlarm.counts(emptyList()))
    }

    @Test
    fun `the launcher's listed sizes win, else portrait and landscape from the bounds`() {
        val listed = listOf(110f to 60f, 250f to 180f)
        assertEquals(listed, PrayerEdgeAlarm.sizesOf(listed, 100, 300, 50, 200))
        // Portrait is the narrow, tall one; landscape the wide, short one.
        assertEquals(
            listOf(100f to 200f, 300f to 50f),
            PrayerEdgeAlarm.sizesOf(null, minWidth = 100, maxWidth = 300, minHeight = 50, maxHeight = 200),
        )
        assertEquals(listOf(100f to 200f, 300f to 50f), PrayerEdgeAlarm.sizesOf(emptyList(), 100, 300, 50, 200))
        // Not reported yet: no sizes, which counts as counting.
        assertEquals(emptyList<Pair<Float, Float>>(), PrayerEdgeAlarm.sizesOf(null, 0, 0, 0, 0))
    }

    @Test
    fun `the alarm is wanted while any placed prayer widget shows the count`() {
        val sizes = mapOf(
            1 to listOf(250f to 60f),
            2 to listOf(110f to 172f),
            3 to emptyList(),
        )
        assertFalse(PrayerEdgeAlarm.countingPlaced(emptyList()) { sizes.getValue(it) })
        assertFalse(PrayerEdgeAlarm.countingPlaced(listOf(1)) { sizes.getValue(it) })
        assertTrue(PrayerEdgeAlarm.countingPlaced(listOf(1, 2)) { sizes.getValue(it) })
        assertTrue(PrayerEdgeAlarm.countingPlaced(listOf(3)) { sizes.getValue(it) })
    }

    @Test
    fun `edges are armed only with a counting widget and exact alarms allowed`() {
        assertTrue(PrayerEdgeAlarm.armed(counting = true, exactAllowed = true))
        assertFalse(PrayerEdgeAlarm.armed(counting = false, exactAllowed = true))
        assertFalse(PrayerEdgeAlarm.armed(counting = true, exactAllowed = false))
    }

    @Test
    fun `only a placed counting widget arms the edges, whatever the shade card shows`() {
        val now = dhuhr.time.time + 5 * minute
        val sizes = mapOf(1 to listOf(110f to 172f))
        // The shade card is no input: these are the inputs sync and armsEdges read.
        fun armedWith(ids: List<Int>): Pair<Long?, Boolean> {
            val counting = PrayerEdgeAlarm.countingPlaced(ids) { sizes.getValue(it) }
            return PrayerEdgeAlarm.edge(now, ticks, counting, exactAllowed = true) to
                PrayerEdgeAlarm.armed(counting, exactAllowed = true)
        }
        assertEquals(null to false, armedWith(emptyList()))
        assertEquals(dhuhr.time.time + 30 * minute to true, armedWith(listOf(1)))
        // The last widget removed: nothing to arm, so sync cancels.
        assertEquals(null to false, armedWith(emptyList()))
    }

    @Test
    fun `the receiver is declared and not exported`() {
        val manifest = File("src/main/AndroidManifest.xml").readText()
        val tag = Regex("""<receiver\b[^>]*\.widgets\.prayer\.PrayerEdgeReceiver"[^>]*>""").find(manifest)?.value
        assertTrue("PrayerEdgeReceiver is not in the manifest", tag != null)
        assertTrue(tag!!.contains("""android:exported="false""""))
    }
}
