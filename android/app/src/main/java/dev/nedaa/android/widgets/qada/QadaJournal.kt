package dev.nedaa.android.widgets.qada

import org.json.JSONArray
import org.json.JSONObject

/** A widget tap the app has yet to write: a record, or the Undo of one. */
data class QadaWidgetOp(
    val id: Long,
    val kind: String,
    val at: Long,
    /** For an Undo: when the record it reverses was made. */
    val record: Long? = null,
)

/** The widget's taps; [last] is its record that Undo may reverse. */
data class QadaJournal(
    val ops: List<QadaWidgetOp> = emptyList(),
    val last: Long? = null,
    val lastId: Long = 0,
)

/** What the widget draws: the snapshot's tables with its unwritten taps laid over them. */
data class QadaDrawn(val ledger: QadaLedger, val journal: QadaJournal)

/** What the widget offers now: a record, an Undo, or neither. */
data class QadaOffer(val canRecord: Boolean, val undoable: QadaRecordedDay?)

// The app alone writes its database: the widget journals each tap, and draws
// the tables with the taps the app has not yet written laid over them.
object QadaJournalRule {
    const val RECORD = "record"
    const val UNDO = "undo"

    /** Drops the taps the app has written; new ids stay above them. */
    fun since(journal: QadaJournal, applied: Long): QadaJournal = journal.copy(
        ops = journal.ops.filter { it.id > applied },
        lastId = maxOf(journal.lastId, applied),
    )

    /** The tables with the taps not yet written laid over them, in order. */
    fun ledger(base: QadaLedger, journal: QadaJournal): QadaLedger =
        journal.ops.fold(base) { ledger, op -> apply(ledger, op) ?: ledger }

    /** Null for a snapshot without the tables, which offers no control. */
    fun drawn(base: QadaLedger?, applied: Long, stored: QadaJournal): QadaDrawn? {
        val journal = since(stored, applied)
        return base?.let { QadaDrawn(ledger(it, journal), journal) }
    }

    /** One tap on the tables, as the app writes it; null when it writes nothing. */
    fun apply(ledger: QadaLedger, op: QadaWidgetOp): QadaLedger? = when (op.kind) {
        RECORD -> QadaRecordRule.record(ledger, op.at)?.first
        UNDO -> op.record?.let { QadaRecordRule.recordedAt(ledger, it) }
            ?.let { QadaRecordRule.undo(ledger, it, op.at) }
        else -> null
    }

    /** The offer on [ledger], the tables with the journal laid over them. */
    fun offer(ledger: QadaLedger, journal: QadaJournal, now: Long): QadaOffer {
        val undoable = journal.last?.takeIf { QadaRecordRule.undoOffered(it, now) }
            ?.let { QadaRecordRule.recordedAt(ledger, it) }
            ?.takeIf { QadaRecordRule.canUndo(ledger, it) }
        return QadaOffer(QadaRecordRule.canRecord(ledger), undoable)
    }

    /** The journal after a record tap; null when the tap writes nothing. */
    fun record(ledger: QadaLedger, journal: QadaJournal, now: Long): QadaJournal? {
        if (!QadaRecordRule.settled(journal.last, now)) return null
        if (QadaRecordRule.record(ledger, now) == null) return null
        val id = nextId(journal, now)
        return journal.copy(ops = journal.ops + QadaWidgetOp(id, RECORD, now), last = now, lastId = id)
    }

    /** The journal after an Undo tap; null when it is the record's second tap. */
    fun undo(ledger: QadaLedger, journal: QadaJournal, now: Long): QadaJournal? {
        val at = journal.last ?: return null
        // Past the window, or overtaken by another write, the offer ends.
        if (!QadaRecordRule.undoOffered(at, now)) return journal.copy(last = null)
        if (!QadaRecordRule.settled(at, now)) return null
        QadaRecordRule.recordedAt(ledger, at)?.takeIf { QadaRecordRule.canUndo(ledger, it) }
            ?: return journal.copy(last = null)
        val id = nextId(journal, now)
        val op = QadaWidgetOp(id, UNDO, now, record = at)
        return journal.copy(ops = journal.ops + op, last = null, lastId = id)
    }

    // Ids order the taps and grow even if the clock steps back.
    private fun nextId(journal: QadaJournal, now: Long) = maxOf(now, journal.lastId + 1)
}

/** The journal file the widget writes and the app reads (qadaWidgetOps.ts). */
object QadaJournalJson {
    const val VERSION = 1

    fun write(journal: QadaJournal): String = JSONObject()
        .put("version", VERSION)
        .put("ops", JSONArray(journal.ops.map(::op)))
        .put("last", journal.last ?: JSONObject.NULL)
        .put("lastId", journal.lastId)
        .toString()

    /** An empty journal for a missing or unreadable file. */
    fun read(text: String?): QadaJournal {
        val root = text?.let { runCatching { JSONObject(it) }.getOrNull() }
            ?.takeIf { it.optInt("version", -1) == VERSION } ?: return QadaJournal()
        val list = root.optJSONArray("ops") ?: JSONArray()
        val ops = (0 until list.length()).mapNotNull { list.optJSONObject(it)?.let(::op) }
        return QadaJournal(
            ops = ops,
            last = root.takeUnless { it.isNull("last") }?.optLong("last"),
            lastId = root.optLong("lastId", 0L),
        )
    }

    /** The `ledger` group of the snapshot's `qada`; null in an older snapshot. */
    fun ledger(qada: JSONObject?): QadaLedger? {
        val group = qada?.optJSONObject("ledger") ?: return null
        val totals = group.optJSONObject("totals")?.let {
            QadaTotals(it.optInt("missed"), it.optInt("completed"), it.optString("updatedAt"))
        }
        val list = group.optJSONArray("rows") ?: JSONArray()
        val rows = (0 until list.length()).mapNotNull { index ->
            val row = list.optJSONArray(index)?.takeIf { it.length() >= 6 } ?: return@mapNotNull null
            QadaRow(row.optLong(0), row.optInt(1), row.optString(2), row.optString(3), row.optString(4), row.optString(5))
        }
        return QadaLedger(totals, rows, group.optLong("lastId", 0L))
    }

    private fun op(op: QadaWidgetOp): JSONObject = JSONObject()
        .put("id", op.id)
        .put("kind", op.kind)
        .put("at", op.at)
        .put("record", op.record ?: JSONObject.NULL)

    private fun op(json: JSONObject): QadaWidgetOp? {
        val kind = json.optString("kind")
        if (kind != QadaJournalRule.RECORD && kind != QadaJournalRule.UNDO) return null
        val record = json.takeUnless { it.isNull("record") }?.optLong("record")
        if (kind == QadaJournalRule.UNDO && record == null) return null
        return QadaWidgetOp(json.optLong("id"), kind, json.optLong("at"), record)
    }
}
