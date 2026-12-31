package expo.modules.diagnostics

// Standalone verification for SystemLog (no Android unit-test target in this module).
// Run: kotlinc ../src/main/java/expo/modules/diagnostics/SystemLog.kt SystemLogTest.kt -include-runtime -d /tmp/system-log-test.jar && java -cp /tmp/system-log-test.jar expo.modules.diagnostics.SystemLogTestKt

private var failures = 0

private fun check(name: String, condition: Boolean, context: String = "") {
  println(if (condition) "  ok   $name" else "  FAIL $name $context")
  if (!condition) failures++
}

private const val PID = 1908
private const val DIED_AT = 1_798_678_381_475L

private fun line(seconds: String, tag: String, message: String, pid: Int = PID, level: String = "E") =
  "         $seconds  $pid  2724 $level $tag: $message"

private fun tail(vararg lines: String): String? =
  SystemLog.collect(lines.asSequence()).tail(PID, DIED_AT)

private fun testKeepsTheDeadProcess() {
  val text = tail(
    "--------- beginning of main",
    line("1798678380.100", "libc", "Fatal signal in thread"),
    line("1798678380.200", "Other", "someone else", pid = 4467),
    line("1798678380.300", "AlarmService", "Service stopped", level = "W")
  )
  check("keeps its own lines, oldest first", text == "system log (last 2 lines):\n-1.375s E libc: Fatal signal in thread\n-1.175s W AlarmService: Service stopped", "$text")
  check("a process with no line has no section", tail(line("1798678380.100", "libc", "x", pid = 4467)) == null)
  check("an empty log has no section", tail() == null)
}

private fun testTimeWindow() {
  val text = tail(
    line("1798678381.900", "libc", "just after"),
    line("1798678999.000", "libc", "a later process with the same id"),
    line("1798670000.000", "libc", "hours before")
  ).orEmpty()
  check("keeps a line written as it died", text.contains("+0.425s E libc: just after"), text)
  val straddling = tail(line("1798677781.000", "T", "again"), line("1798677782.000", "T", "again"))
  check("keeps a repeat that falls inside the window", straddling?.endsWith("-599.475s E T: again") == true, "$straddling")
  check("drops a later process with the same id", !text.contains("later process"))
  check("drops a line from long before", !text.contains("hours before"))
}

private fun testMasks() {
  fun masked(message: String) = tail(line("1798678380.100", "T", message)).orEmpty().substringAfter("E T: ")
  check("masks coordinates", masked("at 24.7136,46.6753 now") == "at <num> now", masked("at 24.7136,46.6753 now"))
  check("masks Arabic digits", masked("قيمة ٢٤٫٧") == "قيمة <num>", masked("قيمة ٢٤٫٧"))
  check("masks an address to the end", masked("open https://a.b/c?q=x y") == "open <url>")
  check("masks a path to the end", masked("missing /data/user/0/My File.mp3") == "missing <path>")
  check("keeps a class name", masked("at expo.modules.Foo\$Bar.run") == "at expo.modules.Foo\$Bar.run")
  check("cuts a long message", masked("a".repeat(5000)).length == 200)
  check("keeps a colon in the message", masked("java.lang.X: gone") == "java.lang.X: gone")
}

private fun testNoise() {
  val text = tail(
    line("1798678380.100", "ReactNativeJS", "'user text'", level = "I"),
    line("1798678380.110", "TrafficStats", "tagSocket(92)", level = "D"),
    line("1798678380.120", "SoLoader", "init", level = "V"),
    line("1798678380.130", "TrafficStats", "tagSocket failed"),
    line("1798678380.140", "WM-WorkerWrapper", "Worker result", level = "I")
  ).orEmpty()
  check("never carries JS console text", !text.contains("user text"))
  check("drops debug and verbose", !text.contains("tagSocket(") && !text.contains("SoLoader"))
  check("keeps an error whatever its tag", text.contains("tagSocket failed"))
  check("keeps info", text.contains("WM-WorkerWrapper"))
}

private fun testBounds() {
  val many = Array(1000) { line("1798678380.%03d".format(it), "T", "line-${('a' + it % 26)}") }
  val text = tail(*many).orEmpty()
  check("keeps the last lines only", text.lines().size == 151 && text.contains("last 150 lines"), "${text.lines().size}")
  check("ends with the newest", text.lines().last().startsWith("-0.476s"), text.lines().last())
  val repeated = Array(400) { line("1798678380.%03d".format(it), "T", "again") } 
  val folded = tail(line("1798678379.000", "First", "cause"), *repeated).orEmpty()
  check("a repeated line does not push out the cause", folded.contains("First: cause") && folded.contains("(×400)"), folded)
  check("a line of another shape is skipped", tail("garbage", "1 2 3", "") == null)
}

fun main() {
  testKeepsTheDeadProcess()
  testTimeWindow()
  testMasks()
  testNoise()
  testBounds()
  println(if (failures == 0) "\nall checks passed" else "\n$failures check(s) failed")
  if (failures > 0) kotlin.system.exitProcess(1)
}
