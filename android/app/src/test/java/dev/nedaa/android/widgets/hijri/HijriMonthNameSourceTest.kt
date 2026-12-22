package dev.nedaa.android.widgets.hijri

import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File

// android.icu is a stub in JVM unit tests, so this reads the source instead.
// Gradle runs unit tests from the app module; paths are relative to it.
class HijriMonthNameSourceTest {
    private val source = File("src/main/java/dev/nedaa/android/widgets/hijri/HijriDateWidget.kt")
        .readLines()
        .filterNot { it.trimStart().startsWith("//") }
        .joinToString("\n")

    @Test
    fun `month names are loaded by the Islamic calendar`() {
        assertTrue("DateFormatSymbols(calendar, locale)" in source)
        // The name is the calendar's own month, not a fixed index.
        assertTrue(
            ".getMonths(DateFormatSymbols.FORMAT, DateFormatSymbols.WIDE)[calendar.get(IslamicCalendar.MONTH)]" in source
        )
        // The helper's declaration and both labels.
        assertEquals(3, Regex("""hijriMonthName\(calendar""").findAll(source).count())
    }

    @Test
    fun `no month-only pattern formatter names a Hijri month`() {
        assertFalse("getPatternInstance(" in source)
        assertFalse("\"MMMM\"" in source)
    }
}
