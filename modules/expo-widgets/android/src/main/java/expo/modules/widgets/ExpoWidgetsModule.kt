package expo.modules.widgets

import android.app.NotificationManager
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import android.util.Log
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

// Addressed by name so this module needs no reference to the app's widget classes.
private const val WIDGET_PREFS = "nedaa_widgets"
private const val KEY_LAST_RENDER = "widgetLastRenderedAt"
private const val KEY_PERSISTENT_NOTIFICATION_ENABLED = "persistentNotificationEnabled"
// Read by the prayer widget's CountdownSwitch; missing means on.
private const val KEY_SHOW_TIMER = "widgetShowTimer"
// Read by the widgets' WidgetConfig; missing means off, so widgets follow the phone's language.
private const val KEY_APP_LANGUAGE = "widgetUseAppLanguage"
// Read by the widgets' WidgetLook; missing means off, so widgets draw the V3 sky.
private const val KEY_PHONE_COLOURS = "widgetPhoneColours"
private const val TAG = "ExpoWidgetsModule"
private const val NOTIFICATION_PUBLISHER_CLASS =
    "dev.nedaa.android.widgets.notification.PrayerNotificationPublisher"
private const val PRAYER_RECEIVER = "dev.nedaa.android.widgets.prayer.PrayerTimesReceiver"
private const val ATHKAR_RECEIVER = "dev.nedaa.android.widgets.athkar.AthkarReceiver"
private const val QADA_RECEIVER = "dev.nedaa.android.widgets.qada.QadaReceiver"
private const val HIJRI_RECEIVER = "dev.nedaa.android.widgets.hijri.HijriDateReceiver"

class ExpoWidgetsModule : Module() {

    private val context: Context
        get() = appContext.reactContext ?: throw IllegalStateException("React context not available")

    private val activity: android.app.Activity?
        get() = appContext.currentActivity

    private val widgetReceiverMap = mapOf(
        "prayer" to PRAYER_RECEIVER,
        "athkar" to ATHKAR_RECEIVER,
        "qada" to QADA_RECEIVER,
        "suhoor_iftar" to "dev.nedaa.android.widgets.ramadan.SuhoorIftarReceiver",
        "hijri_date" to HIJRI_RECEIVER,
        "places" to "dev.nedaa.android.widgets.places.PlacesReceiver"
    )

    // Keys of the widgets merged into one entry each; pinning one pins that entry.
    private val legacyKeys = mapOf(
        "prayer_small" to PRAYER_RECEIVER,
        "prayer_medium" to PRAYER_RECEIVER,
        "prayer_large" to PRAYER_RECEIVER,
        "prayer_athkar" to PRAYER_RECEIVER,
        "all_prayers" to PRAYER_RECEIVER,
        "athkar_medium" to ATHKAR_RECEIVER,
        "qada_medium" to QADA_RECEIVER,
        "important_days" to HIJRI_RECEIVER
    )

    // Hidden from the picker but still bound to prayer widgets placed on 2.x.
    private val legacyPrayerReceivers = listOf(
        "dev.nedaa.android.widgets.prayer.PrayerTimesReceiverSmall",
        "dev.nedaa.android.widgets.prayer.PrayerTimesReceiverMedium",
        "dev.nedaa.android.widgets.prayer.PrayerTimesReceiverLarge",
        "dev.nedaa.android.widgets.combined.PrayerAthkarReceiver",
        "dev.nedaa.android.widgets.allprayers.AllPrayersReceiver"
    )

    // Hidden from the picker but still bound to widgets placed on 2.x.
    private val legacyReceivers = legacyPrayerReceivers + listOf(
        "dev.nedaa.android.widgets.athkar.AthkarReceiverMedium",
        "dev.nedaa.android.widgets.qada.QadaReceiverMedium",
        "dev.nedaa.android.widgets.importantdays.ImportantDaysReceiver"
    )

    private val placedReceivers = widgetReceiverMap.values + legacyReceivers

    // Every receiver that draws the prayer widget (PrayerWidgetReceiver), whose figure Show Timer decides.
    private val prayerReceivers = listOf(PRAYER_RECEIVER) + legacyPrayerReceivers

    override fun definition() = ModuleDefinition {
        Name("ExpoWidgets")

        Function("isPinningSupported") {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                val ctx = appContext.reactContext ?: return@Function false
                val appWidgetManager = AppWidgetManager.getInstance(ctx)
                return@Function appWidgetManager.isRequestPinAppWidgetSupported
            }
            return@Function false
        }

        Function("getAvailableWidgets") {
            return@Function widgetReceiverMap.keys.toList()
        }

        AsyncFunction("pinWidget") { widgetType: String ->
            if (Build.VERSION.SDK_INT < Build.VERSION_CODES.O) {
                return@AsyncFunction false
            }

            val receiverClassName = widgetReceiverMap[widgetType]
                ?: legacyKeys[widgetType]
                ?: return@AsyncFunction false

            val ctx = activity ?: context
            val appWidgetManager = AppWidgetManager.getInstance(ctx)
            if (!appWidgetManager.isRequestPinAppWidgetSupported) {
                return@AsyncFunction false
            }

            val provider = ComponentName(ctx.packageName, receiverClassName)
            return@AsyncFunction appWidgetManager.requestPinAppWidget(provider, null, null)
        }

        // Re-render every placed widget (JS calls this after data writes).
        // Broadcasts ACTION_APPWIDGET_UPDATE — this module can't reference the
        // app's receiver classes directly.
        AsyncFunction("refreshAllWidgets") {
            redrawAll(context)
            return@AsyncFunction null
        }

        Function("getWidgetLastRenderedAt") {
            return@Function context
                .getSharedPreferences(WIDGET_PREFS, Context.MODE_PRIVATE)
                .getLong(KEY_LAST_RENDER, 0L)
        }

        Function("isPersistentNotificationEnabled") {
            return@Function context
                .getSharedPreferences(WIDGET_PREFS, Context.MODE_PRIVATE)
                .getBoolean(KEY_PERSISTENT_NOTIFICATION_ENABLED, false)
        }

        AsyncFunction("setPersistentNotificationEnabled") { enabled: Boolean ->
            val ctx = context
            // Persisting an enable the system will not honour would leave the switch reading on
            // with nothing in the shade, so refuse it and let the caller report why.
            if (enabled && !areNotificationsEnabled(ctx)) {
                return@AsyncFunction false
            }

            ctx.getSharedPreferences(WIDGET_PREFS, Context.MODE_PRIVATE)
                .edit()
                .putBoolean(KEY_PERSISTENT_NOTIFICATION_ENABLED, enabled)
                .apply()

            invokeNotificationPublisher(
                context = ctx,
                methodName = if (enabled) "publishFromBridge" else "cancelFromBridge"
            )
            return@AsyncFunction true
        }

        Function("isShowTimerEnabled") {
            return@Function context
                .getSharedPreferences(WIDGET_PREFS, Context.MODE_PRIVATE)
                .getBoolean(KEY_SHOW_TIMER, true)
        }

        AsyncFunction("setShowTimerEnabled") { enabled: Boolean ->
            val ctx = context
            // A failed write resolves false so the switch can go back.
            val prefs = ctx.getSharedPreferences(WIDGET_PREFS, Context.MODE_PRIVATE)
            val saved = SettingCommit.save(prefs, KEY_SHOW_TIMER, enabled)
            // Redrawn after a refused save too: a draw during the write may hold the refused value.
            broadcastUpdate(ctx, prayerReceivers)
            return@AsyncFunction saved
        }

        Function("isAppLanguageEnabled") {
            return@Function context
                .getSharedPreferences(WIDGET_PREFS, Context.MODE_PRIVATE)
                .getBoolean(KEY_APP_LANGUAGE, false)
        }

        AsyncFunction("setAppLanguageEnabled") { enabled: Boolean ->
            val ctx = context
            val prefs = ctx.getSharedPreferences(WIDGET_PREFS, Context.MODE_PRIVATE)
            val saved = SettingCommit.save(prefs, KEY_APP_LANGUAGE, enabled)
            // Every widget and the notification shade take their language from this.
            // Redrawn after a refused save too: a draw during the write may hold the refused value.
            redrawAll(ctx)
            return@AsyncFunction saved
        }

        // The phone's dynamic colours exist from Android 12, so the choice is offered there only.
        Function("isPhoneColoursSupported") {
            return@Function Build.VERSION.SDK_INT >= Build.VERSION_CODES.S
        }

        Function("isPhoneColoursEnabled") {
            return@Function context
                .getSharedPreferences(WIDGET_PREFS, Context.MODE_PRIVATE)
                .getBoolean(KEY_PHONE_COLOURS, false)
        }

        AsyncFunction("setPhoneColoursEnabled") { enabled: Boolean ->
            val ctx = context
            val prefs = ctx.getSharedPreferences(WIDGET_PREFS, Context.MODE_PRIVATE)
            val saved = SettingCommit.save(prefs, KEY_PHONE_COLOURS, enabled)
            // Every widget kind takes its colours from this.
            // Redrawn after a refused save too: a draw during the write may hold the refused value.
            redrawAll(ctx)
            return@AsyncFunction saved
        }

        Function("getPlacedWidgetCount") {
            val mgr = AppWidgetManager.getInstance(context)
            return@Function placedReceivers.sumOf { className ->
                mgr.getAppWidgetIds(ComponentName(context.packageName, className)).size
            }
        }

        Function("isBatteryOptimizationDisabled") {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                val pm = context.getSystemService(Context.POWER_SERVICE) as PowerManager
                return@Function pm.isIgnoringBatteryOptimizations(context.packageName)
            }
            return@Function true
        }

        Function("requestDisableBatteryOptimization") {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
                val pm = context.getSystemService(Context.POWER_SERVICE) as PowerManager
                if (!pm.isIgnoringBatteryOptimizations(context.packageName)) {
                    val intent = Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS)
                    intent.data = Uri.parse("package:${context.packageName}")
                    val act = activity
                    if (act != null) {
                        act.startActivity(intent)
                    } else {
                        intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
                        context.startActivity(intent)
                    }
                    return@Function true
                }
            }
            return@Function false
        }
    }

    // Every placed widget, and the shade card when it is on.
    private fun redrawAll(context: Context) {
        broadcastUpdate(context, placedReceivers)
        // The broadcast above is skipped when no widget is placed, and it is what would
        // otherwise start the worker that repaints the shade card. Refresh the card directly
        // so a change reaches it without a home-screen widget.
        if (isPersistentNotificationEnabled(context)) {
            invokeNotificationPublisher(context, "publishFromBridge")
        }
    }

    // Asks each placed widget of [receivers] to redraw. A failure is logged,
    // not thrown: the caller's result stands either way.
    private fun broadcastUpdate(context: Context, receivers: List<String>) {
        // One receiver that throws must not keep the rest from redrawing.
        receivers.forEach { className ->
            runCatching {
                val mgr = AppWidgetManager.getInstance(context)
                val provider = ComponentName(context.packageName, className)
                val ids = mgr.getAppWidgetIds(provider)
                if (ids.isNotEmpty()) {
                    val intent = Intent(AppWidgetManager.ACTION_APPWIDGET_UPDATE)
                        .setComponent(provider)
                        .putExtra(AppWidgetManager.EXTRA_APPWIDGET_IDS, ids)
                    context.sendBroadcast(intent)
                }
            }.onFailure { Log.e(TAG, "Widget redraw request failed: $className", it) }
        }
    }

    private fun areNotificationsEnabled(context: Context): Boolean =
        context.getSystemService(NotificationManager::class.java)?.areNotificationsEnabled() ?: false

    private fun isPersistentNotificationEnabled(context: Context): Boolean = context
        .getSharedPreferences(WIDGET_PREFS, Context.MODE_PRIVATE)
        .getBoolean(KEY_PERSISTENT_NOTIFICATION_ENABLED, false)

    private fun invokeNotificationPublisher(context: Context, methodName: String) {
        runCatching {
            Class.forName(NOTIFICATION_PUBLISHER_CLASS)
                .getMethod(methodName, Context::class.java)
                .invoke(null, context)
        }.onFailure {
            // The publisher lives in the app module and is reached by name, so a rename or a
            // stripped class fails here rather than at compile time.
            Log.e(TAG, "Notification publisher unreachable: $methodName", it)
        }
    }
}
