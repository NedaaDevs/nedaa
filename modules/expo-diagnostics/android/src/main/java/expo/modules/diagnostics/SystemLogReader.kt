package expo.modules.diagnostics

import java.util.concurrent.TimeUnit
import kotlin.concurrent.thread

// Runs `logcat`, which gives an app its own lines without a permission, dead processes
// included. A device that refuses it gives an empty log.
object SystemLogReader {
  private const val TIMEOUT_MS = 3_000L
  private val COMMAND = listOf("logcat", "-d", "-v", "epoch", "-b", "main,system,crash")

  fun read(): SystemLog = try {
    val process = ProcessBuilder(COMMAND).redirectErrorStream(true).start()
    // The read below has no timeout of its own: ending the process ends it.
    val watchdog = thread(isDaemon = true, name = "diagnostics-logcat") {
      try {
        TimeUnit.MILLISECONDS.sleep(TIMEOUT_MS)
        process.destroy()
      } catch (_: InterruptedException) {
        // The log was read in time.
      }
    }
    try {
      process.inputStream.bufferedReader().useLines { SystemLog.collect(untilClosed(it)) }
    } finally {
      watchdog.interrupt()
      process.destroy()
    }
  } catch (_: Exception) {
    SystemLog.collect(emptySequence())
  }

  // Ending the process mid-read throws, and the lines read before that are still good.
  private fun untilClosed(lines: Sequence<String>): Sequence<String> = sequence {
    val source = lines.iterator()
    while (true) {
      val next = try {
        if (source.hasNext()) source.next() else null
      } catch (_: java.io.IOException) {
        null
      }
      yield(next ?: break)
    }
  }
}
