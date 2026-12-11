package dev.nedaa.android.widgets.common

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

// A running session redraws only on a new stamp: every path writes and reads it.
class WidgetRedrawSourcesTest {
    private val sources = File("src/main/java/dev/nedaa/android/widgets")
    private val texts by lazy { sources.walk().filter { it.extension == "kt" }.associate { it.name to it.readText() } }

    @Test
    fun `every widget composition reads the redraw stamp`() {
        val widgets = texts.filterValues { "provideContent {" in it }
        assertEquals(5, widgets.size)
        widgets.forEach { (name, text) ->
            assertTrue("$name reads the stamp", "redrawStamp()" in text)
            assertFalse("$name keeps an unread LocalState", "LocalState.current" in text)
        }
    }

    @Test
    fun `no widget redraws around the stamp`() {
        texts.forEach { (name, text) -> assertFalse("$name calls updateAll", ".updateAll(" in text) }
    }
}
