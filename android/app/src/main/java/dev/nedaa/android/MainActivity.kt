package dev.nedaa.android
import expo.modules.splashscreen.SplashScreenManager

import android.content.Intent
import android.content.pm.ActivityInfo
import android.content.res.Configuration
import android.os.Build
import android.os.Bundle
import android.util.DisplayMetrics
import android.view.WindowManager

import com.facebook.react.ReactActivity
import com.facebook.react.ReactActivityDelegate
import com.facebook.react.defaults.DefaultNewArchitectureEntryPoint.fabricEnabled
import com.facebook.react.defaults.DefaultReactActivityDelegate

import expo.modules.ReactActivityDelegateWrapper

class MainActivity : ReactActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    // Set the theme to AppTheme BEFORE onCreate to support
    // coloring the background, status bar, and navigation bar.
    // This is required for expo-splash-screen.
    // setTheme(R.style.AppTheme);
    // @generated begin expo-splashscreen - expo prebuild (DO NOT MODIFY) sync-f3ff59a738c56c9a6119210cb55f0b613eb8b6af
    SplashScreenManager.registerOnActivity(this)
    // @generated end expo-splashscreen
    super.onCreate(null)

    // Too late for the splash: on Android 12 to 15 a tablet held sideways starts in the
    // manifest's portrait, then turns. The system sets the launch orientation first.
    applyOrientationLock(resources.configuration)
    handleAlarmIntent(intent)
  }

  // A fold changes the display without recreating the activity.
  override fun onConfigurationChanged(newConfig: Configuration) {
    super.onConfigurationChanged(newConfig)
    applyOrientationLock(newConfig)
  }

  /**
   * The manifest locks portrait. For an app targeting API 36, Android 16 ignores that lock
   * whenever the DISPLAY's smallest width is 600 dp or more, whatever the window's size.
   * Before Android 16 this lifts the lock on the same displays, so a tablet or an open
   * foldable rotates on every version and a phone, or a folded outer screen, stays upright.
   * A split-screen pane follows its display, as on Android 16.
   */
  private fun applyOrientationLock(config: Configuration) {
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.BAKLAVA) return

    val wanted = if (displaySmallestWidthDp(config) >= ROTATE_MIN_SMALLEST_WIDTH_DP) {
      ActivityInfo.SCREEN_ORIENTATION_UNSPECIFIED
    } else {
      ActivityInfo.SCREEN_ORIENTATION_PORTRAIT
    }
    // Set only on a change: the system may ignore an app that requests orientation in a loop.
    if (requestedOrientation != wanted) requestedOrientation = wanted
  }

  // The maximum window is the whole display area, even while the activity is in a split pane.
  private fun displaySmallestWidthDp(config: Configuration): Int {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) return config.smallestScreenWidthDp

    val bounds = windowManager.maximumWindowMetrics.bounds
    val density = config.densityDpi / DisplayMetrics.DENSITY_DEFAULT.toFloat()
    return (minOf(bounds.width(), bounds.height()) / density).toInt()
  }

  // singleTask delivers a warm alarm launch here rather than to onCreate.
  override fun onNewIntent(intent: Intent) {
    super.onNewIntent(intent)
    handleAlarmIntent(intent)
  }

  // Only the alarm screen may show over the lock screen; any other launch clears it.
  private fun handleAlarmIntent(intent: Intent?) {
    val isAlarm = intent?.data?.host == "alarm"

    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O_MR1) {
        setShowWhenLocked(isAlarm)
        setTurnScreenOn(isAlarm)
    } else {
        val flags = WindowManager.LayoutParams.FLAG_SHOW_WHEN_LOCKED or
            WindowManager.LayoutParams.FLAG_TURN_SCREEN_ON
        @Suppress("DEPRECATION")
        if (isAlarm) window.addFlags(flags) else window.clearFlags(flags)
    }
  }

  /**
   * Returns the name of the main component registered from JavaScript. This is used to schedule
   * rendering of the component.
   */
  override fun getMainComponentName(): String = "main"

  /**
   * Returns the instance of the [ReactActivityDelegate]. We use [DefaultReactActivityDelegate]
   * which allows you to enable New Architecture with a single boolean flags [fabricEnabled]
   */
  override fun createReactActivityDelegate(): ReactActivityDelegate {
    return ReactActivityDelegateWrapper(
          this,
          BuildConfig.IS_NEW_ARCHITECTURE_ENABLED,
          object : DefaultReactActivityDelegate(
              this,
              mainComponentName,
              fabricEnabled
          ){})
  }

  /**
    * Align the back button behavior with Android S
    * where moving root activities to background instead of finishing activities.
    * @see <a href="https://developer.android.com/reference/android/app/Activity#onBackPressed()">onBackPressed</a>
    */
  override fun onUserLeaveHint() {
      try {
          super.onUserLeaveHint()
      } catch (_: Throwable) {
          // ReactHost may be null when alarm full-screen intent cold-starts the activity
      }
  }

  override fun invokeDefaultOnBackPressed() {
      if (Build.VERSION.SDK_INT <= Build.VERSION_CODES.R) {
          if (!moveTaskToBack(false)) {
              // For non-root activities, use the default implementation to finish them.
              super.invokeDefaultOnBackPressed()
          }
          return
      }

      // Use the default back button implementation on Android S
      // because it's doing more than [Activity.moveTaskToBack] in fact.
      super.invokeDefaultOnBackPressed()
  }

  companion object {
    // Android's large-screen line (WindowManager.LARGE_SCREEN_SMALLEST_SCREEN_WIDTH_DP).
    private const val ROTATE_MIN_SMALLEST_WIDTH_DP = 600
  }
}
