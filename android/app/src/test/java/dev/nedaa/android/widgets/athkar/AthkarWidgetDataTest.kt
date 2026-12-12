package dev.nedaa.android.widgets.athkar

import dev.nedaa.android.widgets.common.ATHKAR_SESSION_EVENING
import dev.nedaa.android.widgets.prayer.SkyPhase
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class AthkarWidgetDataTest {

    private fun data(done: Int, total: Int, streak: Int = 0, finished: Boolean = false) =
        AthkarWidgetData(
            ATHKAR_SESSION_EVENING, done, total, morningDone = false, streak = streak, phase = SkyPhase.ASR,
            finished = finished,
        )

    @Test
    fun `progress is the share of the session done`() {
        assertEquals(0.375f, data(9, 24).fraction, 0.0001f)
        assertEquals(0f, data(0, 0).fraction, 0f)
    }

    @Test
    fun `the streak shows from two days on`() {
        assertFalse(data(1, 24, streak = 1).showsStreak)
        assertTrue(data(1, 24, streak = 2).showsStreak)
    }

    @Test
    fun `a finish kept through a reset draws full whatever its counts`() {
        val kept = data(0, 24, finished = true)
        assertTrue(kept.started)
        assertEquals(24, kept.shownDone)
        assertEquals(1f, kept.fraction, 0f)
    }

    @Test
    fun `a finish with no items is started, with no count to show`() {
        val empty = data(0, 0, finished = true)
        assertTrue(empty.started)
        assertFalse(empty.hasCount)
        assertEquals(1f, empty.fraction, 0f)
    }

    @Test
    fun `an unfinished session draws its counts and a fresh one is not started`() {
        val partway = data(9, 24)
        assertTrue(partway.started)
        assertEquals(9, partway.shownDone)
        assertTrue(partway.hasCount)
        assertFalse(data(0, 24).started)
    }
}
