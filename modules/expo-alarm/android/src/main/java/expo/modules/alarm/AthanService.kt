package expo.modules.alarm

import android.app.Notification
import android.app.Service
import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.media.MediaPlayer
import android.net.Uri
import android.os.Build
import android.os.IBinder
import android.os.PowerManager

class AthanService : Service() {

    companion object {
        private const val TAG = "AthanService"
        private const val WAKE_LOCK_TAG = "nedaa:athan_wake_lock"
        private const val WAKE_LOCK_TIMEOUT_MS = 5L * 60 * 1000 // 5 minutes

        const val ACTION_START = "expo.modules.alarm.ACTION_ATHAN_START"
        const val ACTION_STOP = "expo.modules.alarm.ACTION_ATHAN_STOP"
        const val EXTRA_ATHAN_ID = "athan_id"
        const val EXTRA_PRAYER_ID = "prayer_id"
        const val EXTRA_SOUND_NAME = "sound_name"
        const val EXTRA_TITLE = "title"
        const val EXTRA_STOP_LABEL = "stop_label"
        const val EXTRA_STOP_BY = "stop_by"

        @Volatile
        var isRunning = false
            private set

        fun start(context: Context, athanId: String, prayerId: String, soundName: String, title: String, stopLabel: String) {
            val intent = Intent(context, AthanService::class.java).apply {
                action = ACTION_START
                putExtra(EXTRA_ATHAN_ID, athanId)
                putExtra(EXTRA_PRAYER_ID, prayerId)
                putExtra(EXTRA_SOUND_NAME, soundName)
                putExtra(EXTRA_TITLE, title)
                putExtra(EXTRA_STOP_LABEL, stopLabel)
            }
            val log = AlarmLogger.getInstance(context)
            AlarmEventLine.loggingRefusal(RingKind.ATHAN, ServiceStep.REQUEST, log::event) {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
                    context.startForegroundService(intent)
                } else {
                    context.startService(intent)
                }
            }
        }

        fun stop(context: Context, by: StopBy) {
            if (!isRunning) return
            val intent = Intent(context, AthanService::class.java).apply {
                action = ACTION_STOP
                putExtra(EXTRA_STOP_BY, by.word)
            }
            val log = AlarmLogger.getInstance(context)
            AlarmEventLine.loggingRefusal(RingKind.ATHAN, ServiceStep.STOP, log::event) { context.startService(intent) }
        }
    }

    private var wakeLock: PowerManager.WakeLock? = null
    private var mediaPlayer: MediaPlayer? = null
    private var currentAthanId: String? = null
    private var audioFocusRequest: AudioFocusRequest? = null
    private var audioFocusListener: AudioManager.OnAudioFocusChangeListener? = null

    override fun onBind(intent: Intent?): IBinder? = null

    // A refused promotion is logged, then thrown on as before.
    private fun promote(notification: Notification) {
        AlarmEventLine.loggingRefusal(RingKind.ATHAN, ServiceStep.FOREGROUND, AlarmLogger.getInstance(this)::event) {
            startForeground(AthanNotificationManager.NOTIFICATION_ID, notification)
        }
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_START -> {
                val athanId = intent.getStringExtra(EXTRA_ATHAN_ID)
                val prayerId = intent.getStringExtra(EXTRA_PRAYER_ID)
                val soundName = intent.getStringExtra(EXTRA_SOUND_NAME)
                if (athanId == null || prayerId == null || soundName == null) {
                    val missing = RequestPart.firstMissingAthan(athanId, prayerId, soundName) ?: RequestPart.ACTION
                    logDropped(missing)
                    return START_NOT_STICKY
                }
                val title = intent.getStringExtra(EXTRA_TITLE) ?: prayerId.replaceFirstChar { it.uppercase() }
                val stopLabel = intent.getStringExtra(EXTRA_STOP_LABEL) ?: "Stop"
                startAthan(athanId, soundName, title, stopLabel)
            }
            ACTION_STOP -> stopAthan(StopBy.fromWord(intent.getStringExtra(EXTRA_STOP_BY)))
            else -> logDropped(RequestPart.ACTION)
        }
        return START_NOT_STICKY
    }

    private fun logDropped(missing: RequestPart) {
        AlarmLogger.getInstance(this).event(AlarmEventLine.requestDropped(RequestPlace.ATHAN_SERVICE, missing))
    }

    private fun getConfiguredAudioStream(athanId: String? = null): String {
        val prefs = getSharedPreferences("nedaa_athan_prefs", Context.MODE_PRIVATE)
        val key = if (athanId?.startsWith("iqama_svc_") == true) "iqama_audio_stream" else "audio_stream"
        return prefs.getString(key, "media") ?: "media"
    }

    private fun buildAudioAttributes(athanId: String? = null): AudioAttributes {
        val stream = getConfiguredAudioStream(athanId)
        AlarmLogger.getInstance(this@AthanService).d(TAG, "Building audio attributes for stream: $stream")
        return if (stream == "ringer") {
            AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_NOTIFICATION_RINGTONE)
                .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                .build()
        } else {
            AudioAttributes.Builder()
                .setUsage(AudioAttributes.USAGE_MEDIA)
                .setContentType(AudioAttributes.CONTENT_TYPE_MUSIC)
                .build()
        }
    }

    private fun isDeviceSilenced(): Boolean {
        val audioManager = getSystemService(Context.AUDIO_SERVICE) as AudioManager
        return when (audioManager.ringerMode) {
            AudioManager.RINGER_MODE_SILENT, AudioManager.RINGER_MODE_VIBRATE -> true
            else -> false
        }
    }

    private fun startAthan(athanId: String, soundName: String, title: String, stopLabel: String) {
        AlarmLogger.getInstance(this@AthanService).d(TAG, "Starting athan: sound=${SoundLabel.of(soundName)}")
        if (isRunning) {
            AlarmLogger.getInstance(this@AthanService).d(TAG, "Already playing, stopping current playback first")
            stopPlayback()
        }

        currentAthanId = athanId
        isRunning = true
        acquireWakeLock()

        val notificationManager = AthanNotificationManager(this)
        val notification = notificationManager.buildAthanNotification(title, stopLabel)
        promote(notification.build())

        val stream = getConfiguredAudioStream(athanId)
        if (stream == "media" && isDeviceSilenced()) {
            AlarmLogger.getInstance(this@AthanService).d(TAG, "Device is silenced and stream is media, skipping audio playback")
            stopAthan(StopBy.SILENCED)
            return
        }

        try {
            if (soundName.startsWith("content://")) {
                startFromUri(Uri.parse(soundName), athanId)
            } else {
                startFromResource(soundName, athanId)
            }
        } catch (e: Exception) {
            AlarmLogger.getInstance(this@AthanService).event(AlarmEventLine.playFailed(RingKind.ATHAN, e))
            stopAthan(StopBy.START_FAILED)
        }
    }

    private fun startFromResource(soundName: String, athanId: String? = null) {
        val cleanName = soundName.replace(Regex("\\.(ogg|mp3|wav|m4a|caf)$"), "")
        val resId = resources.getIdentifier(cleanName, "raw", packageName)
        if (resId == 0) {
            AlarmLogger.getInstance(this).event(AlarmEventLine.soundMissing(RingKind.ATHAN))
            stopAthan(StopBy.NO_SOUND)
            return
        }

        val uri = Uri.parse("android.resource://$packageName/$resId")
        createAndStartPlayer(uri, athanId)
    }

    private fun startFromUri(uri: Uri, athanId: String? = null) {
        createAndStartPlayer(uri, athanId)
    }

    private fun requestAudioFocus(athanId: String? = null): Boolean {
        val audioManager = getSystemService(Context.AUDIO_SERVICE) as AudioManager

        // AudioFocusRequest is API 26; pre-O uses the stream-based request.
        val result = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            val request = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK)
                .setAudioAttributes(buildAudioAttributes(athanId))
                .setOnAudioFocusChangeListener { focusChange ->
                    AlarmLogger.getInstance(this@AthanService).d(TAG, "Audio focus changed: $focusChange")
                }
                .build()
            audioFocusRequest = request
            audioManager.requestAudioFocus(request)
        } else {
            val listener = AudioManager.OnAudioFocusChangeListener { focusChange ->
                AlarmLogger.getInstance(this@AthanService).d(TAG, "Audio focus changed: $focusChange")
            }
            audioFocusListener = listener
            @Suppress("DEPRECATION")
            audioManager.requestAudioFocus(
                listener,
                if (getConfiguredAudioStream(athanId) == "ringer") AudioManager.STREAM_RING else AudioManager.STREAM_MUSIC,
                AudioManager.AUDIOFOCUS_GAIN_TRANSIENT_MAY_DUCK
            )
        }
        AlarmLogger.getInstance(this@AthanService).d(TAG, "Audio focus request result: $result")
        return result == AudioManager.AUDIOFOCUS_REQUEST_GRANTED
    }

    private fun abandonAudioFocus() {
        val audioManager = getSystemService(Context.AUDIO_SERVICE) as AudioManager
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.O) {
            audioFocusRequest?.let { audioManager.abandonAudioFocusRequest(it) }
            audioFocusRequest = null
        } else {
            @Suppress("DEPRECATION")
            audioFocusListener?.let { audioManager.abandonAudioFocus(it) }
            audioFocusListener = null
        }
    }

    private fun createAndStartPlayer(uri: Uri, athanId: String? = null) {
        val focusGranted = requestAudioFocus(athanId)
        val stream = getConfiguredAudioStream(athanId)
        AlarmLogger.getInstance(this@AthanService).d(TAG, "Audio focus granted: $focusGranted, proceeding with stream=$stream")

        val attrs = buildAudioAttributes(athanId)

        mediaPlayer = MediaPlayer().apply {
            setAudioAttributes(attrs)
            setDataSource(this@AthanService, uri)
            isLooping = false
            setOnCompletionListener {
                AlarmLogger.getInstance(this@AthanService).d(TAG, "Playback completed naturally")
                stopAthan(StopBy.FINISHED)
            }
            setOnErrorListener { _, what, extra ->
                AlarmLogger.getInstance(this@AthanService)
                    .event(AlarmEventLine.playerError(RingKind.ATHAN, what, extra))
                stopAthan(StopBy.PLAYER_ERROR)
                true
            }
            setOnPreparedListener { mp ->
                AlarmLogger.getInstance(this@AthanService).d(TAG, "MediaPlayer prepared, duration=${mp.duration}ms, starting playback")
                mp.start()
            }
            prepareAsync()
        }
    }

    private fun stopPlayback() {
        try {
            mediaPlayer?.let {
                if (it.isPlaying) it.stop()
                it.release()
            }
        } catch (e: Exception) {
            AlarmLogger.getInstance(this@AthanService).e(TAG, "Failed to stop/release MediaPlayer", e)
        }
        mediaPlayer = null
    }

    private fun stopAthan(by: StopBy) {
        AlarmLogger.getInstance(this@AthanService).event(AlarmEventLine.stopped(RingKind.ATHAN, by, isRunning))
        stopPlayback()
        abandonAudioFocus()
        AthanNotificationManager(this).cancelNotification()
        releaseWakeLock()
        isRunning = false
        currentAthanId = null
        stopForeground(STOP_FOREGROUND_REMOVE)
        stopSelf()
    }

    private fun acquireWakeLock() {
        if (wakeLock == null) {
            val pm = getSystemService(Context.POWER_SERVICE) as PowerManager
            wakeLock = pm.newWakeLock(
                PowerManager.PARTIAL_WAKE_LOCK,
                WAKE_LOCK_TAG
            ).apply {
                acquire(WAKE_LOCK_TIMEOUT_MS)
            }
        }
    }

    private fun releaseWakeLock() {
        try {
            wakeLock?.let { if (it.isHeld) it.release() }
        } catch (e: Exception) {
            AlarmLogger.getInstance(this@AthanService).e(TAG, "Failed to release wake lock", e)
        }
        wakeLock = null
    }

    override fun onDestroy() {
        super.onDestroy()
        AlarmLogger.getInstance(this).event(AlarmEventLine.serviceDestroyed(RingKind.ATHAN, isRunning))
        if (isRunning) {
            stopPlayback()
            abandonAudioFocus()
            releaseWakeLock()
            isRunning = false
        }
    }
}
