package dev.nedaa.android.widgets.data

import dev.nedaa.android.widgets.common.SnapshotQada
import dev.nedaa.android.widgets.qada.QadaLedger
import dev.nedaa.android.widgets.qada.QadaTotals
import org.junit.Assert.assertEquals
import org.junit.Test

class QadaDataServiceTest {

    private val qada = SnapshotQada(date = 20260906, totalMissed = 30, totalCompleted = 12, completedToday = 1)

    @Test
    fun `a fresh snapshot copies through`() {
        assertEquals(QadaSummary(30, 12), QadaDataService.summaryFrom(qada))
    }

    @Test
    fun `no snapshot is the empty summary`() {
        assertEquals(QadaSummary.empty(), QadaDataService.summaryFrom(null))
    }

    private fun tables(missed: Int, completed: Int) = QadaLedger(QadaTotals(missed, completed, "s"), emptyList(), 0)

    @Test
    fun `the widget's unwritten record moves the totals`() {
        val withTables = qada.copy(ledger = tables(30, 12))
        assertEquals(QadaSummary(29, 13), QadaDataService.summaryFrom(withTables, tables(29, 13)))
    }

    @Test
    fun `a snapshot without tables draws its own totals`() {
        assertEquals(QadaSummary(30, 12), QadaDataService.summaryFrom(qada, null))
    }
}
