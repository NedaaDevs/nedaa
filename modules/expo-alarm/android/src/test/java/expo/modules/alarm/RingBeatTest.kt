package expo.modules.alarm

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class RingBeatTest {

    private val lines = mutableListOf<String>()
    private var clocks = RingStart.Clocks(elapsedMs = 0, awakeMs = 0, cpuMs = 0)
    private var scheduled: Runnable? = null
    private val beat = RingBeat(
        now = { clocks },
        post = { task, _ -> scheduled = task },
        cancel = { task -> if (scheduled === task) scheduled = null },
        log = { lines += it },
    )

    private fun pass(elapsedMs: Long, cpuMs: Long) {
        clocks = RingStart.Clocks(clocks.elapsedMs + elapsedMs, clocks.awakeMs + elapsedMs, clocks.cpuMs + cpuMs)
        val task = scheduled
        scheduled = null
        task?.run()
    }

    // Each line covers the time since the line before it.
    @Test
    fun aStallShowsInTheBeatThatFollowsIt() {
        beat.start("fajr")
        pass(elapsedMs = 30_000, cpuMs = 600)
        pass(elapsedMs = 250_000, cpuMs = 20)
        assertEquals(
            listOf(
                "Still ringing: id=fajr took=30000ms awake=30000ms cpu=600ms",
                "Still ringing: id=fajr took=250000ms awake=250000ms cpu=20ms",
            ),
            lines,
        )
    }

    @Test
    fun aStoppedRingLogsNothingMore() {
        beat.start("fajr")
        beat.stop()
        assertNull(scheduled)
        pass(elapsedMs = 30_000, cpuMs = 600)
        assertEquals(emptyList<String>(), lines)
    }

    @Test
    fun anUnansweredRingStopsLoggingAtTheLimit() {
        beat.start("fajr")
        repeat(RingBeat.MAX_BEATS + 5) { pass(elapsedMs = 30_000, cpuMs = 600) }
        assertEquals(RingBeat.MAX_BEATS, lines.size)
        assertNull(scheduled)
    }

    @Test
    fun aNewRingStartsItsOwnCount() {
        beat.start("fajr")
        repeat(RingBeat.MAX_BEATS) { pass(elapsedMs = 30_000, cpuMs = 600) }
        beat.start("dhuhr")
        pass(elapsedMs = 30_000, cpuMs = 600)
        assertEquals("Still ringing: id=dhuhr took=30000ms awake=30000ms cpu=600ms", lines.last())
    }
}
