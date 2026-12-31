package expo.modules.diagnostics

import android.app.ApplicationExitInfo as Exit

// Standalone verification for RunStamp and ExitReason (no Android unit-test target in this
// module). android.jar is needed to compile only: its constants are inlined.
// Run: kotlinc -cp $ANDROID_HOME/platforms/android-35/android.jar ../src/main/java/expo/modules/diagnostics/{RunStamp,ExitReason}.kt ExitReportTest.kt -include-runtime -d /tmp/exit-report-test.jar && java -cp /tmp/exit-report-test.jar expo.modules.diagnostics.ExitReportTestKt

private var failures = 0

private fun check(name: String, condition: Boolean) {
  println(if (condition) "  ok   $name" else "  FAIL $name")
  if (!condition) failures++
}

private const val VERSION = "3.0.1 (596)"

private fun testStampSaysWhatRan() {
  val stamp = RunStamp.text(VERSION, "google", "(tabs)/quran")
  check("names build, store and screen", stamp == "build=3.0.1 (596) store=google screen=(tabs)/quran")
  check("no screen before the first one shows", RunStamp.text(VERSION, "huawei", null) == "build=3.0.1 (596) store=huawei")
  check("an empty screen is no screen", RunStamp.text(VERSION, "huawei", "") == "build=3.0.1 (596) store=huawei")
}

private fun testVersionIsReadBack() {
  check("reads its own build", RunStamp.versionIn(RunStamp.text(VERSION, "google", "x")) == VERSION)
  check("reads it without a screen", RunStamp.versionIn(RunStamp.text(VERSION, "google", null)) == VERSION)
  check("reads a beta name", RunStamp.versionIn(RunStamp.text("3.1.0-beta 2 (7)", "google", null)) == "3.1.0-beta 2 (7)")
  check("reads it inside a record header", RunStamp.versionIn("jvm-crash pid=1 at x ${RunStamp.text(VERSION, "google", null)}") == VERSION)
  check("no stamp, no build", RunStamp.versionIn("jvm-crash pid=1 thread=main at x") == null)
}

// Android rejects a longer state with an exception.
private fun testStampFitsTheSystemLimit() {
  val bytes = RunStamp.bytes(RunStamp.text(VERSION, "google", "settings/é".repeat(40)))
  check("stays within 128 bytes", bytes.size <= 128)
  val text = RunStamp.read(bytes)
  check("a cut stamp keeps its build", text != null && RunStamp.versionIn(text) == VERSION)
  check("a cut stamp has no broken letter", text != null && !text.contains('\uFFFD'))
  check("bytes from elsewhere are no stamp", RunStamp.read(byteArrayOf(1, 2, 3)) == null)
  check("no bytes are no stamp", RunStamp.read(null) == null)
}

private fun kind(reason: Int, description: String? = null, sigkill: Boolean = false) =
  ExitReason.kind(reason, sigkill, description)

private fun testFaultsKeepTheirKind() {
  check("jvm crash", kind(Exit.REASON_CRASH) == "crash")
  check("native crash", kind(Exit.REASON_CRASH_NATIVE) == "crash")
  check("failed start", kind(Exit.REASON_INITIALIZATION_FAILURE) == "crash")
  check("anr", kind(Exit.REASON_ANR) == "anr")
  check("low memory", kind(Exit.REASON_LOW_MEMORY) == "memory")
  check("sigkill", kind(Exit.REASON_SIGNALED, sigkill = true) == "memory")
  check("another signal", kind(Exit.REASON_SIGNALED) == "other")
  check("too many resources", kind(Exit.REASON_EXCESSIVE_RESOURCE_USAGE) == "other")
}

private fun testMemoryLimitKills() {
  check("reason 17 is memory", kind(17) == "memory")
  check("the limiter under the catch-all reason is memory", kind(Exit.REASON_OTHER, "MemoryLimiter:AnonSwap") == "memory")
  check("reason 17 has a name", ExitReason.name(17) == "memory-limiter")
}

private fun testRoutineExits() {
  val routine = mapOf(
    Exit.REASON_EXIT_SELF to "exit-self",
    Exit.REASON_USER_REQUESTED to "user-requested",
    Exit.REASON_USER_STOPPED to "user-stopped",
    Exit.REASON_PERMISSION_CHANGE to "permission-change",
    Exit.REASON_PACKAGE_STATE_CHANGE to "package-state-change",
    Exit.REASON_PACKAGE_UPDATED to "package-updated",
    Exit.REASON_OTHER to "system"
  )
  routine.forEach { (reason, name) ->
    check("$name is a routine exit", kind(reason, "empty for 1800s") == "exit")
    check("$name is named", ExitReason.name(reason) == name)
  }
}

private fun testUnusualExits() {
  val unusual = mapOf(
    Exit.REASON_UNKNOWN to "unknown",
    Exit.REASON_DEPENDENCY_DIED to "dependency-died",
    Exit.REASON_FREEZER to "freezer",
    18 to "anomaly",
    99 to "reason-99"
  )
  unusual.forEach { (reason, name) ->
    check("$name is worth a look", kind(reason) == "other")
    check("$name is named", ExitReason.name(reason) == name)
  }
}

fun main() {
  println("RunStamp and ExitReason")
  testStampSaysWhatRan()
  testVersionIsReadBack()
  testStampFitsTheSystemLimit()
  testFaultsKeepTheirKind()
  testMemoryLimitKills()
  testRoutineExits()
  testUnusualExits()
  if (failures > 0) {
    println("$failures check(s) failed")
    kotlin.system.exitProcess(1)
  }
  println("all checks passed")
}
