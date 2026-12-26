package dev.nedaa.android.widgets.common

import android.content.Context
import java.io.File
import java.io.RandomAccessFile

internal enum class WidgetDiagnosticEvent(val wireName: String, val level: String) {
    SNAPSHOT_MISSING("widgets.snapshot_missing", "WARN"),
    SNAPSHOT_BROKEN("widgets.snapshot_broken", "WARN"),
    SNAPSHOT_OLD("widgets.snapshot_old", "WARN"),
    EDGE_NO_MANAGER("widgets.edge_no_manager", "WARN"),
    EDGE_NO_EDGE("widgets.edge_no_edge", "INFO"),
    EDGE_CANCELLED("widgets.edge_cancelled", "INFO"),
    EDGE_SCHEDULED("widgets.edge_scheduled", "INFO"),
    EDGE_REFUSED("widgets.edge_refused", "WARN"),
    EDGE_UPDATE_FAILED("widgets.edge_update_failed", "WARN"),
    EDGE_REDRAW_FAILED("widgets.edge_redraw_failed", "WARN"),
    EDGE_FALLBACK_FAILED("widgets.edge_fallback_failed", "WARN"),
}

internal class WidgetDiagnosticLog(private val file: File) {
    fun record(
        event: WidgetDiagnosticEvent,
        durationMs: Long? = null,
        wake: Boolean? = null,
        error: Throwable? = null,
    ) {
        runCatching {
            val line = buildString {
                append(System.currentTimeMillis()).append(" [").append(event.level).append("] ").append(event.wireName)
                if (durationMs != null) append(" durationMs=").append(durationMs)
                if (wake != null) append(" wake=").append(wake)
                error?.message?.let { append(" error.message=\"").append(cleanMessage(it)).append('"') }
                append('\n')
            }.toByteArray(Charsets.UTF_8)
            synchronized(lock) {
                RandomAccessFile(file, "rw").use { output ->
                    // Start a fresh generation at the cap.
                    if (output.length() > MAX_BYTES - line.size) output.setLength(0)
                    output.seek(output.length())
                    output.write(line)
                }
            }
        }
    }

    companion object {
        internal const val FILE_NAME = "widget-diagnostics.log"
        internal const val MAX_BYTES = 16 * 1024L
        private val lock = Any()

        // A pattern the device rejects costs the message, never the process.
        internal fun cleanMessage(message: String): String = runCatching {
            message.take(1000)
                .replace(Patterns.whitespace, " ").trim()
                .replace(Patterns.address, "<url>")
                .replace(Patterns.path, "$1<path>")
                .replace(Patterns.digits, "<num>")
                .replace('"', '\'')
                .take(200)
        }.getOrDefault("")

        fun record(
            context: Context,
            event: WidgetDiagnosticEvent,
            durationMs: Long? = null,
            wake: Boolean? = null,
            error: Throwable? = null,
        ) {
            runCatching {
                WidgetDiagnosticLog(File(context.filesDir, FILE_NAME)).record(event, durationMs, wake, error)
            }
        }
    }
}

// Compiled on first use, inside cleanMessage's runCatching.
private object Patterns {
    // \p{Z} adds the Unicode spaces; Android rejects the inline (?U) flag.
    val whitespace = Regex("""[\s\p{Z}]+""")
    val address = Regex("""[a-z][a-z0-9+.-]*://.*$""", RegexOption.IGNORE_CASE)
    val path = Regex("""(^|[\s(=:,\[>"'])(?:[a-zA-Z]:[\\/]|\\\\|[~.]?/|\.\.\/).*$""")
    val digits = Regex("""\p{Nd}+(?:[.,\u066B]\p{Nd}+)*""")
}
