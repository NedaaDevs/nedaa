package dev.nedaa.android.widgets.common

import androidx.glance.layout.Alignment
import androidx.glance.text.TextAlign
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.Locale

// A phone in English with the app in Arabic: every widget resolves through here.
class WidgetLanguageTest {
    private val english = Locale.ENGLISH

    private fun snapshot(language: String? = "ar") =
        SnapshotConfig(false, "Asia/Riyadh", 0, language)

    @Test
    fun `the phone language leads and Arabic snapshot text is refused`() {
        val c = WidgetConfig.fromSnapshot(snapshot(), english, launcherRtl = false)
        assertEquals("en", c.locale.language)
        assertFalse(c.mirrored)
        assertFalse(c.arabicNumerals)
        assertNull(c.snapshotText("رمضان"))
    }

    @Test
    fun `an Arabic phone with an Arabic launcher is not mirrored`() {
        val c = WidgetConfig.fromSnapshot(snapshot(), Locale("ar"), launcherRtl = true)
        assertTrue(c.rtl)
        assertFalse(c.mirrored)
    }

    @Test
    fun `a per-app Arabic language on an English launcher is mirrored`() {
        val c = WidgetConfig.fromSnapshot(snapshot(), Locale("ar"), launcherRtl = false)
        assertTrue(c.mirrored)
    }

    @Test
    fun `a snapshot with no language refuses its text`() {
        val c = WidgetConfig.fromSnapshot(snapshot(language = null), english, launcherRtl = false)
        assertNull(c.snapshotText("Ramadan"))
    }

    @Test
    fun `mirrored rows lay their cells out reversed`() {
        assertEquals(listOf("time", "name"), listOf("name", "time").inLayoutOrder(mirrored = true))
        assertEquals(listOf("name", "time"), listOf("name", "time").inLayoutOrder(mirrored = false))
    }

    @Test
    fun `mirrored columns swap start and end only`() {
        assertEquals(Alignment.End, Alignment.Start.readingOrder(mirrored = true))
        assertEquals(Alignment.Start, Alignment.End.readingOrder(mirrored = true))
        assertEquals(Alignment.CenterHorizontally, Alignment.CenterHorizontally.readingOrder(mirrored = true))
        assertEquals(Alignment.Start, Alignment.Start.readingOrder(mirrored = false))
    }

    @Test
    fun `per-app Arabic on an English phone lays out left to right`() {
        // In-process system resources report RTL here; the launcher is English.
        assertFalse(WidgetConfig.launcherRtl(33, english, systemResourcesRtl = true))
        assertTrue(WidgetConfig.launcherRtl(33, Locale("ar"), systemResourcesRtl = false))
    }

    @Test
    fun `before API 33 the launcher direction comes from system resources`() {
        assertTrue(WidgetConfig.launcherRtl(32, english, systemResourcesRtl = true))
        assertFalse(WidgetConfig.launcherRtl(33, null, systemResourcesRtl = false))
    }

    @Test
    fun `mirrored text swaps start and end only`() {
        assertEquals(TextAlign.End, TextAlign.Start.readingOrder(mirrored = true))
        assertEquals(TextAlign.Start, TextAlign.End.readingOrder(mirrored = true))
        assertEquals(TextAlign.Center, TextAlign.Center.readingOrder(mirrored = true))
        assertEquals(TextAlign.Start, TextAlign.Start.readingOrder(mirrored = false))
    }

    @Test
    fun `a phone language with missing widget strings shows the whole widget in English`() {
        val c = WidgetConfig.fromSnapshot(snapshot("ur"), Locale("ur"), launcherRtl = true, stringsComplete = false)
        assertEquals("en", c.locale.language)
        assertFalse(c.rtl)
        assertFalse(c.arabicNumerals)
        // English rows on a right-to-left launcher are laid out reversed to read left to right.
        assertTrue(c.mirrored)
        assertNull(c.snapshotText("رمضان"))
    }

    @Test
    fun `a phone language with every widget string keeps its own language`() {
        val c = WidgetConfig.fromSnapshot(snapshot("ur"), Locale("ur"), launcherRtl = true, stringsComplete = true)
        assertEquals("ur", c.locale.language)
        assertTrue(c.rtl)
        assertFalse(c.mirrored)
        assertEquals("رمضان", c.snapshotText("رمضان"))
    }
}
