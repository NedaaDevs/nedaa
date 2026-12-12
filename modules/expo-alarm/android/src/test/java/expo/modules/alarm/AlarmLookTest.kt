package expo.modules.alarm

import org.junit.Assert.assertEquals
import org.junit.Test

class AlarmLookTest {

    // The stored days run from 0 to 100, lit from 10 to 20.
    private fun lookOf(mode: String) = AlarmLook.Look(mode, from = 0, until = 100, light = listOf(10L until 20L))

    private fun momentOf(phase: String): Long = when (phase) {
        "light" -> 15
        "dark" -> 50
        FIXTURE_NONE -> 200
        else -> error("unknown phase $phase")
    }

    @Test
    fun everyModeResolvesAsJsIsDarkMode() {
        val rows = sharedTable("overlay-look.tsv")
        check(rows.isNotEmpty())
        for ((mode, phone, phase, dark) in rows) {
            val shown = AlarmLook.isDark(lookOf(mode), momentOf(phase), phoneDark = phone == "dark")
            assertEquals("$mode $phone $phase", dark == FIXTURE_YES, shown)
        }
    }

    @Test
    fun withNoSavedLookTheOverlayFollowsThePhone() {
        assertEquals(true, AlarmLook.isDark(null, 15, phoneDark = true))
        assertEquals(false, AlarmLook.isDark(null, 15, phoneDark = false))
    }

    @Test
    fun aLitSpanEndsBeforeItsLastMoment() {
        val look = lookOf(AlarmLook.Mode.ADAPTIVE)
        assertEquals(false, AlarmLook.isDark(look, 10, phoneDark = true))
        assertEquals(true, AlarmLook.isDark(look, 20, phoneDark = false))
        assertEquals(true, AlarmLook.isDark(look, 0, phoneDark = false))
        assertEquals(true, AlarmLook.isDark(look, 100, phoneDark = true))
        assertEquals(false, AlarmLook.isDark(look, 100, phoneDark = false))
    }

    @Test
    fun spansRoundTripThroughTheirSavedForm() {
        val spans = AlarmLook.spansOf(listOf(10.0, 20.0, 30.0, 45.0))
        assertEquals(listOf(10L until 20L, 30L until 45L), spans)
        assertEquals(spans, AlarmLook.decodeSpans(AlarmLook.encodeSpans(spans)))
        assertEquals(emptyList<LongRange>(), AlarmLook.decodeSpans(""))
    }

    @Test(expected = IllegalArgumentException::class)
    fun anOddListOfMomentsIsRefused() {
        AlarmLook.spansOf(listOf(10.0, 20.0, 30.0))
    }
}
