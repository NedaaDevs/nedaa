package dev.nedaa.android.widgets.qada

import dev.nedaa.android.widgets.common.Snapshot
import dev.nedaa.android.widgets.common.SnapshotQada
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test

class QadaSnapshotReadTest {
    private val first = SnapshotQada(date = 20261217, totalMissed = 12, totalCompleted = 5, completedToday = 0)
    private val written = first.copy(totalMissed = 11, totalCompleted = 6, completedToday = 1)

    private fun snapshot(qada: SnapshotQada?) = Snapshot(
        writtenAt = 0L, config = null, prayerTimes = null, hijriToday = null,
        importantDays = null, ramadan = null, athkar = null, qada = qada, city = null,
    )

    @Test
    fun `each redraw takes the snapshot the app wrote since`() {
        val reads = QadaSnapshotRead(first)
        assertEquals(written, reads.next(snapshot(written)))
    }

    @Test
    fun `a failed read keeps the last snapshot`() {
        val reads = QadaSnapshotRead(first)
        assertEquals(first, reads.next(null))
        reads.next(snapshot(written))
        assertEquals(written, reads.next(null))
    }

    @Test
    fun `a snapshot without the qada group draws none`() {
        val reads = QadaSnapshotRead(first)
        assertNull(reads.next(snapshot(null)))
    }
}
