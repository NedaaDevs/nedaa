package dev.nedaa.android.widgets.common

import org.junit.Assert.assertEquals
import org.junit.Test
import java.util.Locale
import java.util.TimeZone

class WidgetConfigTest {
    private val timezone = TimeZone.getTimeZone("Asia/Riyadh")

    @Test
    fun `localizeNumber uses Arabic-Indic digits when enabled`() {
        val config = WidgetConfig(Locale.forLanguageTag("ar"), true, timezone, 0)

        assertEquals("١٢:٣٤", config.localizeNumber("12:34"))
    }

    @Test
    fun `localizeNumber restores Western digits when Arabic numerals are disabled`() {
        // An Arabic device formats times as ١٢:٣٤, so the Western-numerals
        // preference has to convert back rather than pass the value through.
        val config = WidgetConfig(Locale.forLanguageTag("ar"), false, timezone, 0)

        assertEquals("12:34", config.localizeNumber("١٢:٣٤"))
        assertEquals("12:34", config.localizeNumber("۱۲:۳۴"))
    }

    @Test
    fun `localizeNumber leaves separators and letters alone`() {
        val config = WidgetConfig(Locale.forLanguageTag("ar"), true, timezone, 0)

        assertEquals("رمضان · ٤٢", config.localizeNumber("رمضان · 42"))
    }

    @Test
    fun `a language matches through its legacy and its current code alike`() {
        // Android reports Indonesian as "in" and Hebrew as "iw"; the markers say "id" and "he".
        val pairs = listOf(
            Locale("in") to Locale.forLanguageTag("id"),
            Locale.forLanguageTag("id") to Locale("in"),
            Locale("iw") to Locale.forLanguageTag("he"),
            Locale.forLanguageTag("ar-SA") to Locale.forLanguageTag("ar"),
        )
        pairs.forEach { (phone, marker) -> assertEquals("$phone and $marker", true, WidgetConfig.sameLanguage(phone, marker)) }
        assertEquals(false, WidgetConfig.sameLanguage(Locale.forLanguageTag("ur"), Locale.forLanguageTag("ar")))
    }

    @Test
    fun `localeChange asks for the widget's locale unless resources already resolve in it`() {
        val enUs = Locale.forLanguageTag("en-US")
        val en = Locale.forLanguageTag("en")
        val ar = Locale.forLanguageTag("ar")
        val cases = listOf(
            Triple(enUs, enUs, null),
            Triple(ar, enUs, enUs),
            Triple(enUs, ar, ar),
            Triple(en, enUs, enUs),
            Triple(enUs, en, en),
            Triple(null, enUs, enUs),
        )
        cases.forEach { (current, widget, expected) ->
            assertEquals("$current to $widget", expected, WidgetConfig.localeChange(current, widget))
        }
    }
}
