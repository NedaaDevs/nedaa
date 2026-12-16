package expo.modules.diagnostics

import android.app.ActivityManager
import android.app.NotificationManager
import android.content.Context
import android.media.AudioManager
import android.os.Build

/**
 * The phone settings that decide whether an alert is heard. Mirrors `NativeSoundState`
 * in ExpoDiagnostics.types.ts. Every read works without a permission.
 */
fun readSoundState(context: Context): Map<String, Any?> {
  val audio = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
  val notifications =
    context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
  val activity = context.getSystemService(Context.ACTIVITY_SERVICE) as ActivityManager

  fun volume(stream: Int) =
    mapOf("level" to audio.getStreamVolume(stream), "max" to audio.getStreamMaxVolume(stream))

  return mapOf(
    "ringer" to ringerName(audio.ringerMode),
    "doNotDisturb" to doNotDisturbName(notifications.currentInterruptionFilter),
    "notificationVolume" to volume(AudioManager.STREAM_NOTIFICATION),
    "ringVolume" to volume(AudioManager.STREAM_RING),
    "mediaVolume" to volume(AudioManager.STREAM_MUSIC),
    "backgroundRestricted" to
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.P) activity.isBackgroundRestricted else null,
  )
}

private fun ringerName(mode: Int): String = when (mode) {
  AudioManager.RINGER_MODE_NORMAL -> "normal"
  AudioManager.RINGER_MODE_VIBRATE -> "vibrate"
  AudioManager.RINGER_MODE_SILENT -> "silent"
  else -> "unknown"
}

// The filter names what still gets through, so ALL means Do Not Disturb is off.
private fun doNotDisturbName(filter: Int): String = when (filter) {
  NotificationManager.INTERRUPTION_FILTER_ALL -> "off"
  NotificationManager.INTERRUPTION_FILTER_PRIORITY -> "priority"
  NotificationManager.INTERRUPTION_FILTER_ALARMS -> "alarms"
  NotificationManager.INTERRUPTION_FILTER_NONE -> "total"
  else -> "unknown"
}
