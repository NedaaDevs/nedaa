package dev.nedaa.android.widgets.data

import dev.nedaa.android.widgets.common.SnapshotDay
import dev.nedaa.android.widgets.common.SnapshotPrayerTimes
import dev.nedaa.android.widgets.prayer.HeroMode
import dev.nedaa.android.widgets.prayer.PrayerHero
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.TimeZone

class PrayerDataServiceTest {

    private val timings = JSONObject(
        """{ "fajr": "2026-09-06T04:30:00+03:00", "dhuhr": "2026-09-06T12:05:00+03:00",
             "asr": "2026-09-06T15:30:00+03:00", "maghrib": "2026-09-06T18:10:00+03:00",
             "isha": "2026-09-06T19:40:00+03:00" }"""
    )
    private val other = JSONObject("""{ "sunrise": "2026-09-06T05:50:00+03:00" }""")
    private val snapshot = SnapshotPrayerTimes(
        timezone = "Asia/Riyadh",
        days = listOf(SnapshotDay(20260906, timings, other), SnapshotDay(20260907, timings, other)),
    )

    @Test
    fun `builds the day's prayers in time order, with sunrise when asked`() {
        val day = PrayerDataService.dayFrom(snapshot, 20260906, showSunrise = true, timezone = "Asia/Riyadh")!!
        assertEquals(20260906, day.date)
        assertEquals("Asia/Riyadh", day.timezone)
        assertEquals(
            listOf(PrayerData.FAJR, PrayerData.SUNRISE, PrayerData.DHUHR, PrayerData.ASR, PrayerData.MAGHRIB, PrayerData.ISHA),
            day.prayers.map { it.name },
        )
    }

    @Test
    fun `leaves sunrise out when not asked`() {
        val day = PrayerDataService.dayFrom(snapshot, 20260906, showSunrise = false, timezone = "Asia/Riyadh")!!
        assertEquals(5, day.prayers.size)
    }

    @Test
    fun `a Friday is Jumuah`() {
        // 2026-09-11 is a Friday.
        val friday = JSONObject(timings.toString().replace("2026-09-06", "2026-09-11"))
        val s = SnapshotPrayerTimes("Asia/Riyadh", listOf(SnapshotDay(20260911, friday, JSONObject())))
        val day = PrayerDataService.dayFrom(s, 20260911, showSunrise = false, timezone = "Asia/Riyadh")!!
        assertEquals(PrayerData.JUMUAH, day.prayers[1].name)
    }

    @Test
    fun `a date the snapshot lacks is null`() {
        assertNull(PrayerDataService.dayFrom(snapshot, 20260909, showSunrise = true, timezone = "Asia/Riyadh"))
        assertNull(PrayerDataService.dayFrom(null, 20260906, showSunrise = true, timezone = "Asia/Riyadh"))
    }

    @Test
    fun `reads the day's Imsak, and none when missing or garbled`() {
        val withImsak = JSONObject("""{ "imsak": "2026-09-06T04:20:00+03:00" }""")
        val garbled = JSONObject("""{ "imsak": "soon" }""")
        val s = SnapshotPrayerTimes(
            "Asia/Riyadh",
            listOf(
                SnapshotDay(20260906, timings, withImsak),
                SnapshotDay(20260907, timings, other),
                SnapshotDay(20260908, timings, garbled),
            ),
        )
        val imsak = PrayerDataService.imsakFrom(s, 20260906)!!
        assertEquals(PrayerData.IMSAK, imsak.name)
        assertEquals(java.time.Instant.parse("2026-09-06T01:20:00Z").toEpochMilli(), imsak.time.time)
        assertNull(PrayerDataService.imsakFrom(s, 20260907))
        assertNull(PrayerDataService.imsakFrom(s, 20260908))
        assertNull(PrayerDataService.imsakFrom(s, 20260909))
    }

    @Test
    fun `at the last millisecond before midnight today and tomorrow come from that instant`() {
        val riyadh = TimeZone.getTimeZone("Asia/Riyadh")
        // 2026-09-06 23:59:59.999 in Riyadh (UTC+3).
        val lastMs = 1_788_728_399_999L
        assertEquals(Pair(20260906, 20260907), PrayerDataService.datesAt(lastMs, riyadh))
        assertEquals(Pair(20260907, 20260908), PrayerDataService.datesAt(lastMs + 1, riyadh))
    }

    // A snapshot written at 00:05, after a late Isha: yesterday is the 6th.
    private fun day(date: Int, isha: String) = SnapshotDay(
        date,
        JSONObject(timings.toString().replace("2026-09-06", "${date / 10000}-09-${"%02d".format(date % 100)}")
            .replace("19:40", isha)),
        JSONObject(),
    )
    private val afterMidnight = java.time.Instant.parse("2026-09-06T21:05:00Z").toEpochMilli()
    private val ishaLate = java.time.Instant.parse("2026-09-06T20:45:00Z").toEpochMilli()

    @Test
    fun `after midnight the snapshot's yesterday keeps Isha counting up to its 30 minutes`() {
        val days = listOf(day(20260906, "23:45"), day(20260907, "23:45"), day(20260908, "23:45"))
        val rows = PrayerDataService.rowsFrom(SnapshotPrayerTimes("Asia/Riyadh", days), afterMidnight, "Asia/Riyadh")!!
        assertEquals(PrayerData.ISHA to ishaLate, rows.previous?.let { it.name to it.time.time })
        val hero = PrayerHero.pick(afterMidnight, rows.previous, rows.next, ticking = true)
        assertEquals(HeroMode.COUNT_UP, hero.mode)
        assertTrue(ishaLate + 30 * 60_000L in PrayerHero.ticks(rows, null, ticking = true))
    }

    @Test
    fun `without yesterday in the snapshot the rows still build, with nothing before Fajr`() {
        val days = listOf(day(20260907, "23:45"), day(20260908, "23:45"))
        val rows = PrayerDataService.rowsFrom(SnapshotPrayerTimes("Asia/Riyadh", days), afterMidnight, "Asia/Riyadh")!!
        assertNull(rows.previous)
        assertEquals(PrayerData.FAJR, rows.next.name)
    }
}
