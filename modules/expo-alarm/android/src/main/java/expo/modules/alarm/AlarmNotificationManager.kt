package expo.modules.alarm

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import androidx.core.app.NotificationCompat

// The app provides the same monochrome mark used by its other notifications.
internal fun Context.nedaaNotificationIcon(): Int =
    resources.getIdentifier("notification_icon", "drawable", packageName)
        .takeIf { it != 0 } ?: android.R.drawable.ic_lock_idle_alarm

class AlarmNotificationManager(private val context: Context) {

    companion object {
        const val CHANNEL_ID = "nedaa_alarm_channel"
        private const val CHANNEL_NAME = "Prayer Alarms"
        const val NOTIFICATION_ID = 9001
        const val OVERLAY_NOTIFICATION_ID = 9003
        const val OVERLAY_CHANNEL_ID = "alarm_overlay_channel"
    }

    fun createOverlayChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return
        val channel = NotificationChannel(
            OVERLAY_CHANNEL_ID,
            "Alarm Overlay",
            NotificationManager.IMPORTANCE_LOW
        ).apply {
            description = "Shows alarm overlay"
            setShowBadge(false)
        }
        val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        manager.createNotificationChannel(channel)
    }

    // A silent notice with no full-screen intent, for a start that rings nothing.
    fun buildSilentStartNotification(): Notification {
        createOverlayChannel()
        return NotificationCompat.Builder(context, OVERLAY_CHANNEL_ID)
            .setSmallIcon(context.nedaaNotificationIcon())
            .setContentTitle(context.getString(R.string.overlay_notification_title))
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setSilent(true)
            .build()
    }

    fun createNotificationChannel() {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return

        val channel = NotificationChannel(
            CHANNEL_ID,
            AlarmCopy.text(context, "channelName", CHANNEL_NAME),
            NotificationManager.IMPORTANCE_HIGH
        ).apply {
            description = AlarmCopy.text(context, "channelDescription", "Alarms for Fajr and Friday prayer")
            setBypassDnd(true)
            enableVibration(false)
            setSound(null, null)
            lockscreenVisibility = NotificationCompat.VISIBILITY_PUBLIC
            setShowBadge(true)
        }

        val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        manager.createNotificationChannel(channel)
    }

    fun buildAlarmNotification(
        alarmId: String,
        alarmType: String,
        title: String
    ): NotificationCompat.Builder {
        createNotificationChannel()

        val pendingIntent = buildAlarmPendingIntent(alarmId, alarmType)

        val builder = NotificationCompat.Builder(context, CHANNEL_ID)
            .setSmallIcon(context.nedaaNotificationIcon())
            .setContentTitle(title)
            .setContentText(AlarmCopy.text(context, "notificationBody", "Tap to stop the alarm"))
            .setPriority(NotificationCompat.PRIORITY_MAX)
            .setCategory(NotificationCompat.CATEGORY_ALARM)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)
            .setOngoing(true)
            .setAutoCancel(false)
            .setLocalOnly(true)
            .setContentIntent(pendingIntent)
            .setSound(null)

        // With overlay permission the native overlay is the challenge, and the full-screen
        // intent only wakes the screen and asks to unlock, since the keyguard hides overlays.
        // Without it, the app's alarm screen is the challenge.
        val fullScreenIntent = if (AlarmOverlayService.usesNativeOverlay(context)) {
            buildUnlockPendingIntent(alarmId)
        } else {
            pendingIntent
        }
        builder.setFullScreenIntent(fullScreenIntent, true)

        return builder
    }

    private fun buildUnlockPendingIntent(alarmId: String): PendingIntent {
        val intent = Intent(context, AlarmUnlockActivity::class.java).apply {
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_NO_USER_ACTION
        }
        return PendingIntent.getActivity(
            context,
            alarmId.hashCode() + 1,
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
    }

    fun buildAlarmPendingIntent(alarmId: String, alarmType: String): PendingIntent {
        val intent = buildAlarmIntent(alarmId, alarmType)
        return PendingIntent.getActivity(
            context,
            alarmId.hashCode(),
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
    }

    fun buildAlarmIntent(alarmId: String, alarmType: String): Intent {
        val uri = "dev.nedaa.app://alarm?alarmId=$alarmId&alarmType=$alarmType"
        return Intent(Intent.ACTION_VIEW).apply {
            data = Uri.parse(uri)
            component = ComponentName(context.packageName, "${context.packageName}.MainActivity")
            flags = Intent.FLAG_ACTIVITY_NEW_TASK or
                    Intent.FLAG_ACTIVITY_CLEAR_TOP or
                    Intent.FLAG_ACTIVITY_SINGLE_TOP
        }
    }

    fun cancelNotification() {
        val manager = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        manager.cancel(NOTIFICATION_ID)
    }
}
