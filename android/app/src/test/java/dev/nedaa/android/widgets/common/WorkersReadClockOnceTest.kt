package dev.nedaa.android.widgets.common

import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

// Gradle runs unit tests from the app module; paths are relative to it.
class WorkersReadClockOnceTest {
    private val sources = File("src/main/java/dev/nedaa/android/widgets")

    /** Every file that declares a WorkManager worker. */
    private val workers: Map<String, String> by lazy {
        sources.walk().filter { it.extension == "kt" }
            .map { it.name to it.readText() }
            .filter { (_, text) -> Regex(""":\s*CoroutineWorker\(""").containsMatchIn(text) }
            .toMap()
    }

    @Test
    fun `the six widget workers are found`() {
        assertEquals(
            setOf(
                "AthkarWorker.kt", "HijriDateWidget.kt", "PlacesWidget.kt", "PrayerTimesWorker.kt", "QadaWorker.kt",
                "SuhoorIftarWidget.kt",
            ),
            workers.keys,
        )
    }

    @Test
    fun `a worker schedules from the one clock read taken before its redraw`() {
        workers.forEach { (name, text) ->
            val worker = text.substring(text.indexOf("CoroutineWorker("))
            assertTrue("$name redraws through redrawThenWait", "redrawThenWait(System::currentTimeMillis" in worker)
            assertEquals("$name reads the clock itself", 0, Regex("""currentTimeMillis\(\)""").findAll(worker).count())
        }
    }
}
