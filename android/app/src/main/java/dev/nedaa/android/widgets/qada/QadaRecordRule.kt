package dev.nedaa.android.widgets.qada

import dev.nedaa.android.widgets.common.WidgetBoundaries
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import java.util.TimeZone

/** A row of the app's `qada_history` table. */
data class QadaRow(
    val id: Long,
    val count: Int,
    val type: String,
    val status: String,
    val createdAt: String,
    val updatedAt: String,
)

/** The app's `qada_fasts` row. */
data class QadaTotals(val missed: Int, val completed: Int, val updatedAt: String)

/** The Qada tables; [lastId] is the highest `qada_history` id the app holds. */
data class QadaLedger(val totals: QadaTotals?, val rows: List<QadaRow>, val lastId: Long) {
    internal fun nextId(): Long = maxOf(lastId, rows.maxOfOrNull { it.id } ?: 0L) + 1
}

/** A recorded day: its ledger row, the batch it came off, and when. */
data class QadaRecordedDay(val completionId: Long, val batchId: Long, val at: Long)

// One Qada day recorded and undone by the app's rule (qada-db.ts), as in
// QadaRecordRule.swift, over the tables held in memory.
object QadaRecordRule {
    /** Undo stays on offer this long after a record. */
    const val UNDO_WINDOW_MS = 10 * 60 * 1000L

    /** A second tap this soon after a record is taken for the same tap. */
    const val SETTLE_MS = 2_000L

    // The app's value names (constants/Qada.ts).
    const val ADDED = "added"
    const val COMPLETED = "completed"
    const val PENDING = "pending"
    const val DELETED = "deleted"

    /** Undo stays on offer from the write until ten minutes after it. */
    fun undoOffered(at: Long, now: Long): Boolean {
        val elapsed = now - at
        return elapsed >= 0 && elapsed < UNDO_WINDOW_MS
    }

    /** The redraw that takes Undo away: past the window, kept by the chain's lead. */
    fun offerEndRedraw(at: Long?, now: Long): Long? {
        val end = (at ?: return null) + UNDO_WINDOW_MS + OFFER_END_SLACK_MS
        return if (end > now) WidgetBoundaries.soon(now, end) else null
    }

    private const val OFFER_END_SLACK_MS = 1_000L

    /** Whether a tap counts: not within [SETTLE_MS] of the record made at [at]. */
    fun settled(at: Long?, now: Long): Boolean {
        if (at == null) return true
        val elapsed = now - at
        return elapsed < 0 || elapsed >= SETTLE_MS
    }

    /** Whether a record would write: an open batch with a day, and totals. */
    fun canRecord(ledger: QadaLedger): Boolean =
        (oldestOpenBatch(ledger)?.count ?: 0) >= 1 && ledger.totals != null

    /** Whether Undo would write: nothing changed the counts or the batch since. */
    fun canUndo(ledger: QadaLedger, day: QadaRecordedDay): Boolean = heldDays(ledger, day) != null

    /** Takes one day off the oldest open batch; null when there is none to take. */
    fun record(ledger: QadaLedger, now: Long): Pair<QadaLedger, QadaRecordedDay>? {
        val batch = oldestOpenBatch(ledger)?.takeIf { it.count >= 1 } ?: return null
        val totals = ledger.totals ?: return null
        val stamp = iso(now)
        val taken = if (batch.count > 1) {
            batch.copy(count = batch.count - 1, updatedAt = stamp)
        } else {
            batch.copy(status = COMPLETED, updatedAt = stamp)
        }
        val id = ledger.nextId()
        val rows = ledger.rows.map { if (it.id == batch.id) taken else it } +
            QadaRow(id, 1, COMPLETED, COMPLETED, stamp, stamp)
        val after = QadaLedger(setTotals(totals.missed - 1, totals.completed + 1, stamp), rows, id)
        return after to QadaRecordedDay(id, batch.id, now)
    }

    /** Returns the day to its own batch while nothing changed; null if not. */
    fun undo(ledger: QadaLedger, day: QadaRecordedDay, now: Long): QadaLedger? {
        val days = heldDays(ledger, day) ?: return null
        val totals = ledger.totals ?: return null
        val stamp = iso(now)
        val rows = ledger.rows.filterNot { it.id == day.completionId }.map {
            if (it.id != day.batchId) {
                it
            } else {
                val count = if (it.status == PENDING) it.count + days else days
                it.copy(count = count, status = PENDING, updatedAt = stamp)
            }
        }
        return ledger.copy(totals = setTotals(totals.missed + days, totals.completed - days, stamp), rows = rows)
    }

    // The day recorded at [at], found by the stamp its record wrote on the row
    // and the batch; null once either is gone or stamped again.
    fun recordedAt(ledger: QadaLedger, at: Long): QadaRecordedDay? {
        val stamp = iso(at)
        val day = ledger.rows.filter { it.type == COMPLETED && it.createdAt == stamp }.maxByOrNull { it.id }
            ?: return null
        val batch = ledger.rows.filter { it.type == ADDED && it.status != DELETED && it.updatedAt == stamp }
            .maxByOrNull { it.id } ?: return null
        return QadaRecordedDay(day.id, batch.id, at)
    }

    /** `toISOString()`: the app counts the ledger by comparing these as text. */
    fun iso(millis: Long): String =
        SimpleDateFormat("yyyy-MM-dd'T'HH:mm:ss.SSS'Z'", Locale.ROOT)
            .apply { timeZone = TimeZone.getTimeZone("UTC") }
            .format(Date(millis))

    private fun oldestOpenBatch(ledger: QadaLedger): QadaRow? =
        ledger.rows.filter { it.type == ADDED && it.status == PENDING }
            .minWithOrNull(compareBy<QadaRow> { it.createdAt }.thenBy { it.id })

    // The day's count while it holds: its record stamped the totals and the
    // batch, and no write has stamped either since.
    private fun heldDays(ledger: QadaLedger, day: QadaRecordedDay): Int? {
        val row = ledger.rows.firstOrNull { it.id == day.completionId && it.type == COMPLETED } ?: return null
        if (ledger.totals?.updatedAt != row.createdAt) return null
        ledger.rows.firstOrNull {
            it.id == day.batchId && it.type == ADDED && it.status != DELETED && it.updatedAt == row.createdAt
        } ?: return null
        return row.count
    }

    /** Neither total is stored below zero, as in the app. */
    private fun setTotals(missed: Int, completed: Int, stamp: String) =
        QadaTotals(maxOf(0, missed), maxOf(0, completed), stamp)
}
