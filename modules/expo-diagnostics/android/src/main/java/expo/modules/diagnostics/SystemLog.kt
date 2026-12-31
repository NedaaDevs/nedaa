package expo.modules.diagnostics

// The app's own lines from Android's log, kept per process so a crash can show what its
// process wrote last. Free of Android imports so scripts/SystemLogTest.kt can verify it.
class SystemLog private constructor(private val byPid: Map<Int, ArrayDeque<Line>>) {
  private class Line(val timeMs: Long, val text: String, var count: Int = 1)

  // Null when the log holds nothing for that process: Android overwrites old lines.
  fun tail(pid: Int, diedAtMs: Long): String? {
    // Android reuses process ids, so a line far from the death belongs to another process.
    val lines = byPid[pid].orEmpty()
      .filter { it.timeMs in (diedAtMs - WINDOW_BEFORE_MS)..(diedAtMs + WINDOW_AFTER_MS) }
      .takeLast(MAX_LINES)
    if (lines.isEmpty()) return null
    return lines.joinToString("\n", "system log (last ${lines.size} lines):\n") {
      offset(it.timeMs - diedAtMs) + " " + it.text + if (it.count > 1) " (×${it.count})" else ""
    }
  }

  private fun offset(ms: Long): String {
    val size = kotlin.math.abs(ms)
    return "${if (ms < 0) "-" else "+"}${size / 1000}.${(size % 1000).toString().padStart(3, '0')}s"
  }

  companion object {
    private const val MAX_LINES = 150
    // More than MAX_LINES, so a later process with the same id cannot push out an earlier one.
    private const val MAX_KEPT = 600
    private const val MAX_MESSAGE = 200
    private const val MAX_MESSAGE_INPUT = 1000
    private const val WINDOW_BEFORE_MS = 10 * 60 * 1000L
    private const val WINDOW_AFTER_MS = 5 * 1000L
    // JS console text is unmasked user-facing text, and the app log has its own record of it.
    private val JS_TAGS = setOf("ReactNativeJS", "ReactNative")
    private val KEPT_LEVELS = setOf("I", "W", "E", "F")

    // `logcat -v epoch`: seconds.millis pid tid level tag: message
    private val LINE = Regex("""^\s*(\d+)\.(\d{3})\s+(\d+)\s+\d+\s+([VDIWEF])\s+(.*?)\s*: (.*)$""")

    // The masks of src/utils/logEvent.ts. Addresses and paths mask the rest of the line
    // because file names can contain spaces.
    private val MASKS = listOf(
      Regex("""[a-z][a-z0-9+.-]*://.*$""", RegexOption.IGNORE_CASE) to "<url>",
      Regex("""(^|[\s(=:,\['"`>])[~.]?/.*$""") to "$1<path>",
      Regex("""\p{Nd}+([.,\u066B]\p{Nd}+)*""") to "<num>"
    )

    fun collect(lines: Sequence<String>): SystemLog {
      val byPid = HashMap<Int, ArrayDeque<Line>>()
      for (raw in lines) {
        val (seconds, millis, pid, level, tag, message) = LINE.find(raw)?.destructured ?: continue
        if (level !in KEPT_LEVELS || tag in JS_TAGS) continue
        val kept = byPid.getOrPut(pid.toIntOrNull() ?: continue) { ArrayDeque() }
        val timeMs = (seconds.toLongOrNull() ?: continue) * 1000 + millis.toLong()
        val text = "$level ${clean(tag)}: ${clean(message)}"
        val last = kept.lastOrNull()
        if (last?.text == text && timeMs - last.timeMs <= WINDOW_AFTER_MS) {
          last.count++
          continue
        }
        kept.addLast(Line(timeMs, text))
        if (kept.size > MAX_KEPT) kept.removeFirst()
      }
      return SystemLog(byPid)
    }

    fun clean(message: String): String =
      MASKS.fold(message.take(MAX_MESSAGE_INPUT)) { text, (pattern, mask) ->
        pattern.replace(text, mask)
      }.take(MAX_MESSAGE)
  }
}
