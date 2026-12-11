package dev.nedaa.android.widgets.athkar

import dev.nedaa.android.widgets.common.ATHKAR_SESSION_EVENING
import dev.nedaa.android.widgets.prayer.SkyPhase
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class AthkarWidgetDataTest {

    private fun data(done: Int, total: Int, streak: Int = 0) =
        AthkarWidgetData(ATHKAR_SESSION_EVENING, done, total, morningDone = false, streak = streak, phase = SkyPhase.ASR)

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
}
