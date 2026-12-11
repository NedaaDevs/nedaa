package dev.nedaa.android.widgets.common

import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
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

    @Test(expected = CancellationException::class)
    fun `a cancelled redraw stops`() = runBlocking {
        WidgetRedraw.each(listOf(1), stamp = { throw CancellationException("stop") }, draw = {}, failed = {})
    }
}
