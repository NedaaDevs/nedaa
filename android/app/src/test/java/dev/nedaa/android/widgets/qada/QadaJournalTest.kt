package dev.nedaa.android.widgets.qada

import dev.nedaa.android.widgets.common.WidgetBoundaries
import dev.nedaa.android.widgets.qada.QadaRecordRule.ADDED
import dev.nedaa.android.widgets.qada.QadaRecordRule.PENDING
import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import java.util.TimeZone

class QadaJournalTest {
    private val t0 = 1_797_000_000_000L
    private val seed = "2026-01-01T00:00:00.000Z"
    private val base = QadaLedger(
        totals = QadaTotals(3, 0, seed),
        rows = listOf(QadaRow(1, 3, QadaRecordRule.ADDED, QadaRecordRule.PENDING, seed, seed)),
        lastId = 1,
    )

    private fun tap(journal: QadaJournal, ledger: QadaLedger = base) = QadaJournalRule.ledger(ledger, journal)

    @Test
    fun `a record is drawn at once and offers Undo`() {
        val journal = QadaJournalRule.record(base, QadaJournal(), t0)!!
        val drawn = tap(journal)
        assertEquals(QadaTotals(2, 1, QadaRecordRule.iso(t0)), drawn.totals)
        val offer = QadaJournalRule.offer(drawn, journal, t0 + 1_000)
        assertTrue(offer.canRecord)
        assertEquals(t0, offer.undoable?.at)
    }

    @Test
    fun `a second tap within the settle time writes nothing`() {
        val journal = QadaJournalRule.record(base, QadaJournal(), t0)!!
        assertNull(QadaJournalRule.record(tap(journal), journal, t0 + 1_900))
        assertNull(QadaJournalRule.undo(tap(journal), journal, t0 + 1_900))
    }

    @Test
    fun `Undo reverses exactly the record and ends the offer`() {
        val recorded = QadaJournalRule.record(base, QadaJournal(), t0)!!
        val undone = QadaJournalRule.undo(tap(recorded), recorded, t0 + 3_000)!!
        val drawn = tap(undone)
        assertEquals(listOf(3, 0), drawn.totals!!.let { listOf(it.missed, it.completed) })
        assertEquals(listOf(QadaRow(1, 3, QadaRecordRule.ADDED, QadaRecordRule.PENDING, seed, QadaRecordRule.iso(t0 + 3_000))), drawn.rows)
        assertNull(undone.last)
        assertNull(QadaJournalRule.offer(drawn, undone, t0 + 4_000).undoable)
    }

    @Test
    fun `Undo ends ten minutes after the record`() {
        val journal = QadaJournalRule.record(base, QadaJournal(), t0)!!
        val drawn = tap(journal)
        val end = t0 + QadaRecordRule.UNDO_WINDOW_MS
        assertNotNull(QadaJournalRule.offer(drawn, journal, end - 1).undoable)
        assertNull(QadaJournalRule.offer(drawn, journal, end).undoable)
        val late = QadaJournalRule.undo(drawn, journal, end)!!
        assertEquals(journal.ops, late.ops)
        assertNull(late.last)
    }

    @Test
    fun `the end of the offer is redrawn though it is under a minute away`() {
        val utc = TimeZone.getTimeZone("UTC")
        val end = t0 + QadaRecordRule.UNDO_WINDOW_MS
        listOf(30_000L, 59_000L).forEach { before ->
            val now = end - before
            val next = WidgetBoundaries.nextSkyRedraw(now, emptyList(), listOf(QadaRecordRule.offerEndRedraw(t0, now)), utc)
            assertNull("$before ms before", QadaJournalRule.offer(base, QadaJournal(last = t0), next).undoable)
            assertEquals("$before ms before", now + WidgetBoundaries.MIN_LEAD_MS + 1_000, next)
        }
        val early = t0 + 60_000
        val next = WidgetBoundaries.nextSkyRedraw(early, emptyList(), listOf(QadaRecordRule.offerEndRedraw(t0, early)), utc)
        assertTrue(next > end && next - end <= 1_000)
        assertNull(QadaRecordRule.offerEndRedraw(t0, end + 1_000))
    }

    @Test
    fun `Undo still holds once the app has written the record`() {
        val journal = QadaJournalRule.record(base, QadaJournal(), t0)!!
        // The app wrote the tap with its own ids, and the snapshot says so.
        val written = QadaRecordRule.record(base.copy(lastId = 40), t0)!!.first
        val after = QadaJournalRule.since(journal, journal.lastId)
        assertTrue(after.ops.isEmpty())
        assertNotNull(QadaJournalRule.offer(tap(after, written), after, t0 + 5_000).undoable)
        val undone = QadaJournalRule.undo(tap(after, written), after, t0 + 5_000)!!
        assertEquals(3, tap(undone, written).totals!!.missed)
    }

    @Test
    fun `a write after the record ends the offer`() {
        val journal = QadaJournalRule.record(base, QadaJournal(), t0)!!
        val written = QadaJournalRule.ledger(base, journal)
        val elsewhere = QadaRecordRule.record(written, t0 + 60_000)!!.first
        val after = QadaJournalRule.since(journal, journal.lastId)
        assertNull(QadaJournalRule.offer(elsewhere, after, t0 + 90_000).undoable)
        val undo = QadaJournalRule.undo(elsewhere, after, t0 + 90_000)!!
        assertTrue(undo.ops.isEmpty())
        assertNull(undo.last)
    }

    @Test
    fun `nothing to record writes nothing`() {
        val closed = base.copy(rows = listOf(base.rows[0].copy(count = 0)))
        assertFalse(QadaRecordRule.canRecord(closed))
        assertNull(QadaJournalRule.record(closed, QadaJournal(), t0))
        assertNull(QadaJournalRule.record(base.copy(totals = null), QadaJournal(), t0))
    }

    @Test
    fun `ids stay above every written tap when the clock steps back`() {
        val journal = QadaJournalRule.since(QadaJournal(), applied = t0)
        val next = QadaJournalRule.record(base, journal, t0 - 3_600_000)!!
        assertEquals(t0 + 1, next.ops.single().id)
    }

    @Test
    fun `the journal reads back what it wrote`() {
        val recorded = QadaJournalRule.record(base, QadaJournal(), t0)!!
        val undone = QadaJournalRule.undo(tap(recorded), recorded, t0 + 3_000)!!
        assertEquals(undone, QadaJournalJson.read(QadaJournalJson.write(undone)))
        assertEquals(QadaJournal(), QadaJournalJson.read(null))
        assertEquals(QadaJournal(), QadaJournalJson.read("{\"version\":${QadaJournalJson.VERSION + 1},\"ops\":[]}"))
        assertEquals(QadaJournal(), QadaJournalJson.read("not json"))
    }

    // qadaWidgetOps.test.ts reads the same file as the app's side of the format.
    @Test
    fun `the journal file matches the format the app reads`() {
        val text = File("../../src/services/__tests__/fixtures/qada-widget-journal.json").readText()
        val journal = QadaJournal(
            ops = listOf(QadaWidgetOp(5, QadaJournalRule.RECORD, 5), QadaWidgetOp(9, QadaJournalRule.UNDO, 9, record = 5)),
            last = null,
            lastId = 9,
        )
        assertEquals(journal, QadaJournalJson.read(text))
        assertEquals(tree(JSONObject(text)), tree(JSONObject(QadaJournalJson.write(journal))))
    }

    @Test
    fun `the snapshot's ledger reads into the tables`() {
        val qada = JSONObject(
            """{"ledger":{"totals":{"missed":3,"completed":0,"updatedAt":"$seed"},
               "rows":[[1,3,"$ADDED","$PENDING","$seed","$seed"],[2]],"lastId":1}}""",
        )
        assertEquals(base, QadaJournalJson.ledger(qada))
        assertNull(QadaJournalJson.ledger(JSONObject("{}")))
    }

    @Test
    fun `the drawn tables leave out the taps the app has written`() {
        val base = QadaLedger(QadaTotals(2, 0, "s"), emptyList(), 0)
        val stored = QadaJournal(listOf(QadaWidgetOp(5, QadaJournalRule.RECORD, 5), QadaWidgetOp(9, QadaJournalRule.RECORD, 9)), null, 9)
        val drawn = QadaJournalRule.drawn(base, 5, stored)!!
        assertEquals(listOf(9L), drawn.journal.ops.map { it.id })
        assertEquals(null, QadaJournalRule.drawn(null, 5, stored))
    }

    // qada-db.ts undoWidgetRecordWith breaks the same tie the same way.
    @Test
    fun `among rows with the record's stamp the highest id is the record`() {
        val stamp = QadaRecordRule.iso(t0)
        val rows = listOf(
            QadaRow(4, 2, QadaRecordRule.ADDED, QadaRecordRule.PENDING, seed, stamp),
            QadaRow(7, 2, QadaRecordRule.ADDED, QadaRecordRule.PENDING, seed, stamp),
            QadaRow(8, 1, QadaRecordRule.COMPLETED, QadaRecordRule.COMPLETED, stamp, stamp),
            QadaRow(9, 1, QadaRecordRule.COMPLETED, QadaRecordRule.COMPLETED, stamp, stamp),
        )
        val ledger = QadaLedger(QadaTotals(4, 2, stamp), rows, 9)
        assertEquals(QadaRecordedDay(9, 7, t0), QadaRecordRule.recordedAt(ledger, t0))
    }

    // Android's org.json has no similar(): compare the parsed values instead.
    private fun tree(value: Any?): Any? = when (value) {
        is JSONObject -> value.keys().asSequence().associateWith { tree(value.opt(it)) }
        is JSONArray -> (0 until value.length()).map { tree(value.opt(it)) }
        JSONObject.NULL -> null
        is Number -> value.toLong()
        else -> value
    }
}
