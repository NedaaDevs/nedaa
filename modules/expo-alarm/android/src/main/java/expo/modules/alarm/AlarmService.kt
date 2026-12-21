package expo.modules.alarm

import android.app.ActivityManager
import android.app.Application
import android.app.Notification
import android.app.Service
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.os.Process

class AlarmService : Service() {

    companion object {
        private const val WAKE_LOCK_TAG = "nedaa:alarm_wake_lock"

        const val ACTION_START = "expo.modules.alarm.ACTION_START"
        const val ACTION_STOP = "expo.modules.alarm.ACTION_STOP"
        const val EXTRA_ALARM_ID = "alarm_id"
        const val EXTRA_ALARM_TYPE = "alarm_type"
        const val EXTRA_ALARM_TITLE = "alarm_title"
        const val EXTRA_SOUND_NAME = "sound_name"
        const val EXTRA_STOP_BY = "stop_by"

        @Volatile
        var isRunning = false
            private set

        // The alarm being rung, null when silent; changes with isRunning.
        @Volatile
        var ringingAlarmId: String? = null
            private set

        private val ringRequests = RingRequests()

        fun start(context: Context, alarmId: String, alarmType: String, title: String, soundName: String) {
            ringRequests.mark(alarmId, RingStart.now())
            val intent = Intent(context, AlarmService::class.java).apply {
                action = ACTION_START
                putExtra(EXTRA_ALARM_ID, alarmId)
                putExtra(EXTRA_ALARM_TYPE, alarmType)
                putExtra(EXTRA_ALARM_TITLE, title)
                putExtra(EXTRA_SOUND_NAME, soundName)
            }
            val log = AlarmLogger.getInstance(context)
            AlarmEventLine.loggingRefusal(RingKind.ALARM, ServiceStep.REQUEST, log::event) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    context.startForegroundService(intent)
                } else {
                    context.startService(intent)
                }
            }
        }

        fun stop(context: Context, by: StopBy) {
            val intent = Intent(context, AlarmService::class.java).apply {
                action = ACTION_STOP
                putExtra(EXTRA_STOP_BY, by.word)
            }
            val log = AlarmLogger.getInstance(context)
            AlarmEventLine.loggingRefusal(RingKind.ALARM, ServiceStep.STOP, log::event) { context.startService(intent) }
        }
    }

    private var wakeLock: PowerManager.WakeLock? = null

    private val handler = Handler(Looper.getMainLooper())
    private val ringBeat = RingBeat(
        now = RingStart::now,
        post = { task, delayMs -> handler.postDelayed(task, delayMs) },
        cancel = handler::removeCallbacks,
        log = { AlarmLogger.getInstance(this).d("AlarmService", it) },
    )

    override fun onBind(intent: Intent?): IBinder? = null

    // A refused promotion is logged, then thrown on as before.
    private fun promote(notification: Notification) {
        AlarmEventLine.loggingRefusal(RingKind.ALARM, ServiceStep.FOREGROUND, AlarmLogger.getInstance(this)::event) {
            startForeground(AlarmNotificationManager.NOTIFICATION_ID, notification)
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_STOP) {
            val by = StopBy.fromWord(intent.getStringExtra(EXTRA_STOP_BY))
            AlarmLogger.getInstance(this).event(AlarmEventLine.stopped(RingKind.ALARM, by, isRunning))
            stopAlarm()
            return START_NOT_STICKY
        }

        if (intent?.action == ACTION_START) {
            val alarmId = intent.getStringExtra(EXTRA_ALARM_ID)
            val redelivered = flags and START_FLAG_REDELIVERY != 0
            if (redelivered) {
                AlarmLogger.getInstance(this).d(
                    "AlarmService", "Start intent redelivered: id=$alarmId flags=$flags pid=${Process.myPid()}"
                )
                // Query exit history after the service handles the start.
                handler.post { logPreviousProcessExit(alarmId) }
            }
            val record = alarmId?.let { AlarmDatabase.getInstance(this).getAlarm(it) }
            val action = RedeliveredStart.actionFor(redelivered, RedeliveredStart.isEnded(record?.completed), isRunning)
            if (alarmId != null && action != RedeliveredStart.Action.RING) {
                AlarmLogger.getInstance(this).w("AlarmService", "Skipping ended alarm: id=$alarmId")
                if (action == RedeliveredStart.Action.SKIP_AND_STOP_THIS_START) endSkippedStart(startId)
                return START_NOT_STICKY
            } else if (alarmId != null) {
                val alarmType = intent.getStringExtra(EXTRA_ALARM_TYPE) ?: "custom"
                val title = intent.getStringExtra(EXTRA_ALARM_TITLE) ?: "Alarm"
                val soundName = intent.getStringExtra(EXTRA_SOUND_NAME) ?: "beep"
                startAlarm(alarmId, alarmType, title, soundName)
                return START_REDELIVER_INTENT
            }
        }

        // Null/unknown action: must still call startForeground to avoid crash,
        // then immediately stop
        val missing = if (intent?.action == ACTION_START) RequestPart.ALARM_ID else RequestPart.ACTION
        AlarmLogger.getInstance(this).event(AlarmEventLine.requestDropped(RequestPlace.ALARM_SERVICE, missing))
        val notificationManager = AlarmNotificationManager(this)
        val notification = notificationManager.buildAlarmNotification("", "", "Alarm")
        promote(notification.build())
        stopForeground(STOP_FOREGROUND_REMOVE)
        stopSelf()
        return START_NOT_STICKY
    }

    private fun logPreviousProcessExit(alarmId: String?) {
        val details = if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) {
            "history=unsupported"
        } else {
            try {
                val processName = Application.getProcessName()
                val exit = getSystemService(ActivityManager::class.java)
                    ?.getHistoricalProcessExitReasons(packageName, 0, 0)
                    ?.firstOrNull { it.processName == processName && it.pid != Process.myPid() }
                if (exit == null) {
                    "history=unavailable"
                } else {
                    "history=latest_same_process exitPid=${exit.pid} exitReason=${exit.reason}" +
                        " exitStatus=${exit.status} exitTimestampMs=${exit.timestamp}"
                }
            } catch (e: RuntimeException) {
                "history=lookup_failed error=${e.javaClass.simpleName}"
            }
        }
        AlarmLogger.getInstance(this).d("AlarmService", "Process exit history: id=$alarmId $details")
    }

    // The foreground start the system requires, then this start alone ends.
    private fun endSkippedStart(startId: Int) {
        val notification = AlarmNotificationManager(this).buildSilentStartNotification()
        promote(notification)
        stopForeground(STOP_FOREGROUND_REMOVE)
        stopSelf(startId)
    }

    private fun startAlarm(alarmId: String, alarmType: String, title: String, soundName: String) {
        ringingAlarmId = alarmId
        isRunning = true

        acquireWakeLock()

        val notificationManager = AlarmNotificationManager(this)
        val notification = notificationManager.buildAlarmNotification(alarmId, alarmType, title)
        promote(notification.build())

        val db = AlarmDatabase.getInstance(this)
        val settings = db.getAlarmSettings(alarmType)

        val audioManager = AlarmAudioManager.getInstance(this)
        audioManager.saveSystemVolume()

        val sound = if (settings.sound.isNotEmpty()) settings.sound else soundName
        audioManager.startAlarmSound(
            sound,
            settings.volume,
            settings.gentleWakeUpEnabled,
            settings.gentleWakeUpDuration
        )

        if (settings.vibrationEnabled) {
            audioManager.startVibration(settings.vibrationPattern)
        }

        AlarmLogger.getInstance(this).d("AlarmService", "Alarm ringing: id=$alarmId type=$alarmType sound=${soundLogLabel(sound)}")

        if (AlarmOverlayService.usesNativeOverlay(this)) {
            AlarmOverlayService.start(this, alarmId, alarmType, title)
        } else {
            AlarmLogger.getInstance(this).w("AlarmService", "Overlay permission missing — skipping full-screen challenge overlay for id=$alarmId type=$alarmType")
        }
        logRingStart(alarmId)
        ringBeat.start(alarmId)
    }

    // Runs once the sound and the overlay are up; a failure here never stops the ring.
    private fun logRingStart(alarmId: String) {
        val timing = RingStart.describe(ringRequests.take(alarmId), RingStart.now())
        val power = try {
            PowerState.describe(this)
        } catch (e: RuntimeException) {
            "power state unavailable: ${e.message}"
        }
        AlarmLogger.getInstance(this).d("AlarmService", "Ring start: id=$alarmId pid=${Process.myPid()} $timing $power")
    }

    private fun stopAlarm() {
        ringBeat.stop()
        AlarmOverlayService.stopRinging(this)

        val audioManager = AlarmAudioManager.getInstance(this)
        audioManager.stopAll()

        AlarmNotificationManager(this).cancelNotification()
        releaseWakeLock()

        ringingAlarmId = null
        stopForeground(STOP_FOREGROUND_REMOVE)
        stopSelf()
        isRunning = false
    }

    private fun acquireWakeLock() {
        if (wakeLock == null) {
            val pm = getSystemService(Context.POWER_SERVICE) as PowerManager
            wakeLock = pm.newWakeLock(
                PowerManager.PARTIAL_WAKE_LOCK,
                WAKE_LOCK_TAG
            ).apply {
                // Held for the whole ring; stopAlarm and onDestroy release it.
                // A sleeping CPU would stall the overlay's grace timer.
                @Suppress("WakelockTimeout")
                acquire()
            }
        }
    }

    private fun releaseWakeLock() {
        try {
            wakeLock?.let {
                if (it.isHeld) it.release()
            }
        } catch (e: Exception) {
            AlarmLogger.getInstance(this).d("AlarmService", "releaseWakeLock failed: ${e.message}")
        }
        wakeLock = null
    }

    override fun onTaskRemoved(rootIntent: Intent?) {
        // Covers alarms with no overlay permission, where this service is the only one alive.
        val alarmId = ringingAlarmId
        val rearmed = alarmId?.let { AlarmScheduler(this).rearmUnsolvedAlarm(it) } ?: false
        AlarmLogger.getInstance(this).event(AlarmEventLine.taskRemoved(RingKind.ALARM, alarmId != null, rearmed))
        super.onTaskRemoved(rootIntent)
    }

    override fun onDestroy() {
        super.onDestroy()
        AlarmLogger.getInstance(this).event(AlarmEventLine.serviceDestroyed(RingKind.ALARM, isRunning))
        ringBeat.stop()
        if (isRunning) {
            AlarmAudioManager.getInstance(this).stopAll()
            ringingAlarmId = null
            isRunning = false
        }
        releaseWakeLock()
    }
}
