package expo.modules.alarm

import org.junit.Assert.assertEquals
import org.junit.Test

class RingingCardTest {

    @Test
    fun aPhoneCardTakesTheRoomItIsGiven() {
        // A 393 dp phone at density 3, less the 24 dp sides.
        assertEquals(1035, RingingCard.widthPx(availablePx = 1035, density = 3f))
    }

    @Test
    fun aWideCardStopsAtTheColumnWidth() {
        // An unfolded or turned 841 dp window at density 2.625.
        assertEquals(1102, RingingCard.widthPx(availablePx = 2082, density = 2.625f))
    }

    @Test
    fun theCapFollowsTheDensity() {
        assertEquals(420, RingingCard.widthPx(availablePx = 1232, density = 1f))
        assertEquals(840, RingingCard.widthPx(availablePx = 2464, density = 2f))
    }

    @Test
    fun theCardMatchesTheJsColumn() {
        // src/constants/AlarmRinging.ts RINGING_MAX_WIDTH.
        assertEquals(420, RingingCard.MAX_WIDTH_DP)
    }
}
