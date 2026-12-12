package dev.nedaa.android.widgets.common

import org.junit.Assert.assertEquals
import org.junit.Test
import java.util.Locale

// The widget's language and the launcher's direction read one phone language.
class PhoneLocaleTest {
    private val english = Locale.ENGLISH
    private val arabic = Locale("ar")

    // sdk, LocaleManager's locale, system resources' locale: the phone language
    private val cases = listOf(
        Triple(32, null, arabic) to arabic,
        Triple(32, english, arabic) to arabic,
        Triple(33, english, arabic) to english,
        Triple(34, arabic, english) to arabic,
        Triple(33, null, arabic) to arabic,
    )

    @Test
    fun `the phone language skips a per-app language on API 33 and up`() {
        for ((input, expected) in cases) {
            val (sdk, system, resources) = input
            assertEquals("$input", expected, WidgetConfig.phoneLocale(sdk, system, resources))
        }
    }

    @Test
    fun `the launcher direction follows the same phone language`() {
        for ((input, expected) in cases) {
            val (sdk, system, resources) = input
            val rtl = WidgetConfig.launcherRtl(sdk, system, WidgetConfig.isRtl(resources))
            assertEquals("$input", WidgetConfig.isRtl(expected), rtl)
        }
    }

    @Test
    fun `with the switch off an English phone draws an English widget over an Arabic app`() {
        val phone = WidgetConfig.phoneLocale(33, english, arabic)
        assertEquals("en", WidgetConfig.chosenLocale(phone, "ar", useApp = false).language)
        assertEquals("ar", WidgetConfig.chosenLocale(phone, "ar", useApp = true).language)
    }
}
