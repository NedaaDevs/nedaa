package dev.nedaa.android.widgets.data

import dev.nedaa.android.widgets.common.ATHKAR_SESSION_EVENING
import dev.nedaa.android.widgets.common.ATHKAR_SESSION_MORNING
import dev.nedaa.android.widgets.common.AthkarSpan
import dev.nedaa.android.widgets.common.SnapshotAthkar
import dev.nedaa.android.widgets.common.SnapshotSession
import dev.nedaa.android.widgets.common.SnapshotStreak
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.TimeZone

class AthkarDataServiceTest {

    private val today = 20260906
    private val athkar = SnapshotAthkar(
        date = today,
        morning = SnapshotSession(22, 22, "2026-09-06T04:10:00.000Z"),
        evening = SnapshotSession(3, 22, null),
        streak = SnapshotStreak(5, 12),
    )

    @Test
    fun `a fresh snapshot fills every field`() {
        val s = AthkarDataService.summaryFrom(athkar, today)
        assertTrue(s.morningCompleted)
        assertFalse(s.eveningCompleted)
        assertEquals(5, s.currentStreak)
        assertEquals(12, s.longestStreak)
        assertEquals(25, s.completedItems)
        assertEquals(44, s.totalItems)
    }

    @Test
    fun `after midnight today's progress is zero but the streak is last known`() {
        val s = AthkarDataService.summaryFrom(athkar, 20260907)
        assertFalse(s.morningCompleted)
        assertFalse(s.eveningCompleted)
        assertEquals(0, s.completedItems)
        assertEquals(44, s.totalItems)
        assertEquals(5, s.currentStreak)
    }

    @Test
    fun `no snapshot is the empty summary`() {
        assertEquals(AthkarSummary.empty(), AthkarDataService.summaryFrom(null, today))
    }

    @Test
    fun `session progress reads one session and zeroes it when stale`() {
        assertEquals(Pair(22, 22), AthkarDataService.sessionFrom(athkar, today, ATHKAR_SESSION_MORNING))
        assertEquals(Pair(3, 22), AthkarDataService.sessionFrom(athkar, today, ATHKAR_SESSION_EVENING))
        assertEquals(Pair(0, 22), AthkarDataService.sessionFrom(athkar, 20260907, ATHKAR_SESSION_MORNING))
        assertEquals(Pair(0, 0), AthkarDataService.sessionFrom(null, today, ATHKAR_SESSION_MORNING))
    }

    // Written at 23:00 on the 6th, in the evening the 6th's Asr opened.
    private val written = athkar.copy(creditedDay = today)

    @Test
    fun `an hour past midnight after a write at eleven the progress is still the written day's evening`() {
        // The span holding 01:00 on the 7th credits the 6th, so the counts still show.
        val s = AthkarDataService.summaryFrom(written, 20260906)
        assertTrue(s.morningCompleted)
        assertEquals(25, s.completedItems)
        assertEquals(Pair(3, 22), AthkarDataService.sessionFrom(written, 20260906, ATHKAR_SESSION_EVENING))
    }

    @Test
    fun `counts written before Fajr belong to the day before, not the calendar day`() {
        val beforeFajr = athkar.copy(date = 20260907, creditedDay = 20260906)
        assertEquals(Pair(3, 22), AthkarDataService.sessionFrom(beforeFajr, 20260906, ATHKAR_SESSION_EVENING))
        // Fajr on the 7th opens a period crediting the 7th: nothing of it is done yet.
        assertEquals(Pair(0, 22), AthkarDataService.sessionFrom(beforeFajr, 20260907, ATHKAR_SESSION_MORNING))
    }

    @Test
    fun `a redraw across Fajr takes the session and its progress from one read of the clock`() {
        val fajr = 1_000_000L
        val spans = listOf(
            AthkarSpan(fajr - 50_000, fajr, ATHKAR_SESSION_EVENING, 20260906),
            AthkarSpan(fajr, fajr + 50_000, ATHKAR_SESSION_MORNING, 20260907),
        )
        val beforeFajr = athkar.copy(date = 20260907, creditedDay = 20260906, periods = spans)
        // The first read falls a millisecond before Fajr, any later read after it.
        var reads = 0
        val due = AthkarDataService.sessionAt(beforeFajr, utc) {
            if (reads++ == 0) fajr - 1 else fajr + 1
        }
        assertEquals(1, reads)
        assertEquals(
            AthkarSession(ATHKAR_SESSION_EVENING, 3, 22, AthkarDataService.summaryFrom(beforeFajr, 20260906), finished = false),
            due,
        )
    }

    private val utc = TimeZone.getTimeZone("UTC")
    private val eveningFinishedAt = "2026-09-06T16:40:00.000Z"

    // An hour before Fajr on the 7th: the evening period that credits the 6th.
    private val fajrOn7th = 1_000_000L
    private fun beforeFajr(evening: SnapshotSession) = athkar.copy(
        date = 20260907,
        creditedDay = 20260906,
        evening = evening,
        periods = listOf(
            AthkarSpan(fajrOn7th - 50_000, fajrOn7th, ATHKAR_SESSION_EVENING, 20260906),
            AthkarSpan(fajrOn7th, fajrOn7th + 50_000, ATHKAR_SESSION_MORNING, 20260907),
        ),
    )

    @Test
    fun `before Fajr a reset that kept yesterday's evening finish reads finished with its counts at zero`() {
        val kept = beforeFajr(SnapshotSession(0, 22, eveningFinishedAt))
        val due = AthkarDataService.sessionAt(kept, utc) { fajrOn7th - 1 }
        assertEquals(ATHKAR_SESSION_EVENING, due.period)
        assertEquals(0, due.done)
        assertTrue(due.finished)
    }

    @Test
    fun `an evening with no finish on the credited day is not finished`() {
        val due = AthkarDataService.sessionAt(beforeFajr(SnapshotSession(3, 22, null)), utc) { fajrOn7th - 1 }
        assertEquals(3, due.done)
        assertFalse(due.finished)
    }
}
