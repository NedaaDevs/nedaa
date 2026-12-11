package dev.nedaa.android.widgets.common

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

// A running session redraws only on a new stamp: every path writes and reads it.
class WidgetRedrawSourcesTest {
    private val widgets = File("src/main/java/dev/nedaa/android/widgets")
    private val bridge = File("../../modules/expo-widgets/android/src/main/java")

    private fun texts(dir: File): Map<String, String> {
        assertTrue("$dir exists", dir.isDirectory)
        return dir.walk().filter { it.extension == "kt" }.associate { it.path to it.readText() }
    }

    private val all by lazy { texts(widgets) + texts(bridge) }

    @Test
    fun `every widget composition reads the redraw stamp`() {
        val compositions = all.filterValues { "provideContent {" in it }
        assertEquals(WidgetPlacement.Family.entries.size, compositions.size)
        compositions.forEach { (name, text) ->
            assertTrue("$name reads the stamp", "redrawStamp()" in text)
            assertFalse("$name keeps an unread LocalState", "LocalState.current" in text)
        }
    }

    @Test
    fun `only WidgetRedraw asks Glance to redraw`() {
        all.forEach { (name, text) ->
            assertFalse("$name calls updateAll", ".updateAll(" in text)
            if (!name.endsWith("common/WidgetRedraw.kt")) assertFalse("$name calls update", ".update(" in text)
        }
    }

    @Test
    fun `every widget receiver redraws through its worker`() {
        val glance = all.filterValues { ": GlanceAppWidgetReceiver()" in it }.keys
        assertEquals(listOf("WidgetReceiver.kt"), glance.map { File(it).name })
        val base = all.getValue(glance.single())
        assertTrue("WidgetReceiver overrides onUpdate", "override fun onUpdate(" in base)
        // Each family's own receiver starts its worker there.
        val families = all.filterValues { ": WidgetReceiver()" in it && "override fun redraw(" in it }
        assertEquals(WidgetPlacement.Family.entries.size, families.size)
    }
}
