package expo.modules.diagnostics

// What was running when the process died: the build, the store it was made for, and the
// open screen. Free of Android imports so android/scripts/ExitReportTest.kt can verify it
// without a device.
object RunStamp {
  // The limit of ActivityManager.setProcessStateSummary, which throws past it.
  private const val MAX_BYTES = 128
  private val STAMP = Regex("build=(.+?) store=.*")

  // The build is written as JS labels it, so a reader can compare the two.
  fun text(version: String, store: String, screen: String?): String =
    "build=$version store=$store" + if (screen.isNullOrEmpty()) "" else " screen=$screen"

  // Cut by whole characters, so the last letter is never half of one.
  fun bytes(stamp: String): ByteArray {
    var kept = stamp
    while (kept.toByteArray().size > MAX_BYTES) kept = kept.dropLast(1)
    return kept.toByteArray()
  }

  fun read(bytes: ByteArray?): String? = bytes?.let { within(String(it, Charsets.UTF_8)) }

  fun within(line: String): String? = STAMP.find(line)?.value

  fun versionIn(line: String): String? = STAMP.find(line)?.groupValues?.get(1)
}
