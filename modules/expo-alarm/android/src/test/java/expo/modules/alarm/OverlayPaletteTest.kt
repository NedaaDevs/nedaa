package expo.modules.alarm

import org.junit.Assert.assertEquals
import org.junit.Test

class OverlayPaletteTest {

    // A Palette.ts hex (#RRGGBB or #RRGGBBAA) as Android #AARRGGBB.
    private fun argb(css: String): String {
        val digits = css.removePrefix("#").uppercase()
        return if (digits.length == 6) "#FF$digits" else "#${digits.substring(6)}${digits.substring(0, 6)}"
    }

    private fun brightnessOf(cell: String): OverlayBrightness = when (cell) {
        "light" -> OverlayBrightness.LIGHT
        "dark" -> OverlayBrightness.DARK
        else -> error("unknown brightness $cell")
    }

    @Test
    fun everyRoleMatchesItsJsToken() {
        val rows = sharedTable("overlay-palette.tsv")
        check(rows.isNotEmpty())
        for ((brightness, role, _, hex) in rows) {
            val palette = OverlayPalette.of(brightnessOf(brightness))
            assertEquals("$brightness $role", argb(hex), palette[OverlayRole.valueOf(role)])
        }
    }

    @Test
    fun theTableCoversEveryRoleInBothBrightnesses() {
        val rows = sharedTable("overlay-palette.tsv")
        for (brightness in OverlayBrightness.entries) {
            val named = rows.filter { brightnessOf(it[0]) == brightness }.map { OverlayRole.valueOf(it[1]) }
            assertEquals(brightness.name, OverlayRole.entries.toSet(), named.toSet())
            assertEquals(brightness.name, OverlayRole.entries.size, named.size)
        }
    }

    @Test
    fun theColourNamesReadTheChosenPalette() {
        OverlayTheme.use(OverlayBrightness.LIGHT)
        assertEquals(OverlayPalette.LIGHT[OverlayRole.TEXT], COLOR_TEXT)
        OverlayTheme.use(OverlayBrightness.DARK)
        assertEquals(OverlayPalette.DARK[OverlayRole.TEXT], COLOR_TEXT)
    }
}
