package dev.nedaa.android.widgets.common

import dev.nedaa.android.widgets.prayer.CountdownSwitch
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import java.util.Locale

// Settings > Widgets can draw the widgets in the app's language instead of the phone's.
class AppLanguageTest {

    private val english = Locale.ENGLISH
    private val arabic = Locale("ar")

    private fun snapshot(language: String?) = SnapshotConfig(false, "Asia/Riyadh", 0, language)

    @Test
    fun `off, or with no app language known, the widget asks for the phone's language`() {
        assertEquals(english, WidgetConfig.chosenLocale(english, "ar", useApp = false))
        assertEquals(english, WidgetConfig.chosenLocale(english, null, useApp = true))
        assertEquals(english, WidgetConfig.chosenLocale(english, "", useApp = true))
    }

    @Test
    fun `on, the widget asks for the app's language`() {
        assertEquals("ar", WidgetConfig.chosenLocale(english, "ar", useApp = true).language)
        assertEquals("en", WidgetConfig.chosenLocale(arabic, "en", useApp = true).language)
    }

    @Test
    fun `an Arabic app on an English phone draws Arabic, mirrored on the English launcher`() {
        val chosen = WidgetConfig.chosenLocale(english, "ar", useApp = true)
        val c = WidgetConfig.fromSnapshot(snapshot("ar"), chosen, launcherRtl = false)
        assertEquals("ar", c.locale.language)
        assertTrue(c.arabicNumerals)
        assertTrue(c.mirrored)
        assertEquals("رمضان", c.snapshotText("رمضان"))
    }

    // The marker as Android resolves it: the language's own values folder, else the default one.
    private fun marker(locale: Locale): String {
        val res = File("src/main/res")
        val file = File(res, "values-${locale.language}/widget_strings.xml").takeIf { it.exists() }
            ?: File(res, "values/widget_strings.xml")
        return Regex("""name="widget_strings_language">(\w+)<""").find(file.readText())!!.groupValues[1]
    }

    @Test
    fun `the gate reads the marker in the requested language, not the phone's`() {
        val asked = mutableListOf<Locale>()
        val c = WidgetConfig.resolve(snapshot("ar"), english, useApp = true, launcherRtl = false) {
            asked += it
            marker(it)
        }
        assertEquals(listOf("ar"), asked.map { it.language })
        assertEquals("ar", c.locale.language)
        assertTrue(c.mirrored)
    }

    @Test
    fun `off, the gate reads the phone's marker`() {
        val c = WidgetConfig.resolve(snapshot("ar"), english, useApp = false, launcherRtl = false, marker = ::marker)
        assertEquals(Locale.ENGLISH.language, c.locale.language)
    }

    @Test
    fun `an app language without widget strings stays English throughout`() {
        val c = WidgetConfig.resolve(snapshot("fr"), arabic, useApp = true, launcherRtl = true, marker = ::marker)
        assertEquals(Locale.ENGLISH, c.locale)
        assertFalse(c.arabicNumerals)
        assertTrue(c.mirrored)
    }

    // The block that opens at the first brace after [anchor], with whitespace
    // removed, so a change of indentation or line breaks does not matter.
    private fun block(source: String, anchor: String): String {
        val open = source.indexOf('{', source.indexOf(anchor).also { assertTrue(anchor, it >= 0) })
        var depth = 0
        val end = (open until source.length).first { i ->
            when (source[i]) {
                '{' -> depth++
                '}' -> depth--
            }
            depth == 0
        }
        return source.substring(open, end + 1).filterNot { it.isWhitespace() }
    }

    @Test
    fun `turning the switch redraws every widget family`() {
        val module = File("../../modules/expo-widgets/android/src/main/java/expo/modules/widgets/ExpoWidgetsModule.kt").readText()
        assertTrue(block(module, "AsyncFunction(\"setAppLanguageEnabled\")").contains("redrawAll(ctx)"))
        assertTrue(block(module, "fun redrawAll(").contains("broadcastUpdate(context,placedReceivers)"))
        WidgetPlacement.Family.entries.flatMap { it.receivers }.forEach { name ->
            assertTrue("$name is missing from ExpoWidgetsModule", module.contains("\"$name\""))
        }
    }

    @Test
    fun `with the languages differing the count does not tick`() {
        val c = WidgetConfig.fromSnapshot(snapshot("ar"), WidgetConfig.chosenLocale(english, "ar", true), launcherRtl = false)
        assertFalse(CountdownSwitch.on(true, english, '0', c.locale, c.arabicNumerals))
    }

    @Test
    fun `the app's widget module writes the key the widgets read`() {
        val module = File("../../modules/expo-widgets/android/src/main/java/expo/modules/widgets/ExpoWidgetsModule.kt").readText()
        val written = Regex("""KEY_APP_LANGUAGE = "(\w+)"""").find(module)?.groupValues?.get(1)
        assertEquals(WidgetConfig.KEY_APP_LANGUAGE, written)
    }
}
