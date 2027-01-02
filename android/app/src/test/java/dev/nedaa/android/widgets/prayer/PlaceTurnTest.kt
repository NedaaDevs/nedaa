package dev.nedaa.android.widgets.prayer

import dev.nedaa.android.widgets.common.SnapshotPlace
import dev.nedaa.android.widgets.common.SnapshotPrayerTimes
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.TimeZone

class PlaceTurnTest {
    private val now = 1_788_700_000_000L
    private val cairo = place("cairo", "Africa/Cairo")
    private val london = place("london", "Europe/London")
    private val places = listOf(cairo, london)

    private fun place(id: String, zone: String) = SnapshotPlace(id, id, SnapshotPrayerTimes(zone, emptyList()))

    @Test
    fun `the arrows go round the user's own place and the saved ones`() {
        assertEquals(cairo, PlaceTurn.next(places, null, 1))
        assertEquals(london, PlaceTurn.next(places, cairo, 1))
        assertNull(PlaceTurn.next(places, london, 1))
        assertEquals(london, PlaceTurn.next(places, null, -1))
        assertNull(PlaceTurn.next(places, cairo, -1))
    }

    @Test
    fun `without saved places the arrows stay on the user's own`() {
        assertNull(PlaceTurn.next(emptyList(), null, 1))
        // The place on show was removed in the app since.
        assertNull(PlaceTurn.next(emptyList(), cairo, 1))
    }

    @Test
    fun `a turn lasts an hour, then the user's own place is back`() {
        val until = now + PlaceTurn.LASTS_MS
        assertEquals(PlaceTurn.Turn(london, until), PlaceTurn.pick(places, "london", until, now))
        assertEquals(london, PlaceTurn.pick(places, "london", until, until - 1)?.place)
        assertNull(PlaceTurn.pick(places, "london", until, until))
    }

    @Test
    fun `a removed place, none, or a clock set back shows the user's own`() {
        val until = now + PlaceTurn.LASTS_MS
        assertNull(PlaceTurn.pick(listOf(cairo), "london", until, now))
        assertNull(PlaceTurn.pick(places, null, until, now))
        assertNull(PlaceTurn.pick(places, "london", until, now - 1))
    }

    @Test
    fun `a place with the phone's own time needs no second clock`() {
        val phone = TimeZone.getTimeZone("Asia/Kuala_Lumpur")
        val at = 1_798_956_000_000L
        assertTrue(YourClock.sameTime(at, TimeZone.getTimeZone("Asia/Singapore"), phone))
        assertFalse(YourClock.sameTime(at, TimeZone.getTimeZone("Europe/London"), phone))
    }
}
