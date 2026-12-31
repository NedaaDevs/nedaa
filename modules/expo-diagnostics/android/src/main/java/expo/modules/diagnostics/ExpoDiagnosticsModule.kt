package expo.modules.diagnostics

import android.app.ActivityManager
import android.app.ApplicationExitInfo
import android.content.Context
import android.content.SharedPreferences
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.Process
import android.system.Os
import android.system.OsConstants
import androidx.work.WorkManager
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.CodedException
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.ByteArrayOutputStream
import java.io.File
import java.io.InputStream
import java.util.concurrent.ConcurrentHashMap
import kotlin.concurrent.thread

// Reads OS-recorded process-exit records and maps them to the shared NativeDiagnostic
// shape. Below API 30 there are no such records, so only the JVM crashes the app saved
// itself are reported. Peek/ack protocol: drain() returns records without consuming
// them; the cursor advances only when JS calls ack() after durably persisting the
// entries, so a crash in between replays the records instead of losing them.
class ExpoDiagnosticsModule : Module() {
  private val prefsName = "expo_diagnostics"
  private val cursorKey = "last_exit_ts"
  // An ANR trace or tombstone carries every thread's stack, and a hang is diagnosed from
  // the thread holding what the blocked one waits on — which can be any of them. Sized to
  // keep a whole trace; maxTraceBytes still bounds the read. base64Fallback keeps half of
  // this, because base64 inflates by a third.
  private val detailCap = 1024 * 1024
  // Stack files attached to drained entries, held until ack confirms the entry is
  // persisted. Keyed by ack token so an un-acked drain replays with its stack intact; an
  // exit timestamp can be shared by two exits, so each key holds a list.
  private val pendingRecords = ConcurrentHashMap<String, MutableList<File>>()
  // Upper bound on a single trace read; tombstones with memory dumps run to ~1MB.
  private val maxTraceBytes = 2 * 1024 * 1024
  // Kinds that carry the system log. Memory kills are routine, and their log explains nothing.
  private val faultKinds = setOf("crash", "anr")

  override fun definition() = ModuleDefinition {
    Name("ExpoDiagnostics")

    // On a thread of its own: reading the system log can take seconds, and every async
    // function in the app shares one handler thread.
    AsyncFunction("drain") { promise: Promise ->
      thread(name = "diagnostics-drain") {
        try {
          promise.resolve(drain())
        } catch (e: Exception) {
          promise.reject(CodedException("ERR_DRAIN", e.message ?: "drain failed", e))
        }
      }
    }

    AsyncFunction("ack") { tokens: List<String> ->
      ack(tokens)
    }

    // Resolved from the future's own callback rather than by waiting on it: every async
    // function in the app shares one handler thread, so blocking here stalls all of them.
    AsyncFunction("readBackgroundWorkerQueue") { promise: Promise ->
      val context = appContext.reactContext
      if (context == null) {
        promise.reject(CodedException("ERR_NO_CONTEXT", "No context", null))
        return@AsyncFunction
      }
      try {
        val future = WorkManager.getInstance(context)
          .getWorkInfosForUniqueWork(BACKGROUND_WORKER_UNIQUE_NAME)
        future.addListener({
          try {
            promise.resolve(summarizeBackgroundWorkerQueue(future.get()))
          } catch (e: Exception) {
            promise.reject(CodedException("ERR_WORK_QUERY", e.message ?: "query failed", e))
          }
        }, { it.run() })
      } catch (e: Exception) {
        // WorkManager throws when it was never initialised for this process.
        promise.reject(CodedException("ERR_WORK_MANAGER", e.message ?: "unavailable", e))
      }
    }

    Function("readSoundState") {
      val context = appContext.reactContext
        ?: throw CodedException("ERR_NO_CONTEXT", "No context", null)
      readSoundState(context)
    }

    Function("processId") { Process.myPid() }

    AsyncFunction("setScreen") { screen: String ->
      appContext.reactContext?.let { RunState.showScreen(it, screen) }
    }

    // Raise a real SIGSEGV so debuggerd writes a tombstone and the next launch sees
    // REASON_CRASH_NATIVE — exercises the TombstoneParser path end-to-end. (A JVM
    // throw would record plain REASON_CRASH, which has no tombstone.)
    Function("testNativeCrash") {
      Os.kill(Process.myPid(), OsConstants.SIGSEGV)
    }

    // Block the main thread past the input-dispatch timeout to record REASON_ANR.
    Function("testAnr") {
      Handler(Looper.getMainLooper()).post {
        Thread.sleep(10_000)
      }
    }

    // Throw an unhandled exception off the JS thread so the recorded stack, the
    // REASON_CRASH exit record, and their pid match can be checked end-to-end.
    Function("testJvmCrash") {
      Handler(Looper.getMainLooper()).post {
        throw IllegalStateException("expo-diagnostics test JVM crash")
      }
    }
  }

  private fun prefs(): SharedPreferences? =
    appContext.reactContext?.getSharedPreferences(prefsName, Context.MODE_PRIVATE)

  private fun drain(): List<Map<String, Any?>> {
    val context = appContext.reactContext ?: return emptyList()
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return drainSavedRecords(context)

    val am = context.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager
      ?: return emptyList()
    val prefs = prefs() ?: return emptyList()
    // Bound the stack-record directory here rather than at process start, where the
    // filesystem work would sit on the main thread of every launch.
    JvmCrashRecorder.prune(context)
    // maxNum=0 returns every retained record, so a backlog larger than one page
    // cannot slip past the cursor unseen.
    val records = am.getHistoricalProcessExitReasons(context.packageName, 0, 0)

    // First run (no cursor yet): seed to the newest existing exit and report nothing, so
    // pre-install / pre-update history is not replayed as fresh crashes.
    if (!prefs.contains(cursorKey)) {
      val newest = records.maxOfOrNull { it.timestamp } ?: 0L
      prefs.edit().putLong(cursorKey, newest).apply()
      return emptyList()
    }

    val cursor = prefs.getLong(cursorKey, 0L)
    val installedAt = installedAt(context)
    val systemLog = lazy { SystemLogReader.read() }
    val out = ArrayList<Map<String, Any?>>()
    for (info in records) {
      if (info.timestamp <= cursor) continue
      out.add(toEntry(info, installedAt, systemLog))
    }
    return out
  }

  private fun installedAt(context: Context): Long =
    context.packageManager.getPackageInfo(context.packageName, 0).lastUpdateTime

  // Newest first, the order the platform returns exit records in.
  private fun drainSavedRecords(context: Context): List<Map<String, Any?>> {
    JvmCrashRecorder.prune(context)
    val installedAt = installedAt(context)
    val systemLog = lazy { SystemLogReader.read() }
    return JvmCrashRecorder.records(context)
      .mapNotNull { file ->
        val text = JvmCrashRecorder.read(file) ?: return@mapNotNull null
        val entry = JvmCrashFormatter.savedEntry(file.name, text, installedAt)
          ?: return@mapNotNull null
        pendingRecords[file.name] = mutableListOf(file)
        val pid = JvmCrashFormatter.pidFromName(file.name) ?: return@mapNotNull entry
        entry + ("detail" to withSystemLog(text, systemLog, pid, entry["timestamp"] as Long))
      }
      .sortedByDescending { it["timestamp"] as Long }
  }

  // Tokens are exit timestamps, or file names for records reported on their own.
  private fun ack(tokens: List<String>) {
    if (!advanceCursor(tokens)) return
    // A stack file is dead weight once its entry is persisted and will not be drained again.
    for (token in tokens) {
      pendingRecords.remove(token)?.forEach { it.delete() }
    }
  }

  // Moves the cursor past every acknowledged exit. True when there is none to move past.
  private fun advanceCursor(tokens: List<String>): Boolean {
    val maxTs = tokens.mapNotNull { it.toLongOrNull() }.maxOrNull() ?: return true
    val prefs = prefs() ?: return false
    // commit(), not apply(): apply() reports no failure and writes the cursor to disk in
    // the background. If the process died before that landed, the cursor would roll back
    // to a record whose stack file this method had already deleted.
    return maxTs <= prefs.getLong(cursorKey, 0L) || prefs.edit().putLong(cursorKey, maxTs).commit()
  }

  private fun toEntry(
    info: ApplicationExitInfo,
    installedAt: Long,
    systemLog: Lazy<SystemLog>
  ): Map<String, Any?> {
    val stamp = RunStamp.read(info.processStateSummary)
    val version = stamp?.let { RunStamp.versionIn(it) }
      ?: JvmCrashFormatter.EARLIER_BUILD.takeIf { info.timestamp < installedAt }
    // Reason and importance are spelled out: the bare integers say nothing to whoever
    // reads a shared report, and they decide what the crash even was.
    val summary = "exit reason=${info.reason} (${ExitReason.name(info.reason)}) " +
      "status=${info.status} importance=${info.importance} " +
      "(${importanceName(info.importance)}) pid=${info.pid} " +
      "${stamp ?: version?.let { "($it)" }.orEmpty()} desc=${info.description ?: ""}"
    val sigkill = info.status == OsConstants.SIGKILL
    // Any exit may carry an attached trace (e.g. a recovered-ANR dump left on a later
    // exit), so reading is attempted for every kind. ANR and recovered traces are plain
    // text; native-crash traces are a binary tombstone protobuf that must be decoded,
    // never read as text. The platform never supplies a Java exception stack, so a JVM
    // crash reads the record the process wrote as the exception unwound — falling back to
    // the attached trace, which on such an exit is a recovered-ANR dump.
    val detail: String? = try {
      when (info.reason) {
        ApplicationExitInfo.REASON_CRASH_NATIVE ->
          info.traceInputStream?.use { readCapped(it) }?.let { bytes ->
            TombstoneParser.format(bytes)?.let { truncate(it) } ?: base64Fallback(bytes)
          }
        ApplicationExitInfo.REASON_CRASH -> jvmRecord(info) ?: readTrace(info)
        else -> readTrace(info)
      }
    } catch (e: Exception) {
      null
    }
    val kind = ExitReason.kind(info.reason, sigkill, info.description)
    return mapOf(
      "id" to "${info.timestamp}:${info.pid}",
      "kind" to kind,
      "timestamp" to info.timestamp,
      "summary" to summary,
      "detail" to if (kind in faultKinds) {
        withSystemLog(detail, systemLog, info.pid, info.timestamp)
      } else {
        detail
      },
      "ackToken" to info.timestamp.toString(),
      "appVersion" to version
    )
  }

  // After the stack, which names the fault: the log only shows what led to it. A long
  // stack gives up its end, so the log still fits.
  private fun withSystemLog(
    detail: String?,
    systemLog: Lazy<SystemLog>,
    pid: Int,
    diedAt: Long
  ): String? {
    val log = systemLog.value.tail(pid, diedAt) ?: return detail
    val room = detailCap - log.toByteArray().size - 1
    return listOfNotNull(detail?.let { truncate(it, room) }, log).joinToString("\n")
  }

  private fun readTrace(info: ApplicationExitInfo): String? =
    info.traceInputStream?.use { String(readCapped(it), Charsets.UTF_8) }?.let { truncate(it) }

  // Matched by pid: the recorder names its file after the process that died, so a backlog
  // of exits cannot attach one crash's stack to another's record. The file is kept until
  // ack, so a drain that never reaches JS replays with its stack.
  private fun jvmRecord(info: ApplicationExitInfo): String? {
    val context = appContext.reactContext ?: return null
    val file = JvmCrashRecorder.recordFor(context, info.pid, info.timestamp) ?: return null
    val text = JvmCrashRecorder.read(file) ?: return null
    pendingRecords.getOrPut(info.timestamp.toString()) { mutableListOf() }.add(file)
    return truncate(text)
  }

  // Importance separates a crash the user watched from one in a process the system had
  // already parked, which points at completely different code.
  private fun importanceName(importance: Int): String = when (importance) {
    ActivityManager.RunningAppProcessInfo.IMPORTANCE_FOREGROUND -> "foreground"
    ActivityManager.RunningAppProcessInfo.IMPORTANCE_FOREGROUND_SERVICE -> "foreground-service"
    ActivityManager.RunningAppProcessInfo.IMPORTANCE_VISIBLE -> "visible"
    ActivityManager.RunningAppProcessInfo.IMPORTANCE_PERCEPTIBLE -> "perceptible"
    ActivityManager.RunningAppProcessInfo.IMPORTANCE_SERVICE -> "service"
    ActivityManager.RunningAppProcessInfo.IMPORTANCE_CACHED -> "cached"
    ActivityManager.RunningAppProcessInfo.IMPORTANCE_GONE -> "gone"
    else -> "importance-$importance"
  }

  // Unparseable tombstone: keep the raw bytes decodable offline against AOSP's
  // tombstone.proto instead of dropping them. A protobuf prefix decodes cleanly up to
  // the cut, so partial keeps are marked but still useful.
  private fun base64Fallback(bytes: ByteArray): String {
    val kept = minOf(bytes.size, detailCap / 2)
    val partial = if (kept < bytes.size) " first ${kept}B of ${bytes.size}B" else " ${bytes.size}B"
    return "tombstone protobuf (unparsed,$partial) base64:\n" +
      android.util.Base64.encodeToString(bytes.copyOf(kept), android.util.Base64.NO_WRAP)
  }

  private fun readCapped(stream: InputStream): ByteArray {
    val out = ByteArrayOutputStream()
    val buf = ByteArray(64 * 1024)
    while (out.size() < maxTraceBytes) {
      val n = stream.read(buf, 0, minOf(buf.size, maxTraceBytes - out.size()))
      if (n < 0) break
      out.write(buf, 0, n)
    }
    return out.toByteArray()
  }

  private fun truncate(s: String, cap: Int = detailCap): String {
    val bytes = s.toByteArray()
    if (bytes.size <= cap) return s
    val marker = "\n…[truncated]"
    return String(bytes, 0, cap - marker.toByteArray().size, Charsets.UTF_8) + marker
  }
}
