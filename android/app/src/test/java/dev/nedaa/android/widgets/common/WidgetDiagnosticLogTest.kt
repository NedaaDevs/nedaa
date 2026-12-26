package dev.nedaa.android.widgets.common

import dev.nedaa.android.widgets.data.PrayerDataService
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.rules.TemporaryFolder
import java.io.File
import java.util.concurrent.TimeUnit

class WidgetDiagnosticLogTest {
    @get:Rule
    val folder = TemporaryFolder()

    private fun logger(): WidgetDiagnosticLog = WidgetDiagnosticLog(File(folder.root, "test.log"))

    @Test
    fun `missing broken and old snapshots leave distinct lines`() {
        val log = logger()
        val file = File(folder.root, "snapshot.json")
        val emit: (WidgetDiagnosticEvent, Throwable?) -> Unit = { event, error ->
            log.record(event, error = error)
        }
        assertNull(WidgetSnapshot.read(file, emit))
        file.writeText("malformed")
        assertNull(WidgetSnapshot.read(file, emit))
        file.writeText("""{"version":1,"writtenAt":1000}""")
        val snapshot = WidgetSnapshot.read(file, emit)
        assertNotNull(snapshot)
        val age = TimeUnit.DAYS.toMillis(2)
        val logAge: (Long) -> Unit = { log.record(WidgetDiagnosticEvent.SNAPSHOT_OLD, durationMs = it) }
        assertFalse(PrayerDataService.reportOldSnapshot(snapshot, 1000, logAge))
        assertTrue(PrayerDataService.reportOldSnapshot(snapshot, 1000 + age, logAge))
        val rows = File(folder.root, "test.log").readLines()
        assertEquals(3, rows.size)
        assertTrue(rows[0].contains("widgets.snapshot_missing"))
        assertTrue(rows[1].contains("widgets.snapshot_broken"))
        assertTrue(rows[2].contains("widgets.snapshot_old durationMs=$age"))
    }

    @Test
    fun `throwing logger leaves snapshot reads usable`() {
        val file = File(folder.root, "snapshot.json")
        val brokenLogger: (WidgetDiagnosticEvent, Throwable?) -> Unit = { _, _ -> error("sink failed") }
        assertNull(WidgetSnapshot.read(file, brokenLogger))
        file.writeText("invalid")
        assertNull(WidgetSnapshot.read(file, brokenLogger))
        file.writeText("""{"version":1}""")
        assertNotNull(WidgetSnapshot.read(file, brokenLogger))
        file.writeText("""{"version":1,"writtenAt":1000}""")
        assertTrue(PrayerDataService.reportOldSnapshot(WidgetSnapshot.read(file, brokenLogger), TimeUnit.DAYS.toMillis(2)) {
            error("sink failed")
        })
    }

    @Test
    fun `masks addresses paths and digits and bounds the file`() {
        val log = logger()
        val examples = listOf(
            "read \"/private/my title.mp3\"" to "read '<path>",
            "read > /private/my title.mp3" to "read > <path>",
            "read 'C:\\private\\my title.mp3'" to "read '<path>",
            "read https://host.test/?city=Somewhere" to "read <url>",
            "read at 21.4225 and 39,8262" to "read at <num> and <num>",
            "read at \u0661\u066b\u0662" to "read at <num>",
            "read\u00a0the \u2003 file\n\tagain" to "read the file again",
        )
        examples.forEach { (input, expected) ->
            assertEquals(expected, WidgetDiagnosticLog.cleanMessage(input))
        }
        repeat(500) { log.record(WidgetDiagnosticEvent.EDGE_SCHEDULED, durationMs = it.toLong(), wake = true) }
        val file = File(folder.root, "test.log")
        assertTrue(file.length() in 1..WidgetDiagnosticLog.MAX_BYTES)
        assertTrue(file.readLines().last().endsWith("durationMs=499 wake=true"))
        assertFalse(file.readText().contains("durationMs=0 "))
    }
}
