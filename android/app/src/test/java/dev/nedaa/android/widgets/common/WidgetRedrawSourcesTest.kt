package dev.nedaa.android.widgets.common

import dev.nedaa.android.widgets.common.WidgetPlacement.Family
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

// A running session redraws only on a new stamp: every path writes and reads it.
class WidgetRedrawSourcesTest {
    private val root = generateSequence(File(System.getProperty("user.dir")).absoluteFile) { it.parentFile }
        .first { File(it, "android/app").isDirectory && File(it, "modules/expo-widgets").isDirectory }
    private val widgets = File(root, "android/app/src/main/java/dev/nedaa/android/widgets")
    private val bridge = File(root, "modules/expo-widgets/android/src/main/java")

    // Each family's composition, and the worker its receiver redraws through.
    private val families = mapOf(
        Family.PRAYER to ("prayer/PrayerTimesWidget.kt" to "PrayerTimesWorker"),
        Family.ATHKAR to ("athkar/AthkarWidget.kt" to "AthkarWorker"),
        Family.QADA to ("qada/QadaWidget.kt" to "QadaWorker"),
        Family.SUHOOR_IFTAR to ("ramadan/SuhoorIftarWidget.kt" to "SuhoorIftarWorker"),
        Family.HIJRI_DATE to ("hijri/HijriDateWidget.kt" to "HijriDateWorker"),
        Family.PLACES to ("places/PlacesWidget.kt" to "PlacesWorker"),
    )

    private fun texts(dir: File): Map<String, String> {
        assertTrue("$dir exists", dir.isDirectory)
        return dir.walk().filter { it.extension == "kt" }
            .associate { it.relativeTo(dir).invariantSeparatorsPath to it.readText() }
    }

    private val all by lazy { texts(widgets) + texts(bridge) }

    @Test
    fun `every widget composition reads the redraw stamp`() {
        assertEquals(Family.entries.toSet(), families.keys)
        val compositions = all.filterValues { "provideContent {" in it }.keys
        assertEquals(families.values.map { it.first }.toSet(), compositions)
        compositions.forEach { assertTrue("$it reads the stamp", "redrawStamp()" in all.getValue(it)) }
    }

    @Test
    fun `only the heartbeat reads LocalState`() {
        all.forEach { (name, text) ->
            if (name != "common/WidgetHeartbeat.kt") assertFalse("$name reads LocalState", "LocalState.current" in text)
        }
    }

    @Test
    fun `only WidgetRedraw asks Glance to redraw`() {
        all.forEach { (name, text) ->
            assertFalse("$name calls updateAll", ".updateAll(" in text)
            if (name != "common/WidgetRedraw.kt") assertFalse("$name calls update", ".update(" in text)
        }
    }

    @Test
    fun `every widget receiver redraws through its worker`() {
        val glance = all.filterValues { ": GlanceAppWidgetReceiver()" in it }.keys
        assertEquals(setOf("common/WidgetReceiver.kt"), glance)
        assertTrue("WidgetReceiver overrides onUpdate", "override fun onUpdate(" in all.getValue(glance.single()))
        val redraws = all.values.flatMap { text ->
            Regex("""override fun redraw\(context: Context\) = (\w+)\.scheduleUpdate\(""")
                .findAll(text).map { it.groupValues[1] }.toList()
        }
        assertEquals(families.values.map { it.second }.sorted(), redraws.sorted())
    }
}
