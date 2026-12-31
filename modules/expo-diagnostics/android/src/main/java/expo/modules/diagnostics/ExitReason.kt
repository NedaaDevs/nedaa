package expo.modules.diagnostics

import android.app.ApplicationExitInfo

// Names and sorts the reasons Android gives for ending a process. Uses only constants, which
// the compiler inlines, so android/scripts/ExitReportTest.kt can verify it without a device.
object ExitReason {
  // Above this module's compileSdk.
  private const val MEMORY_LIMITER = 17
  private const val ANOMALY = 18
  private const val MEMORY_LIMITER_NOTE = "MemoryLimiter"

  // Every exit has a kind: one left out would be a closed app with no line in the log.
  fun kind(reason: Int, sigkill: Boolean, description: String?): String = when (reason) {
    ApplicationExitInfo.REASON_CRASH,
    ApplicationExitInfo.REASON_CRASH_NATIVE,
    // The process died before it could run, which the user sees as a crash.
    ApplicationExitInfo.REASON_INITIALIZATION_FAILURE -> "crash"
    ApplicationExitInfo.REASON_ANR -> "anr"
    ApplicationExitInfo.REASON_LOW_MEMORY, MEMORY_LIMITER -> "memory"
    // Devices without LMK-death reporting surface low-memory kills as SIGKILL.
    ApplicationExitInfo.REASON_SIGNALED -> if (sigkill) "memory" else "other"
    ApplicationExitInfo.REASON_OTHER ->
      if (description?.contains(MEMORY_LIMITER_NOTE) == true) "memory" else "exit"
    ApplicationExitInfo.REASON_EXIT_SELF,
    ApplicationExitInfo.REASON_USER_REQUESTED,
    ApplicationExitInfo.REASON_USER_STOPPED,
    ApplicationExitInfo.REASON_PERMISSION_CHANGE,
    ApplicationExitInfo.REASON_PACKAGE_STATE_CHANGE,
    ApplicationExitInfo.REASON_PACKAGE_UPDATED -> "exit"
    else -> "other"
  }

  fun name(reason: Int): String = when (reason) {
    ApplicationExitInfo.REASON_UNKNOWN -> "unknown"
    ApplicationExitInfo.REASON_EXIT_SELF -> "exit-self"
    ApplicationExitInfo.REASON_SIGNALED -> "signalled"
    ApplicationExitInfo.REASON_LOW_MEMORY -> "low-memory"
    ApplicationExitInfo.REASON_CRASH -> "jvm-crash"
    ApplicationExitInfo.REASON_CRASH_NATIVE -> "native-crash"
    ApplicationExitInfo.REASON_ANR -> "anr"
    ApplicationExitInfo.REASON_INITIALIZATION_FAILURE -> "init-failure"
    ApplicationExitInfo.REASON_PERMISSION_CHANGE -> "permission-change"
    ApplicationExitInfo.REASON_EXCESSIVE_RESOURCE_USAGE -> "excessive-resource"
    ApplicationExitInfo.REASON_USER_REQUESTED -> "user-requested"
    ApplicationExitInfo.REASON_USER_STOPPED -> "user-stopped"
    ApplicationExitInfo.REASON_DEPENDENCY_DIED -> "dependency-died"
    ApplicationExitInfo.REASON_OTHER -> "system"
    ApplicationExitInfo.REASON_FREEZER -> "freezer"
    ApplicationExitInfo.REASON_PACKAGE_STATE_CHANGE -> "package-state-change"
    ApplicationExitInfo.REASON_PACKAGE_UPDATED -> "package-updated"
    MEMORY_LIMITER -> "memory-limiter"
    ANOMALY -> "anomaly"
    else -> "reason-$reason"
  }
}
