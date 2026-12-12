package dev.nedaa.android.widgets.common

import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class WidgetRedrawTest {

    @Test
    fun `a failed stamp still draws, and one failure leaves the rest drawn`() = runBlocking {
        val drawn = mutableListOf<Int>()
        val failures = mutableListOf<Exception>()
        WidgetRedraw.each(
            listOf(1, 2, 3),
            stamp = { if (it == 1) error("stamp $it") },
            draw = { if (it == 2) error("draw $it") else drawn += it },
            failed = { failures += it },
        )
        assertEquals(listOf(1, 3), drawn)
        assertEquals(listOf("stamp 1", "draw 2"), failures.map { it.message })
    }

    @Test
    fun `a cancelled stamp stops before any other widget`() = cancels(stampFails = true)

    @Test
    fun `a cancelled draw stops before any other widget`() = cancels(stampFails = false)

    private fun cancels(stampFails: Boolean) = runBlocking {
        val touched = mutableListOf<String>()
        val failures = mutableListOf<Exception>()
        val thrown = runCatching {
            WidgetRedraw.each(
                listOf(1, 2),
                stamp = {
                    touched += "stamp $it"
                    if (stampFails && it == 1) throw CancellationException("stop")
                },
                draw = {
                    touched += "draw $it"
                    if (!stampFails && it == 1) throw CancellationException("stop")
                },
                failed = { failures += it },
            )
        }.exceptionOrNull()
        assertTrue("rethrows", thrown is CancellationException)
        assertEquals(if (stampFails) listOf("stamp 1") else listOf("stamp 1", "draw 1"), touched)
        assertEquals(emptyList<Exception>(), failures)
    }
}
