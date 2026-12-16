package expo.modules.alarm

import android.app.ActivityManager
import android.app.usage.UsageStatsManager
import android.content.Context
import android.os.Build
import android.os.PowerManager

// The system settings that can stop the app in the background. A manufacturer's
// own launch manager has no public API, so it is not in here.
object PowerState {

    fun describe(context: Context): String {
        val power = context.getSystemService(Context.POWER_SERVICE) as PowerManager
        val state = "batteryExempt=${power.isIgnoringBatteryOptimizations(context.packageName)}" +
            " powerSave=${power.isPowerSaveMode} deviceIdle=${power.isDeviceIdleMode}"
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.P) return state

        val activity = context.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager
        val usage = context.getSystemService(Context.USAGE_STATS_SERVICE) as UsageStatsManager
        return "$state backgroundRestricted=${activity.isBackgroundRestricted}" +
            " standbyBucket=${usage.appStandbyBucket}"
    }
}
