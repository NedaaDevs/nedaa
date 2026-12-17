package dev.nedaa.android.widgets.data

import android.content.Context
import dev.nedaa.android.widgets.common.SnapshotQada
import dev.nedaa.android.widgets.qada.QadaJournalFile
import dev.nedaa.android.widgets.qada.QadaJournalRule
import dev.nedaa.android.widgets.qada.QadaLedger
import dev.nedaa.android.widgets.qada.QadaOffer

/** Qada (missed fasts) totals for the widgets, from the snapshot JS writes. */
class QadaDataService(private val context: Context, private val qada: SnapshotQada?) {

    companion object {
        /** The last known totals, or the drawn tables' totals when the widget has them. */
        internal fun summaryFrom(qada: SnapshotQada?, drawn: QadaLedger? = null): QadaSummary {
            if (qada == null) return QadaSummary.empty()
            val totals = drawn?.totals ?: return QadaSummary(qada.totalMissed, qada.totalCompleted)
            return QadaSummary(totals.missed, totals.completed)
        }
    }

    /** The totals with the widget's unwritten taps, and what it offers to tap. */
    fun getWidgetState(now: Long): Pair<QadaSummary, QadaOffer?> {
        val drawn = QadaJournalRule.drawn(qada?.ledger, qada?.widgetOpsApplied ?: 0L, QadaJournalFile.read(context))
            ?: return summaryFrom(qada) to null
        return summaryFrom(qada, drawn.ledger) to
            QadaJournalRule.offer(drawn.ledger, drawn.journal, now)
    }
}
