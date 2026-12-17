package dev.nedaa.android.widgets.qada

import android.content.Context
import androidx.glance.GlanceId
import androidx.glance.action.ActionParameters
import androidx.glance.appwidget.action.ActionCallback
import dev.nedaa.android.widgets.common.WidgetRedraw
import dev.nedaa.android.widgets.common.Snapshot
import dev.nedaa.android.widgets.common.SnapshotQada
import dev.nedaa.android.widgets.common.WidgetSnapshot
import kotlinx.coroutines.delay

/** "Record a day" on the Qada widget. */
class QadaRecordAction : ActionCallback {
    override suspend fun onAction(context: Context, glanceId: GlanceId, parameters: ActionParameters) =
        QadaTaps.tap(context, QadaJournalRule::record)
}

/** Undo of the widget's last record. */
class QadaUndoAction : ActionCallback {
    override suspend fun onAction(context: Context, glanceId: GlanceId, parameters: ActionParameters) =
        QadaTaps.tap(context, QadaJournalRule::undo)
}

internal object QadaTaps {
    /** The instant the Undo offer ends, for the redraw that takes it away. */
    fun offerEnd(context: Context, now: Long): Long? =
        QadaRecordRule.offerEndRedraw(QadaJournalFile.read(context).last, now)

    // The clock and the snapshot are read under the journal's lock, so taps keep one order.
    // A refused tap still redraws, so the widget shows what the journal holds.
    suspend fun tap(context: Context, change: (QadaLedger, QadaJournal, Long) -> QadaJournal?) {
        QadaJournalFile.change(context) { stored ->
            val now = System.currentTimeMillis()
            val qada = snapshot(context)
            val drawn = QadaJournalRule.drawn(qada?.ledger, qada?.widgetOpsApplied ?: 0L, stored)
                ?: return@change null
            change(drawn.ledger, drawn.journal, now)
        }
        val now = System.currentTimeMillis()
        WidgetRedraw.all(context, QadaWidget(), now)
        QadaWorker.scheduleUpdate(context, QadaWorker.waitAfter(context, now))
    }

    /** Drops the taps the app has written, under the journal's lock. */
    suspend fun prune(context: Context) {
        QadaJournalFile.change(context) { stored ->
            val applied = snapshot(context)?.widgetOpsApplied ?: return@change null
            QadaJournalRule.since(stored, applied).takeIf { it != stored }
        }
    }

    // The app's writer replaces the snapshot with a delete and a rename; a read
    // inside that gap reads again.
    suspend fun snapshot(context: Context): SnapshotQada? {
        repeat(SNAPSHOT_TRIES - 1) {
            WidgetSnapshot.load(context)?.let { return it.qada }
            delay(SNAPSHOT_RETRY_MS)
        }
        return WidgetSnapshot.load(context)?.qada
    }

    private const val SNAPSHOT_TRIES = 3
    private const val SNAPSHOT_RETRY_MS = 50L
}

/** The snapshot for each redraw; a failed read in the app's rename gap keeps the last. */
internal class QadaSnapshotRead(private var last: SnapshotQada?) {
    fun next(loaded: Snapshot?): SnapshotQada? {
        if (loaded != null) last = loaded.qada
        return last
    }
}
