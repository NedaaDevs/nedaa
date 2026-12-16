package expo.modules.alarm

import org.junit.Assert.assertEquals
import org.junit.Test

class RingStartTest {

    private val requested = RingStart.Clocks(elapsedMs = 100_000, awakeMs = 80_000, cpuMs = 5_000)

    // Awake with little CPU time: the process did not run.
    @Test
    fun aFrozenProcessShowsALongAwakeGapWithLittleCpu() {
        val ringing = RingStart.Clocks(elapsedMs = 115_000, awakeMs = 95_000, cpuMs = 5_040)
        assertEquals("start took=15000ms awake=15000ms cpu=40ms", RingStart.describe(requested, ringing))
    }

    @Test
    fun aSleepingDeviceShowsLessAwakeTimeThanTheGap() {
        val ringing = RingStart.Clocks(elapsedMs = 115_000, awakeMs = 80_200, cpuMs = 5_040)
        assertEquals("start took=15000ms awake=200ms cpu=40ms", RingStart.describe(requested, ringing))
    }

    // A redelivery after a kill has no request in this process.
    @Test
    fun aStartWithNoRequestIsARestart() {
        assertEquals("start=restarted", RingStart.describe(null, requested))
    }
}
