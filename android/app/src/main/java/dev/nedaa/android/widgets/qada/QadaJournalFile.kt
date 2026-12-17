package dev.nedaa.android.widgets.qada

import android.content.Context
import android.util.Log
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import java.io.File
import java.io.FileOutputStream
import java.io.IOException

/** `files/widgets/qada-ops.json`: written only here, read by the app. */
object QadaJournalFile {
    private const val TAG = "QadaJournalFile"
    private const val DIR = "widgets"
    private const val FILE = "qada-ops.json"

    // Taps run one at a time, so a double tap reads the first tap's journal.
    private val lock = Mutex()

    /** The journal to draw; an unreadable file draws as empty. */
    fun read(context: Context): QadaJournal = try {
        QadaJournalJson.read(text(file(context)))
    } catch (e: IOException) {
        Log.w(TAG, "journal unreadable", e)
        QadaJournal()
    }

    /** Applies [change] to the stored journal; null from it writes nothing. */
    suspend fun change(context: Context, change: suspend (QadaJournal) -> QadaJournal?): QadaJournal? = lock.withLock {
        val file = file(context)
        try {
            // A file that cannot be read refuses the tap, so its taps are never overwritten.
            val next = change(QadaJournalJson.read(text(file))) ?: return@withLock null
            write(file, QadaJournalJson.write(next))
            next
        } catch (e: IOException) {
            Log.w(TAG, "journal not changed", e)
            null
        }
    }

    // A rename in one folder is atomic: a reader sees the old file or the new one.
    private fun write(file: File, text: String) {
        file.parentFile?.mkdirs()
        val tmp = File(file.parentFile, "$FILE.tmp")
        FileOutputStream(tmp).use {
            it.write(text.toByteArray(Charsets.UTF_8))
            it.fd.sync()
        }
        if (!tmp.renameTo(file)) throw IOException("rename failed")
    }

    private fun text(file: File): String? = if (file.exists()) file.readText() else null

    private fun file(context: Context) = File(File(context.filesDir, DIR), FILE)
}
