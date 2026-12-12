package dev.nedaa.android.widgets.prayer

import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Test

// An edge redraw never throws out of its receiver and always finishes it.
class PrayerEdgeReceiverTest {
    private fun run(refreshFails: Boolean, fallbackFails: Boolean): List<String> {
        val steps = mutableListOf<String>()
        runBlocking {
            PrayerEdgeReceiver.redraw(
                refresh = { steps += "refresh"; if (refreshFails) error("refresh") },
                fallback = { steps += "fallback"; if (fallbackFails) error("fallback") },
                failed = { message, _ -> steps += message },
                finish = { steps += "finish" },
            )
        }
        return steps
    }

    @Test
    fun `a redraw that works needs no fallback`() {
        assertEquals(listOf("refresh", "finish"), run(refreshFails = false, fallbackFails = false))
    }

    @Test
    fun `a failed redraw runs the worker at once`() {
        assertEquals(
            listOf("refresh", "Edge redraw failed", "fallback", "finish"),
            run(refreshFails = true, fallbackFails = false),
        )
    }

    @Test
    fun `a failed fallback is logged and the receiver still finishes`() {
        assertEquals(
            listOf("refresh", "Edge redraw failed", "fallback", "Edge fallback failed", "finish"),
            run(refreshFails = true, fallbackFails = true),
        )
    }
}
