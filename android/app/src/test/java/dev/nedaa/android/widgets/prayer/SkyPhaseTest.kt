package dev.nedaa.android.widgets.prayer

import dev.nedaa.android.widgets.data.PrayerData
import org.junit.Assert.assertEquals
import org.junit.Test
import java.util.Date

class SkyPhaseTest {

    private val hour = 3_600_000L
    private val day = listOf(
        PrayerData.FAJR to 5L, PrayerData.SUNRISE to 6L, PrayerData.DHUHR to 12L,
        PrayerData.ASR to 15L, PrayerData.MAGHRIB to 18L, PrayerData.ISHA to 19L,
    ).map { (n, h) -> PrayerData(n, Date(h * hour)) }

    @Test
    fun `each phase starts at its prayer`() {
        assertEquals(SkyPhase.NIGHT, SkyPhase.at(4 * hour, day))
        assertEquals(SkyPhase.DAWN, SkyPhase.at(5 * hour, day))
        assertEquals(SkyPhase.DAY, SkyPhase.at(6 * hour, day))
        assertEquals(SkyPhase.DAY, SkyPhase.at(13 * hour, day))
        assertEquals(SkyPhase.ASR, SkyPhase.at(15 * hour, day))
        assertEquals(SkyPhase.MAGHRIB, SkyPhase.at(18 * hour + 1, day))
        assertEquals(SkyPhase.NIGHT, SkyPhase.at(23 * hour, day))
    }

    @Test
    fun `no times draws the plain day sky`() {
        assertEquals(SkyPhase.DAY, SkyPhase.at(4 * hour, emptyList()))
    }

    @Test
    fun `the sky changes at every prayer but Dhuhr`() {
        assertEquals(listOf(5L, 6L, 15L, 18L, 19L).map { it * hour }, SkyPhase.changes(day))
    }
}
