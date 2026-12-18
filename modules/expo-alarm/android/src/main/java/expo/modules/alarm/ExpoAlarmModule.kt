package expo.modules.alarm

import android.Manifest
import android.app.AlarmManager
import android.app.NotificationManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.media.RingtoneManager
import android.net.Uri
import android.os.Build
import android.os.PowerManager
import android.provider.Settings
import androidx.core.content.ContextCompat
import expo.modules.kotlin.Promise
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record

// dismissText/openText/countdown are iOS AlarmKit presentation hints; kept here
// for a shared cross-platform shape but unused on Android.
class ScheduleAlarmOptions : Record {
    @Field val id: String = ""
    @Field val triggerTimestamp: Double = 0.0
    @Field val title: String = ""
    @Field val alarmType: String = ""
    @Field val sound: String = ""
    @Field val dismissText: String = ""
    @Field val openText: String = ""
    @Field val countdown: Boolean = false
    @Field val snoozeCount: Int = 0
    @Field val quietUsed: Boolean = false
    @Field val isPreview: Boolean = false
    @Field val prayerMomentAt: Double? = null
    @Field val prayerTimezone: String? = null
}

// The emergency quiet ledger as utils/emergencyQuiet.ts QuietLedger holds it.
class QuietLedgerRecord : Record {
    @Field var allowance: Int = EmergencyQuiet.DEFAULT_ALLOWANCE
    @Field var raiseTo: Int? = null
    @Field var raiseFrom: Int? = null
    @Field var month: Int? = null
    @Field var used: Int = 0
    @Field var lastWriteAt: Double? = null

    fun toLedger(): EmergencyQuiet.Ledger = EmergencyQuiet.Ledger(
        allowance = allowance,
        raise = raiseTo?.let { to -> raiseFrom?.let { EmergencyQuiet.Raise(to, it) } },
        month = month,
        used = used,
        lastWriteAt = lastWriteAt?.toLong(),
    )
}

private fun EmergencyQuiet.Ledger.toMap(): Map<String, Any?> = mapOf(
    "allowance" to allowance,
    "raise" to raise?.let { mapOf("to" to it.to, "from" to it.from) },
    "month" to month,
    "used" to used,
    "lastWriteAt" to lastWriteAt?.toDouble(),
)

class ExpoAlarmModule : Module() {

    private val context: Context
        get() = appContext.reactContext ?: throw IllegalStateException("React context not available")

    private val db: AlarmDatabase
        get() = AlarmDatabase.getInstance(context)

    private val scheduler: AlarmScheduler
        get() = AlarmScheduler(context)

    private val audioManager: AlarmAudioManager
        get() = AlarmAudioManager.getInstance(context)

    private val athanScheduler: AthanScheduler
        get() = AthanScheduler(context)

    override fun definition() = ModuleDefinition {
        Name("ExpoAlarm")

        // -- Authorization --

        AsyncFunction("requestAuthorization") { promise: Promise ->
            promise.resolve(getAuthStatus())
        }

        // Live Activities are iOS only; nothing here silences an alarm.
        AsyncFunction("areLiveActivitiesEnabled") {
            true
        }

        AsyncFunction("getAuthorizationStatus") { promise: Promise ->
            promise.resolve(getAuthStatus())
        }

        Function("isAlarmKitAvailable") {
            false
        }

        Function("getBackgroundRefreshStatus") {
            "available"
        }

        // -- Scheduling --

        AsyncFunction("scheduleAlarm") { options: ScheduleAlarmOptions, promise: Promise ->
            try {
                val triggerMs = options.triggerTimestamp.toLong()
                val soundName = if (options.sound.isNotEmpty()) options.sound else "beep"

                val scheduled = scheduler.scheduleAlarm(
                    options.id, triggerMs, options.alarmType, options.title, soundName, options.snoozeCount,
                    quietUsed = options.quietUsed, preview = options.isPreview,
                    moment = RingingScreen.momentOf(options.prayerMomentAt?.toLong(), options.prayerTimezone)
                )
                promise.resolve(scheduled)
            } catch (e: Exception) {
                promise.reject("SCHEDULE_ERROR", e.message, e)
            }
        }

        AsyncFunction("cancelAlarm") { id: String, promise: Promise ->
            try {
                scheduler.cancelAlarm(id)
                db.deleteAlarm(id)
                promise.resolve(true)
            } catch (e: Exception) {
                AlarmLogger.getInstance(context).e("ExpoAlarm", "cancelAlarm failed for $id", e)
                promise.resolve(false)
            }
        }

        AsyncFunction("cancelAllAlarms") { promise: Promise ->
            try {
                val ids = db.getAllAlarmIds()
                scheduler.cancelAll(ids)
                db.deleteAllAlarms()
                db.clearPendingChallenge()
                db.clearBypassState()
                if (AlarmService.isRunning) {
                    AlarmService.stop(context, StopBy.CANCEL_ALL)
                }
                promise.resolve(true)
            } catch (e: Exception) {
                AlarmLogger.getInstance(context).e("ExpoAlarm", "cancelAllAlarms failed", e)
                promise.resolve(false)
            }
        }

        Function("getScheduledAlarmIds") {
            db.getAllAlarmIds().toTypedArray()
        }

        AsyncFunction("getFutureAlarmIds") {
            db.getFutureAlarmIds(System.currentTimeMillis()).toTypedArray()
        }

        // -- Database --

        Function("markAlarmCompleted") { id: String ->
            db.markCompleted(id)
            true
        }

        Function("deleteAlarmFromDB") { id: String ->
            db.deleteAlarm(id)
            true
        }

        // -- Challenge Management --

        AsyncFunction("getPendingChallenge") {
            val pending = db.getPendingChallenge() ?: return@AsyncFunction null
            mapOf(
                "alarmId" to pending.alarmId,
                "alarmType" to pending.alarmType,
                "title" to pending.title,
                "timestamp" to pending.timestamp
            )
        }

        AsyncFunction("clearPendingChallenge") { ownerId: String? ->
            db.clearPendingChallenge(ownerId)
            true
        }

        AsyncFunction("clearCompletedChallenges") {
            db.clearAllCompleted()
            true
        }

        AsyncFunction("getCompletedAlarmIds") {
            db.getCompletedAlarmIds()
        }

        // Completed queue (for processing alarms completed via overlay)
        Function("setAlarmCopy") { copy: Map<String, String> ->
            AlarmCopy.save(context, copy)
            true
        }

        // The app's theme for the overlay; light holds [start, end] pairs.
        Function("setAlarmLook") { mode: String, from: Double, until: Double, light: List<Double> ->
            AlarmLook.save(context, mode, from.toLong(), until.toLong(), AlarmLook.spansOf(light))
            true
        }

        AsyncFunction("getCompletedQueue") {
            db.getCompletedQueue().map { record ->
                mapOf(
                    "id" to record.id,
                    "alarmId" to record.alarmId,
                    "alarmType" to record.alarmType,
                    "title" to record.title,
                    "completedAt" to record.completedAt,
                    "outcome" to record.outcome
                )
            }
        }

        AsyncFunction("clearCompletedQueue") {
            db.clearCompletedQueue()
            true
        }

        AsyncFunction("clearCompletedQueueByIds") { ids: List<Double> ->
            db.clearCompletedQueue(ids.map { it.toLong() })
            true
        }

        // Snooze queue (for processing alarms snoozed via overlay)
        AsyncFunction("getSnoozeQueue") {
            db.getSnoozeQueue().map { record ->
                mapOf(
                    "id" to record.id,
                    "originalAlarmId" to record.originalAlarmId,
                    "snoozeAlarmId" to record.snoozeAlarmId,
                    "alarmType" to record.alarmType,
                    "title" to record.title,
                    "snoozeCount" to record.snoozeCount,
                    "snoozeEndTime" to record.snoozeEndTime,
                    "quietUsed" to record.quietUsed
                )
            }
        }

        // -- Emergency quiet ledger: this database is its one truth on Android --

        Function("getQuietLedger") {
            db.getQuietLedger().toMap()
        }

        Function("seedQuietLedger") { app: QuietLedgerRecord, now: Double ->
            db.seedQuietLedger(app.toLedger(), now.toLong()).toMap()
        }

        Function("recordQuietUse") { now: Double ->
            db.recordQuietUse(now.toLong())?.toMap()
        }

        Function("setQuietAllowance") { allowance: Int, now: Double ->
            db.setQuietAllowance(allowance, now.toLong())?.toMap()
        }

        AsyncFunction("clearSnoozeQueue") {
            db.clearSnoozeQueue()
            true
        }

        AsyncFunction("clearSnoozeQueueByIds") { ids: List<Double> ->
            db.clearSnoozeQueue(ids.map { it.toLong() })
            true
        }

        // -- Audio & Effects --

        AsyncFunction("startAlarmSound") { soundName: String ->
            audioManager.startAlarmSound(soundName)
        }

        AsyncFunction("stopAlarmSound") {
            audioManager.stopAlarmSound()
            true
        }

        Function("isAlarmSoundPlaying") {
            audioManager.isPlaying()
        }

        Function("stopAlarmVibration") {
            audioManager.stopVibration()
            true
        }

        Function("startAlarmVibration") { pattern: String ->
            audioManager.startVibration(pattern)
            true
        }

        Function("stopAllAlarmEffects") {
            audioManager.stopAll()
            // Stop all alarm services
            if (AlarmService.isRunning) {
                AlarmService.stop(context, StopBy.STOP_EFFECTS)
            }
            if (AlarmOverlayService.isRunning) {
                AlarmOverlayService.stop(context)
            }
            true
        }

        Function("setAlarmVolume") { volume: Float ->
            audioManager.setVolume(volume)
            true
        }

        Function("getAlarmVolume") {
            audioManager.getVolume()
        }

        Function("saveSystemVolume") {
            audioManager.saveSystemVolume()
            true
        }

        Function("restoreSystemVolume") {
            audioManager.restoreSystemVolume()
            true
        }

        // -- Scheduling Info --

        Function("getNextAlarmTime") {
            db.getNextAlarmTime()
        }

        // -- Athan Playback Service --

        AsyncFunction("scheduleAthan") { id: String, triggerTimestamp: Double, prayerId: String, soundName: String, title: String, stopLabel: String, promise: Promise ->
            try {
                val triggerMs = triggerTimestamp.toLong()
                val scheduled = athanScheduler.scheduleAthan(id, triggerMs, prayerId, soundName, title, stopLabel)
                promise.resolve(scheduled)
            } catch (e: Exception) {
                promise.reject("ATHAN_SCHEDULE_ERROR", e.message, e)
            }
        }

        AsyncFunction("cancelAthan") { id: String, promise: Promise ->
            try {
                athanScheduler.cancelAthan(id)
                promise.resolve(true)
            } catch (e: Exception) {
                promise.resolve(false)
            }
        }

        AsyncFunction("cancelAllAthans") { _ids: List<String>, promise: Promise ->
            try {
                athanScheduler.cancelAllPersisted()
                promise.resolve(true)
            } catch (e: Exception) {
                promise.resolve(false)
            }
        }

        Function("stopAthan") {
            if (AthanService.isRunning) {
                AthanService.stop(context, StopBy.APP)
            }
            true
        }

        Function("isAthanPlaying") {
            AthanService.isRunning
        }

        Function("setAthanAudioStream") { stream: String ->
            context.getSharedPreferences("nedaa_athan_prefs", Context.MODE_PRIVATE)
                .edit()
                .putString("audio_stream", stream)
                .apply()
            true
        }

        Function("setIqamaAudioStream") { stream: String ->
            context.getSharedPreferences("nedaa_athan_prefs", Context.MODE_PRIVATE)
                .edit()
                .putString("iqama_audio_stream", stream)
                .apply()
            true
        }

        // -- iOS-only stubs --

        AsyncFunction("startLiveActivity") { _alarmId: String, _alarmType: String, _title: String, _triggerTimestamp: Double, _state: String? ->
            null
        }

        AsyncFunction("updateLiveActivity") { _activityId: String, _state: String ->
            false
        }

        AsyncFunction("endLiveActivity") { _activityId: String ->
            false
        }

        AsyncFunction("endAllLiveActivities") {
            false
        }

        AsyncFunction("cancelAllBackups") { promise: Promise ->
            promise.resolve(0)
        }

        AsyncFunction("getAlarmKitAlarms") {
            emptyArray<Any>()
        }

        Function("getPersistentLog") {
            val logger = AlarmLogger.getInstance(context)
            logger.getFullLog()
        }

        Function("clearPersistentLog") {
            val logger = AlarmLogger.getInstance(context)
            logger.clear()
            true
        }

        AsyncFunction("getNativeLogs") {
            val logger = AlarmLogger.getInstance(context)
            logger.getLogs()
        }

        // -- Android-specific --

        Function("isBatteryOptimizationExempt") {
            val pm = context.getSystemService(Context.POWER_SERVICE) as PowerManager
            pm.isIgnoringBatteryOptimizations(context.packageName)
        }

        Function("requestBatteryOptimizationExemption") {
            val pm = context.getSystemService(Context.POWER_SERVICE) as PowerManager
            if (!pm.isIgnoringBatteryOptimizations(context.packageName)) {
                val intent = Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS).apply {
                    data = Uri.parse("package:${context.packageName}")
                    flags = Intent.FLAG_ACTIVITY_NEW_TASK
                }
                context.startActivity(intent)
            }
            true
        }

        Function("canScheduleExactAlarms") {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                val am = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
                am.canScheduleExactAlarms()
            } else {
                true
            }
        }

        Function("requestExactAlarmPermission") {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                val am = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
                if (!am.canScheduleExactAlarms()) {
                    val intent = Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM).apply {
                        data = Uri.parse("package:${context.packageName}")
                        flags = Intent.FLAG_ACTIVITY_NEW_TASK
                    }
                    context.startActivity(intent)
                }
            }
            true
        }

        Function("canUseFullScreenIntent") {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
                nm.canUseFullScreenIntent()
            } else {
                true
            }
        }

        Function("requestFullScreenIntentPermission") {
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
                val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
                if (!nm.canUseFullScreenIntent()) {
                    val intent = Intent(Settings.ACTION_MANAGE_APP_USE_FULL_SCREEN_INTENT).apply {
                        data = Uri.parse("package:${context.packageName}")
                        flags = Intent.FLAG_ACTIVITY_NEW_TASK
                    }
                    context.startActivity(intent)
                }
            }
            true
        }

        Function("usesNativeOverlay") {
            AlarmOverlayService.usesNativeOverlay(context)
        }

        Function("isOverlayShowing") {
            AlarmOverlayService.isRunning
        }

        Function("getRingingAlarmId") {
            AlarmService.ringingAlarmId
        }

        Function("canDrawOverlays") {
            Settings.canDrawOverlays(context)
        }

        Function("requestDrawOverlaysPermission") {
            if (!Settings.canDrawOverlays(context)) {
                val intent = Intent(
                    Settings.ACTION_MANAGE_OVERLAY_PERMISSION,
                    Uri.parse("package:${context.packageName}")
                ).apply {
                    flags = Intent.FLAG_ACTIVITY_NEW_TASK
                }
                context.startActivity(intent)
            }
            true
        }

        // Auto-start permission (OEM-specific)
        Function("getDeviceManufacturer") {
            Build.MANUFACTURER.lowercase()
        }

        Function("openAutoStartSettings") {
            openAutoStartSettings()
        }

        Function("hasAutoStartSettings") {
            getAutoStartIntent() != null
        }

        // -- Native Settings --

        Function("openNativeSettings") { alarmType: String ->
            try {
                val intent = AlarmSettingsActivity.createIntent(context, alarmType)
                intent.flags = Intent.FLAG_ACTIVITY_NEW_TASK
                context.startActivity(intent)
                true
            } catch (e: Exception) {
                false
            }
        }

        AsyncFunction("getAlarmSettings") { alarmType: String ->
            val settings = db.getAlarmSettings(alarmType)
            mapOf(
                "enabled" to settings.enabled,
                "sound" to settings.sound,
                "volume" to settings.volume,
                "challengeType" to settings.challengeType,
                "challengeDifficulty" to settings.challengeDifficulty,
                "challengeCount" to settings.challengeCount,
                "gentleWakeUpEnabled" to settings.gentleWakeUpEnabled,
                "gentleWakeUpDuration" to settings.gentleWakeUpDuration,
                "vibrationEnabled" to settings.vibrationEnabled,
                "vibrationPattern" to settings.vibrationPattern,
                "snoozeEnabled" to settings.snoozeEnabled,
                "snoozeMaxCount" to settings.snoozeMaxCount,
                "snoozeDuration" to settings.snoozeDuration,
                "tasks" to WakeTasks.toBridge(settings.tasks)
            )
        }

        AsyncFunction("setAlarmSettings") { alarmType: String, settingsMap: Map<String, Any> ->
            val currentSettings = db.getAlarmSettings(alarmType)
            val newSettings = AlarmDatabase.AlarmSettingsRecord(
                alarmType = alarmType,
                enabled = (settingsMap["enabled"] as? Boolean) ?: currentSettings.enabled,
                sound = (settingsMap["sound"] as? String) ?: currentSettings.sound,
                volume = ((settingsMap["volume"] as? Number)?.toFloat()) ?: currentSettings.volume,
                challengeType = currentSettings.challengeType,
                challengeDifficulty = currentSettings.challengeDifficulty,
                challengeCount = currentSettings.challengeCount,
                gentleWakeUpEnabled = (settingsMap["gentleWakeUpEnabled"] as? Boolean) ?: currentSettings.gentleWakeUpEnabled,
                gentleWakeUpDuration = ((settingsMap["gentleWakeUpDuration"] as? Number)?.toInt()) ?: currentSettings.gentleWakeUpDuration,
                vibrationEnabled = (settingsMap["vibrationEnabled"] as? Boolean) ?: currentSettings.vibrationEnabled,
                vibrationPattern = (settingsMap["vibrationPattern"] as? String) ?: currentSettings.vibrationPattern,
                snoozeEnabled = (settingsMap["snoozeEnabled"] as? Boolean) ?: currentSettings.snoozeEnabled,
                snoozeMaxCount = ((settingsMap["snoozeMaxCount"] as? Number)?.toInt()) ?: currentSettings.snoozeMaxCount,
                snoozeDuration = ((settingsMap["snoozeDuration"] as? Number)?.toInt()) ?: currentSettings.snoozeDuration,
                tasks = currentSettings.tasks
            )
            val current = currentSettings.stored.challenge
            val sentChallenge = if (CHALLENGE_KEYS.any(settingsMap::containsKey)) {
                WakeTasks.Challenge(
                    type = (settingsMap[KEY_CHALLENGE_TYPE] as? String) ?: current.type,
                    difficulty = (settingsMap[KEY_CHALLENGE_DIFFICULTY] as? String) ?: current.difficulty,
                    count = ((settingsMap[KEY_CHALLENGE_COUNT] as? Number)?.toInt()) ?: current.count
                )
            } else null
            val written = WakeTasks.write(currentSettings.stored, settingsMap[KEY_TASKS], sentChallenge)
            db.saveAlarmSettings(newSettings.with(written))
        }

        Function("isAlarmTypeEnabled") { alarmType: String ->
            db.isAlarmEnabled(alarmType)
        }

        // -- System Sounds --

        AsyncFunction("getSystemAlarmSounds") {
            val sounds = mutableListOf<Map<String, String>>()
            try {
                val ringtoneManager = RingtoneManager(context)
                ringtoneManager.setType(RingtoneManager.TYPE_ALARM)
                val cursor = ringtoneManager.cursor
                while (cursor.moveToNext()) {
                    val position = cursor.position
                    val ringtone = ringtoneManager.getRingtone(position)
                    val title = ringtone?.getTitle(context) ?: "Unknown"
                    ringtone?.stop()
                    val uri = ringtoneManager.getRingtoneUri(position)?.toString() ?: continue
                    sounds.add(mapOf(
                        "id" to uri,
                        "name" to title,
                        "isSystem" to "true"
                    ))
                }
            } catch (_: Exception) {}
            sounds
        }
    }

    private fun openAutoStartSettings(): Boolean {
        val intent = getAutoStartIntent()
        if (intent != null) {
            try {
                intent.flags = Intent.FLAG_ACTIVITY_NEW_TASK
                context.startActivity(intent)
                return true
            } catch (_: Exception) {}
        }

        // Fallback: open app info settings
        return try {
            val fallbackIntent = Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS).apply {
                data = Uri.parse("package:${context.packageName}")
                flags = Intent.FLAG_ACTIVITY_NEW_TASK
            }
            context.startActivity(fallbackIntent)
            true
        } catch (_: Exception) {
            false
        }
    }

    private fun getAutoStartIntent(): Intent? {
        val manufacturer = Build.MANUFACTURER.lowercase()

        val intents = when {
            manufacturer.contains("xiaomi") || manufacturer.contains("redmi") -> listOf(
                Intent().setComponent(ComponentName(
                    "com.miui.securitycenter",
                    "com.miui.permcenter.autostart.AutoStartManagementActivity"
                )),
                Intent().setComponent(ComponentName(
                    "com.miui.securitycenter",
                    "com.miui.powercenter.PowerSettings"
                ))
            )
            manufacturer.contains("oppo") -> listOf(
                Intent().setComponent(ComponentName(
                    "com.coloros.safecenter",
                    "com.coloros.safecenter.permission.startup.StartupAppListActivity"
                )),
                Intent().setComponent(ComponentName(
                    "com.oppo.safe",
                    "com.oppo.safe.permission.startup.StartupAppListActivity"
                )),
                Intent().setComponent(ComponentName(
                    "com.coloros.safecenter",
                    "com.coloros.safecenter.startupapp.StartupAppListActivity"
                ))
            )
            manufacturer.contains("vivo") -> listOf(
                Intent().setComponent(ComponentName(
                    "com.iqoo.secure",
                    "com.iqoo.secure.ui.phoneoptimize.AddWhiteListActivity"
                )),
                Intent().setComponent(ComponentName(
                    "com.vivo.permissionmanager",
                    "com.vivo.permissionmanager.activity.BgStartUpManagerActivity"
                )),
                Intent().setComponent(ComponentName(
                    "com.iqoo.secure",
                    "com.iqoo.secure.ui.phoneoptimize.BgStartUpManager"
                ))
            )
            manufacturer.contains("huawei") || manufacturer.contains("honor") -> listOf(
                Intent().setComponent(ComponentName(
                    "com.huawei.systemmanager",
                    "com.huawei.systemmanager.startupmgr.ui.StartupNormalAppListActivity"
                )),
                Intent().setComponent(ComponentName(
                    "com.huawei.systemmanager",
                    "com.huawei.systemmanager.optimize.process.ProtectActivity"
                )),
                Intent().setComponent(ComponentName(
                    "com.huawei.systemmanager",
                    "com.huawei.systemmanager.appcontrol.activity.StartupAppControlActivity"
                ))
            )
            manufacturer.contains("samsung") -> listOf(
                Intent().setComponent(ComponentName(
                    "com.samsung.android.lool",
                    "com.samsung.android.sm.battery.ui.BatteryActivity"
                )),
                Intent().setComponent(ComponentName(
                    "com.samsung.android.sm",
                    "com.samsung.android.sm.battery.ui.BatteryActivity"
                ))
            )
            manufacturer.contains("oneplus") -> listOf(
                Intent().setComponent(ComponentName(
                    "com.oneplus.security",
                    "com.oneplus.security.chainlaunch.view.ChainLaunchAppListActivity"
                ))
            )
            manufacturer.contains("realme") -> listOf(
                Intent().setComponent(ComponentName(
                    "com.coloros.safecenter",
                    "com.coloros.safecenter.permission.startup.StartupAppListActivity"
                )),
                Intent().setComponent(ComponentName(
                    "com.oplus.safecenter",
                    "com.oplus.safecenter.permission.startup.StartupAppListActivity"
                ))
            )
            manufacturer.contains("asus") -> listOf(
                Intent().setComponent(ComponentName(
                    "com.asus.mobilemanager",
                    "com.asus.mobilemanager.autostart.AutoStartActivity"
                ))
            )
            manufacturer.contains("lenovo") -> listOf(
                Intent().setComponent(ComponentName(
                    "com.lenovo.security",
                    "com.lenovo.security.purebackground.PureBackgroundActivity"
                ))
            )
            else -> emptyList()
        }

        // Return the first intent that can be resolved
        val pm = context.packageManager
        for (intent in intents) {
            if (intent.resolveActivity(pm) != null) {
                return intent
            }
        }

        return null
    }

    private fun getAuthStatus(): String {
        // Check notification permission (API 33+)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val notifGranted = ContextCompat.checkSelfPermission(
                context, Manifest.permission.POST_NOTIFICATIONS
            ) == PackageManager.PERMISSION_GRANTED
            if (!notifGranted) return "denied"
        }

        // Check exact alarm permission (API 31+)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            val am = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
            if (!am.canScheduleExactAlarms()) return "denied"
        }

        // Check full-screen intent permission (API 34+)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.UPSIDE_DOWN_CAKE) {
            val nm = context.getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
            if (!nm.canUseFullScreenIntent()) return "denied"
        }

        return "authorized"
    }

    // Keys of the settings map; NativeAlarmSettings in src/index.ts.
    private companion object {
        const val KEY_TASKS = "tasks"
        const val KEY_CHALLENGE_TYPE = "challengeType"
        const val KEY_CHALLENGE_DIFFICULTY = "challengeDifficulty"
        const val KEY_CHALLENGE_COUNT = "challengeCount"
        val CHALLENGE_KEYS = listOf(KEY_CHALLENGE_TYPE, KEY_CHALLENGE_DIFFICULTY, KEY_CHALLENGE_COUNT)
    }
}
