package dev.nedaa.android.widgets.qada

import org.json.JSONArray
import org.json.JSONObject
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.io.File
import java.time.Instant

// The table qadaRecordRule.test.ts and QadaRecord/main.swift run too.
class QadaRecordRuleTest {
    private val table = JSONObject(File("../../src/services/__tests__/fixtures/qada-record-cases.json").readText())
    private val stamps = strings(table.getJSONArray("stamps"))

    // The table's step and result words, as the JS test names them.
    private enum class Step { record, recordElsewhere, undo, undoElsewhere, deleteBatch, editBatch, addDays, loseBatch, loseTotals }
    private enum class Outcome { recorded, none, undone, stale, deleted, edited, added, lost }

    @Test
    fun `every case of the shared table`() {
        val cases = table.getJSONArray("cases")
        assertTrue(cases.length() > 0)
        for (index in 0 until cases.length()) runCase(cases.getJSONObject(index), widget = false)
    }

    // The Android widget's taps: journaled ops laid over the tables, Undo found by its stamp.
    @Test
    fun `every case of the shared table, as the widget's journal`() {
        val cases = table.getJSONArray("cases")
        for (index in 0 until cases.length()) runCase(cases.getJSONObject(index), widget = true)
    }

    @Test
    fun `the undo window of the shared table`() {
        val window = table.getJSONObject("undoWindow")
        assertEquals(window.getInt("minutes") * 60_000L, QadaRecordRule.UNDO_WINDOW_MS)
        val at = 1_797_000_000_000L
        objects(window.getJSONArray("cases")).forEach {
            val after = (it.getDouble("afterSeconds") * 1000).toLong()
            assertEquals("after $after ms", it.getBoolean("offered"), QadaRecordRule.undoOffered(at, at + after))
        }
    }

    @Test
    fun `the settle time of the shared table`() {
        val settle = table.getJSONObject("settle")
        assertEquals((settle.getDouble("seconds") * 1000).toLong(), QadaRecordRule.SETTLE_MS)
        val now = 1_797_000_000_000L
        objects(settle.getJSONArray("cases")).forEach {
            val at = if (it.isNull("afterSeconds")) null else now - (it.getDouble("afterSeconds") * 1000).toLong()
            assertEquals("record at $at", it.getBoolean("counts"), QadaRecordRule.settled(at, now))
        }
    }

    private fun runCase(case: JSONObject, widget: Boolean) {
        val name = case.getString("name") + if (widget) " (widget)" else ""
        val seeds = case.getJSONArray("rows")
        var ledger = QadaLedger(
            totals = case.optJSONArray("fasts")?.let { QadaTotals(it.getInt(0), it.getInt(1), "a") },
            rows = (0 until seeds.length()).map { seeds.getJSONArray(it) }.map {
                QadaRow(it.getLong(0), it.getInt(1), it.getString(2), it.getString(3), it.getString(4), it.getString(4))
            },
            lastId = 0,
        )
        val seedStamps = ledger.rows.associate { it.id to it.createdAt }
        var last: QadaRecordedDay? = null
        var lastAt: Long? = null
        val steps = objects(case.getJSONArray("steps"))
        steps.forEachIndexed { index, step ->
            val now = Instant.parse(stamps[index]).toEpochMilli()
            val label = "$name, step $index"
            val outcome = when (Step.valueOf(step.getString("do"))) {
                Step.record -> if (widget) {
                    val could = QadaRecordRule.canRecord(ledger)
                    val after = QadaJournalRule.apply(ledger, QadaWidgetOp(index + 1L, QadaJournalRule.RECORD, now))
                    assertEquals("$label: canRecord", after != null, could)
                    after?.let {
                        ledger = it
                        lastAt = now
                        last = QadaRecordRule.recordedAt(it, now) ?: error("$label: not found by its stamp")
                    }
                    if (after == null) Outcome.none else Outcome.recorded
                } else {
                    val could = QadaRecordRule.canRecord(ledger)
                    val result = QadaRecordRule.record(ledger, now)
                    assertEquals("$label: canRecord", result != null, could)
                    result?.let { (after, day) ->
                        ledger = after
                        last = day
                        assertEquals("$label: found by its stamp", day, QadaRecordRule.recordedAt(after, now))
                    }
                    if (result == null) Outcome.none else Outcome.recorded
                }
                Step.recordElsewhere -> QadaRecordRule.record(ledger, now)
                    ?.also { ledger = it.first }?.let { Outcome.recorded } ?: Outcome.none
                Step.undo -> if (widget) {
                    val at = lastAt ?: error("$label: undo before a record")
                    val offered = QadaJournalRule.offer(ledger, QadaJournal(last = at), now).undoable != null
                    val after = QadaJournalRule.apply(ledger, QadaWidgetOp(index + 1L, QadaJournalRule.UNDO, now, at))
                    assertEquals("$label: Undo offered", after != null, offered)
                    after?.let { ledger = it }
                    if (after == null) Outcome.stale else Outcome.undone
                } else {
                    val (after, outcome) = undoById(ledger, last, now, label)
                    after?.let { ledger = it }
                    outcome
                }
                Step.undoElsewhere -> {
                    val (after, outcome) = undoById(ledger, last, now, label)
                    after?.let { ledger = it }
                    outcome
                }
                Step.deleteBatch, Step.editBatch, Step.addDays -> {
                    ledger = appWrite(ledger, step, stamps[index])
                    Outcome.valueOf(step.getString("result"))
                }
                Step.loseBatch -> {
                    ledger = ledger.copy(rows = ledger.rows.filterNot { it.id == step.getLong("id") })
                    Outcome.lost
                }
                Step.loseTotals -> {
                    ledger = ledger.copy(totals = null)
                    Outcome.lost
                }
            }
            assertEquals("$label: result", step.getString("result"), outcome.name)
            assertEquals("$label: tables", expected(step), state(ledger))
            val allowed = stamps.take(index + 1).toSet()
            ledger.rows.forEach {
                val own = setOfNotNull(seedStamps[it.id])
                assertTrue("$label: row ${it.id} stamps", it.createdAt in allowed + own && it.updatedAt in allowed + own)
            }
        }
    }

    private fun undoById(ledger: QadaLedger, last: QadaRecordedDay?, now: Long, label: String): Pair<QadaLedger?, Outcome> {
        val day = last ?: error("$label: undo before a record")
        val could = QadaRecordRule.canUndo(ledger, day)
        val after = QadaRecordRule.undo(ledger, day, now)
        assertEquals("$label: canUndo", after != null, could)
        return after to if (after == null) Outcome.stale else Outcome.undone
    }

    // The app's own write takes on the table's state after it: the app's rule runs
    // in JS against the same table, as the Swift check program does.
    private fun appWrite(ledger: QadaLedger, step: JSONObject, stamp: String): QadaLedger {
        val fasts = step.optJSONArray("fasts")
        val totals = fasts?.let { QadaTotals(it.getInt(0), it.getInt(1), stamp) } ?: ledger.totals
        val rows = objectsOf(step.getJSONArray("rows")).map { row ->
            val id = row.getLong(0)
            val count = row.getInt(1)
            val status = row.getString(3)
            val old = ledger.rows.firstOrNull { it.id == id }
            when {
                old == null -> QadaRow(id, count, row.getString(2), status, stamp, stamp)
                old.count != count || old.status != status -> old.copy(count = count, status = status, updatedAt = stamp)
                else -> old
            }
        }
        return QadaLedger(totals, rows, maxOf(ledger.lastId, rows.maxOfOrNull { it.id } ?: 0))
    }

    private fun state(ledger: QadaLedger): String {
        val fasts = ledger.totals?.let { "[${it.missed},${it.completed}]" } ?: "null"
        val rows = ledger.rows.sortedBy { it.id }.joinToString(",") { "[${it.id},${it.count},${it.type},${it.status}]" }
        return "fasts=$fasts rows=$rows"
    }

    private fun expected(step: JSONObject): String {
        val fasts = step.optJSONArray("fasts")?.let { "[${it.getInt(0)},${it.getInt(1)}]" } ?: "null"
        val rows = objectsOf(step.getJSONArray("rows")).joinToString(",") {
            "[${it.getLong(0)},${it.getInt(1)},${it.getString(2)},${it.getString(3)}]"
        }
        return "fasts=$fasts rows=$rows"
    }

    private fun strings(array: JSONArray) = (0 until array.length()).map { array.getString(it) }
    private fun objects(array: JSONArray) = (0 until array.length()).map { array.getJSONObject(it) }
    private fun objectsOf(array: JSONArray) = (0 until array.length()).map { array.getJSONArray(it) }
}
