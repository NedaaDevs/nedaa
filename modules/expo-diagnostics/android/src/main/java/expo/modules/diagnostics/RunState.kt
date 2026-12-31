package expo.modules.diagnostics

import android.app.ActivityManager
import android.content.Context
import android.os.Build

// Keeps the stamp of the running process where a crash can still reach it: in memory for
// the JVM crash record, and with the system, which returns it on the exit record.
object RunState {
  @Volatile
  var stamp: String? = null
    private set

  private var version: String? = null

  // Runs on the main thread at process start, so it does one package lookup and no disk work.
  fun start(context: Context) {
    val info = context.packageManager.getPackageInfo(context.packageName, 0)
    @Suppress("DEPRECATION")
    val build = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) info.longVersionCode
      else info.versionCode.toLong()
    version = "${info.versionName} ($build)"
    showScreen(context, null)
  }

  // Takes a route pattern, never a concrete route: a value in it could name a place.
  fun showScreen(context: Context, screen: String?) {
    val text = RunStamp.text(version ?: return, BuildConfig.STORE, screen)
    stamp = text
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return
    val am = context.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager
    am?.setProcessStateSummary(RunStamp.bytes(text))
  }
}
