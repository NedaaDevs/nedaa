package dev.nedaa.android.widgets.notification

import android.Manifest
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.pm.PackageManager
import android.os.Build
import android.util.Log
import android.view.View
import android.widget.RemoteViews
import androidx.annotation.Keep
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import dev.nedaa.android.R
import dev.nedaa.android.widgets.common.PAST_ALPHA
import dev.nedaa.android.widgets.common.WidgetConfig
import dev.nedaa.android.widgets.common.WidgetHeartbeat
import dev.nedaa.android.widgets.common.WidgetPlacement
import dev.nedaa.android.widgets.data.PrayerDataService
import dev.nedaa.android.widgets.prayer.CountdownSwitch
import dev.nedaa.android.widgets.prayer.PrayerEdgeAlarm
import dev.nedaa.android.widgets.prayer.PrayerTimesWorker
import dev.nedaa.android.widgets.prayer.WidgetClock
import dev.nedaa.android.widgets.prayer.followerLine
import dev.nedaa.android.widgets.prayer.getPrayerDisplayName
import dev.nedaa.android.widgets.prayer.prayerAt
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch

/**
 * Publishes the optional prayer-times card in the notification shade: the standard template with
 * the prayer widget's count in its header Chronometer, and the day's five times when expanded.
 */
@Keep
object PrayerNotificationPublisher {
    const val CHANNEL_PERSISTENT = "nedaa_persistent"
    const val NOTIFICATION_ID = 0x4E44

    private const val TAG = "PrayerNotificationPublisher"

    private val bridgeScope = CoroutineScope(SupervisorJob() + Dispatchers.Default)

    fun publish(context: Context, clock: Long = System.currentTimeMillis()) {
        if (!isShowing(context)) return

        val config = WidgetConfig.get(context)
        val local = config.localized(context)
        val prayers = PrayerDataService(context)
        val shade = PrayerShade.at(
            clock,
            rowsAt = prayers::rows,
            imsakAt = prayers::getRamadanImsak,
            // With no edge alarm the shade shows plain times: a Chronometer would run past zero.
            ticking = CountdownSwitch.on(context, config) && PrayerEdgeAlarm.armsEdges(context),
        )
        val times = WidgetClock(local, config)
        val title = if (shade == null) {
            local.getString(R.string.widget_unavailable_title)
        } else {
            prayerAt(shade.hero.prayer, times, local)
        }
        val text = if (shade == null) {
            local.getString(R.string.widget_unavailable_body)
        } else {
            followerLine(shade.followers, times, local)
        }

        ensureChannel(context)
        val launchIntent = context.packageManager.getLaunchIntentForPackage(context.packageName)
            ?: return
        val contentIntent = PendingIntent.getActivity(
            context,
            NOTIFICATION_ID,
            launchIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val builder = NotificationCompat.Builder(context, CHANNEL_PERSISTENT)
            .setSmallIcon(R.drawable.notification_icon)
            .setContentTitle(title)
            .setContentText(text)
            .setContentIntent(contentIntent)
            .setOngoing(true)
            .setSilent(true)
            .setOnlyAlertOnce(true)
            .setPriority(NotificationCompat.PRIORITY_LOW)
            .setVisibility(NotificationCompat.VISIBILITY_PUBLIC)

        val count = shade?.count
        if (count == null) {
            builder.setShowWhen(false)
        } else {
            // The system draws the Chronometer in the phone's language, which CountdownSwitch requires to match.
            builder.setShowWhen(true)
                .setWhen(count.target)
                .setUsesChronometer(true)
                .setChronometerCountDown(count.countDown)
                .setSubText(local.getString(count.caption))
        }
        if (shade != null) {
            // Collapsed keeps the standard template; only the expanded view is custom.
            builder.setStyle(NotificationCompat.DecoratedCustomViewStyle())
                .setCustomBigContentView(expanded(local, config.rtl, shade, title, text, times))
        }

        NotificationManagerCompat.from(context).notify(NOTIFICATION_ID, builder.build())
    }

    // The title, the following prayers, and the five times with the next one lit and past ones dimmed.
    private fun expanded(
        local: Context,
        rtl: Boolean,
        shade: PrayerShade,
        title: String,
        text: String,
        times: WidgetClock,
    ): RemoteViews {
        val views = RemoteViews(local.packageName, R.layout.notification_prayers)
        // The system inflates in the phone's direction; the card reads in the widget's language.
        views.setInt(
            R.id.notification_prayers_root,
            "setLayoutDirection",
            if (rtl) View.LAYOUT_DIRECTION_RTL else View.LAYOUT_DIRECTION_LTR,
        )
        views.setTextViewText(R.id.notification_prayers_title, title)
        views.setTextViewText(R.id.notification_prayers_text, text)
        views.removeAllViews(R.id.notification_prayers_row)
        shade.rows.prayers.forEachIndexed { index, prayer ->
            val lit = index == shade.litIndex
            val cell = RemoteViews(
                local.packageName,
                if (lit) R.layout.notification_prayer_cell_lit else R.layout.notification_prayer_cell,
            )
            cell.setTextViewText(R.id.notification_prayer_name, getPrayerDisplayName(prayer.name, local))
            cell.setTextViewText(R.id.notification_prayer_time, times.full(prayer))
            if (shade.rows.isPast(index)) cell.setFloat(R.id.notification_prayer_cell, "setAlpha", PAST_ALPHA / 255f)
            views.addView(R.id.notification_prayers_row, cell)
        }
        return views
    }

    fun cancel(context: Context) {
        NotificationManagerCompat.from(context).cancel(NOTIFICATION_ID)
    }

    /** Called by the Expo module without making the library depend on the app module. */
    @JvmStatic
    fun publishFromBridge(context: Context) {
        // The boundary chain is the only thing that repaints this card, and it is otherwise
        // started solely by a placed home-screen widget. Start it here so the card stays correct
        // for someone who wants the notification instead of a widget.
        PrayerTimesWorker.scheduleUpdate(context, 0)
        republish(context)
    }

    /** Publishes off the caller's thread, logging a failure instead of passing it on. */
    fun republish(context: Context) {
        bridgeScope.launch {
            try {
                publish(context)
            } catch (error: Exception) {
                Log.e(TAG, "Unable to publish persistent notification", error)
            }
        }
    }

    /** Called by the Expo module without making the library depend on the app module. */
    @JvmStatic
    fun cancelFromBridge(context: Context) {
        cancel(context)
        // A placed widget still needs the chain; only the card's own use of it ends here.
        if (!WidgetPlacement.has(context, WidgetPlacement.Family.PRAYER)) {
            PrayerEdgeAlarm.cancel(context)
            PrayerTimesWorker.cancelUpdates(context)
        }
    }

    internal fun isEnabled(context: Context): Boolean = context
        .getSharedPreferences(WidgetHeartbeat.PREFS, Context.MODE_PRIVATE)
        .getBoolean(WidgetHeartbeat.KEY_PERSISTENT_NOTIFICATION_ENABLED, false)

    /** Whether the card is on and the app may post it. */
    fun isShowing(context: Context): Boolean = shouldPublish(isEnabled(context), hasNotificationPermission(context))

    private fun hasNotificationPermission(context: Context): Boolean =
        Build.VERSION.SDK_INT < Build.VERSION_CODES.TIRAMISU ||
            ContextCompat.checkSelfPermission(
                context,
                Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED

    private fun ensureChannel(context: Context) {
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) return

        val channel = NotificationChannel(
            CHANNEL_PERSISTENT,
            context.applicationInfo.loadLabel(context.packageManager),
            NotificationManager.IMPORTANCE_LOW
        ).apply {
            setSound(null, null)
            enableVibration(false)
        }
        context.getSystemService(NotificationManager::class.java).createNotificationChannel(channel)
    }

    internal fun shouldPublish(enabled: Boolean, notificationPermissionGranted: Boolean): Boolean =
        enabled && notificationPermissionGranted
}
