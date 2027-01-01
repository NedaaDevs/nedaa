package expo.modules.fossplatform

import android.content.Context
import android.os.Build
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** Names the app that installed this one. */
class ExpoInstallSourceModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("ExpoInstallSource")

    Function("installerPackageName") {
      val context = appContext.reactContext ?: throw Exceptions.ReactContextLost()
      installerOf(context)
    }
  }

  // Null for a sideloaded APK, and when the read fails.
  private fun installerOf(context: Context): String? = try {
    val packageManager = context.packageManager
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
      packageManager.getInstallSourceInfo(context.packageName).installingPackageName
    } else {
      @Suppress("DEPRECATION")
      packageManager.getInstallerPackageName(context.packageName)
    }
  } catch (error: Exception) {
    null
  }
}
