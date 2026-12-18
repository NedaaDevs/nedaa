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

    private fun edge(now: Long) = PrayerEdgeAlarm.edge(now, ticks, armed = true)

    @Test
    fun `an alarm refusal still cancels when the logger throws`() {
        var cancelled = false
        assertFalse(PrayerEdgeAlarm.arm(10L, { throw SecurityException() }, { _, _ ->
            error("sink failed")
        }) { cancelled = true })
        assertTrue(cancelled)
        PrayerEdgeAlarm.guarded({ _, _ -> error("sink failed") }) { error("schedule failed") }
    }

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
        assertNull(PrayerEdgeAlarm.edge(now, PrayerHero.redraws(dhuhr, asr, ticking = false), armed = true))
        assertNull(PrayerEdgeAlarm.edge(now, ticks, armed = false))
        assertNull(edge(asr.time.time + 31 * minute))
    }

    @Test
    fun `without exact alarms nothing is armed and the worker's chain still redraws at the edge`() {
        val now = dhuhr.time.time + 5 * minute
        assertFalse(PrayerEdgeAlarm.armed(listOf(1), { emptyList() }, exactAllowed = false))
        assertNull(PrayerEdgeAlarm.edge(now, ticks, armed = false))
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
    fun `the edges are armed by placed counting widgets and exact alarms, and nothing else`() {
        val sizes = mapOf(1 to listOf(250f to 60f), 2 to listOf(110f to 172f))
        fun armed(ids: List<Int>, exact: Boolean = true) = PrayerEdgeAlarm.armed(ids, { sizes.getValue(it) }, exact)
        assertFalse(armed(emptyList()))
        assertFalse(armed(listOf(1)))
        assertTrue(armed(listOf(1, 2)))
        assertFalse(armed(listOf(2), exact = false))
        // Removing the counting widget disarms them again.
        assertFalse(armed(listOf(1)))
    }

    @Test
    fun `the receiver is declared and not exported`() {
        val manifest = File("src/main/AndroidManifest.xml").readText()
        val tag = Regex("""<receiver\b[^>]*\.widgets\.prayer\.PrayerEdgeReceiver"[^>]*>""").find(manifest)?.value
        assertTrue("PrayerEdgeReceiver is not in the manifest", tag != null)
        assertTrue(tag!!.contains("""android:exported="false""""))
    }
}
