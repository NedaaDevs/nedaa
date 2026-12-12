package dev.nedaa.android.widgets.data

import org.junit.Assert.assertEquals
import org.junit.Test

class LastAtTest {
    @Test
    fun `computes once per instant, a null answer included`() {
        val asked = mutableListOf<Long>()
        val last = LastAt<String?> { asked += it; if (it == 2L) null else "at $it" }
        assertEquals("at 1", last(1))
        assertEquals("at 1", last(1))
        assertEquals(null, last(2))
        assertEquals(null, last(2))
        assertEquals("at 1", last(1))
        assertEquals(listOf(1L, 2L, 1L), asked)
    }
}
