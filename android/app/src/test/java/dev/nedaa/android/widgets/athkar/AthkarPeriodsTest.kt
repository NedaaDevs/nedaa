package dev.nedaa.android.widgets.athkar

import dev.nedaa.android.widgets.common.WidgetSnapshot
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import java.time.OffsetDateTime
import java.util.TimeZone

/**
 * Drives the lookup with the fixture jest checks against the app's own rule
 * (src/utils/__tests__/athkarPeriodRule.test.ts), so both read the same clock times.
 */
class AthkarPeriodsTest {

    // Unit tests run from android/app.
    private val fixture = JSONObject(File("../../src/utils/__tests__/fixtures/athkar-widget-periods.json").readText())
    private val riyadh = TimeZone.getTimeZone("Asia/Riyadh")

    private fun scenarios() = fixture.getJSONArray("scenarios").let { arr -> (0 until arr.length()).map(arr::getJSONObject) }

    private fun instant(iso: String) = OffsetDateTime.parse(iso).toInstant().toEpochMilli()

    private fun spansOf(scenario: JSONObject) = scenario.getJSONArray("spans").let { arr ->
        (0 until arr.length()).mapNotNull { WidgetSnapshot.athkarSpan(arr.getJSONObject(it)) }
    }

    @Test
    fun `every fixture case reads the app's period and day`() {
        // The device zone differs from the city's; only the city's may decide.
        val deviceZone = TimeZone.getDefault()
        TimeZone.setDefault(TimeZone.getTimeZone(fixture.getString("phoneZone")))
        try {
            checkEveryCase()
        } finally {
            TimeZone.setDefault(deviceZone)
        }
    }

    private fun checkEveryCase() {
        var checked = 0
        for (scenario in scenarios()) {
            val spans = spansOf(scenario)
            val zone = TimeZone.getTimeZone(scenario.getString("timezone"))
            assertEquals(scenario.getJSONArray("spans").length(), spans.size)
            val cases = scenario.getJSONArray("cases")
            for (i in 0 until cases.length()) {
                val case = cases.getJSONObject(i)
                val now = instant(case.getString("now"))
                val got = AthkarPeriods.at(now, spans, zone)
                val name = "${scenario.getString("name")}: ${case.getString("name")}"
                assertEquals(name, case.getString("period"), got.period)
                assertEquals(name, case.getInt("day"), got.day)
                // getString throws on a case without until: every case says when it ends.
                assertEquals(name, instant(case.getString("until")), got.until)
                checked++
            }
        }
        assertTrue("the fixture has cases", checked >= 45)
    }

    @Test
    fun `a span ends at the next start, and the clock half ends at noon or midnight`() {
        val spans = spansOf(scenarios()[0])
        val inEvening = OffsetDateTime.parse("2026-12-10T23:00:00+03:00").toInstant().toEpochMilli()
        val fajr = OffsetDateTime.parse("2026-12-11T05:22:00+03:00").toInstant().toEpochMilli()
        assertEquals(fajr, AthkarPeriods.at(inEvening, spans, riyadh).until)

        val morning = OffsetDateTime.parse("2026-12-20T09:00:00+03:00").toInstant().toEpochMilli()
        val noon = OffsetDateTime.parse("2026-12-20T12:00:00+03:00").toInstant().toEpochMilli()
        assertEquals(noon, AthkarPeriods.at(morning, emptyList(), riyadh).until)
        val night = OffsetDateTime.parse("2026-12-20T20:00:00+03:00").toInstant().toEpochMilli()
        val midnight = OffsetDateTime.parse("2026-12-21T00:00:00+03:00").toInstant().toEpochMilli()
        assertEquals(midnight, AthkarPeriods.at(night, emptyList(), riyadh).until)
    }

    @Test
    fun `before the first span the clock half ends where the span starts`() {
        val spans = spansOf(scenarios()[0])
        val early = OffsetDateTime.parse("2026-12-08T13:00:00+03:00").toInstant().toEpochMilli()
        assertEquals(spans.first().from, AthkarPeriods.at(early, spans, riyadh).until)
    }
}
