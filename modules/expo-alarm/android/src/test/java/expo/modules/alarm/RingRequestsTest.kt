package expo.modules.alarm

import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class RingRequestsTest {

    private val fajr = RingStart.Clocks(elapsedMs = 1_000, awakeMs = 1_000, cpuMs = 100)
    private val custom = RingStart.Clocks(elapsedMs = 1_200, awakeMs = 1_200, cpuMs = 110)
    private val requests = RingRequests()

    // Two alarms due together can both be asked for before the first one rings.
    @Test
    fun eachAlarmTakesItsOwnRequest() {
        requests.mark("fajr", fajr)
        requests.mark("custom", custom)
        assertEquals(listOf(fajr, custom), listOf(requests.take("fajr"), requests.take("custom")))
    }

    @Test
    fun aRequestIsTakenOnce() {
        requests.mark("fajr", fajr)
        requests.take("fajr")
        assertNull(requests.take("fajr"))
    }
}
