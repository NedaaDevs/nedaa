package expo.modules.alarm

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioManager
import android.media.MediaPlayer
import android.media.RingtoneManager
import android.net.Uri
import android.os.Build
import android.os.Handler
import android.os.Looper
import android.os.VibrationAttributes
import android.os.VibrationEffect
import android.os.Vibrator
import android.os.VibratorManager
import android.util.TypedValue

class AlarmAudioManager(private val context: Context) {

    companion object {
        private const val AUDIO_PREFS_NAME = "alarm_audio_prefs"
        @Volatile
        private var instance: AlarmAudioManager? = null

        fun getInstance(context: Context): AlarmAudioManager {
            return instance ?: synchronized(this) {
                instance ?: AlarmAudioManager(context.applicationContext).also { instance = it }
            }
        }

        // Gentle wake-up: ramp playback attenuation from this fraction of the target
        // up to the target over the configured duration, one step per interval.
        private const val RAMP_START_FRACTION = 0.2f
        private const val RAMP_STEP_INTERVAL_MS = 1000L

        // Bundled sound of last resort when neither the chosen sound nor the device
        // default can be played.
        private const val FALLBACK_SOUND = "beep"

        // Lowest volume an alarm may play at. A stored zero — from a build that allowed
        // it — would ring silently while still vibrating, which reads as a broken alarm.
        private const val MIN_VOLUME = 0.25f
    }

    private var mediaPlayer: MediaPlayer? = null
    private var mediaPlayerGeneration = 0
    private var vibrator: Vibrator? = null
    private var isVibrating = false
    private var volume: Float = 1.0f
    private var savedSystemVolume: Int? = null

    // Gentle wake-up ramp runs on the service (main) thread via this Handler.
    private val rampHandler = Handler(Looper.getMainLooper())
    private var rampRunnable: Runnable? = null
    private var rampGeneration = 0

    private fun getVibrator(): Vibrator {
        vibrator?.let { return it }
        val v = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            val manager = context.getSystemService(Context.VIBRATOR_MANAGER_SERVICE) as VibratorManager
            manager.defaultVibrator
        } else {
            @Suppress("DEPRECATION")
            context.getSystemService(Context.VIBRATOR_SERVICE) as Vibrator
        }
        vibrator = v
        return v
    }

    private fun log(message: String) {
        AlarmLogger.getInstance(context).d("AlarmAudio", message)
    }

    private val prefs = run {
        DeviceStorage.migrate(context, preferencesName = AUDIO_PREFS_NAME)
        DeviceStorage.context(context).getSharedPreferences(AUDIO_PREFS_NAME, Context.MODE_PRIVATE)
    }
    private val PREF_SAVED_VOLUME = "saved_system_volume"

    @Synchronized
    fun saveSystemVolume() {
        if (savedSystemVolume != null) return
        // A pref value surviving from a session that never restored means the stream
        // is still forced high; adopt the persisted user volume rather than reading
        // (and re-saving) the forced-high current volume over it.
        val persisted = prefs.getInt(PREF_SAVED_VOLUME, -1).takeIf { it >= 0 }
        if (persisted != null) {
            savedSystemVolume = persisted
            log("Adopted persisted system volume: $persisted")
            return
        }
        val am = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
        savedSystemVolume = am.getStreamVolume(AudioManager.STREAM_ALARM)
        prefs.edit().putInt(PREF_SAVED_VOLUME, savedSystemVolume!!).apply()
        log("Saved system volume: $savedSystemVolume")
    }

    @Synchronized
    fun restoreSystemVolume() {
        val vol = savedSystemVolume ?: prefs.getInt(PREF_SAVED_VOLUME, -1).takeIf { it >= 0 }
        if (vol != null) {
            try {
                val am = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
                am.setStreamVolume(AudioManager.STREAM_ALARM, vol, 0)
                log("Restored system volume to: $vol")
            } catch (e: Exception) {
                log("Failed to restore volume: ${e.message}")
            }
        }
        savedSystemVolume = null
        prefs.edit().remove(PREF_SAVED_VOLUME).apply()
    }

    fun startAlarmSound(soundName: String): Boolean {
        return startAlarmSound(soundName, 1.0f, false, 0)
    }

    fun startAlarmSound(soundName: String, volumeLevel: Float): Boolean {
        return startAlarmSound(soundName, volumeLevel, false, 0)
    }

    @Synchronized
    fun startAlarmSound(
        soundName: String,
        volumeLevel: Float,
        gentleWakeUpEnabled: Boolean,
        gentleWakeUpDurationMinutes: Int
    ): Boolean {
        stopAlarmSound()
        log("Starting alarm sound=${context.soundLogLabel(soundName)} volumeLevel=$volumeLevel gentle=$gentleWakeUpEnabled/${gentleWakeUpDurationMinutes}min")
        try {
            volume = volumeLevel.coerceIn(MIN_VOLUME, 1f)

            // Set alarm stream volume based on setting (0.0-1.0 mapped to system range).
            // The gentle ramp modulates per-player attenuation only, never this stream,
            // so it never fights saveSystemVolume/restoreSystemVolume.
            val audioManager = context.getSystemService(Context.AUDIO_SERVICE) as AudioManager
            val maxVol = audioManager.getStreamMaxVolume(AudioManager.STREAM_ALARM)
            val targetVol = (maxVol * volume).toInt().coerceIn(1, maxVol)
            audioManager.setStreamVolume(AudioManager.STREAM_ALARM, targetVol, 0)
            log("Set system alarm volume to $targetVol/$maxVol (from setting $volumeLevel)")

            val gentleActive = gentleWakeUpEnabled && gentleWakeUpDurationMinutes > 0
            val startVolume = if (gentleActive) volume * RAMP_START_FRACTION else volume

            if (!startPlayer(soundCandidates(soundName), startVolume)) return false

            if (gentleActive) {
                startVolumeRamp(volume, gentleWakeUpDurationMinutes)
            }
            return true
        } catch (e: Exception) {
            log("Failed to start alarm sound: ${NativeCause.cleanMessage(e.message)}")
            cancelVolumeRamp()
            mediaPlayer?.release()
            mediaPlayer = null
            return false
        }
    }

    // Playback sources in preference order: the chosen sound, the device's default
    // alarm, then the bundled fallback. An alarm that makes no sound is a worse
    // failure than an alarm that makes the wrong one.
    private fun soundCandidates(soundName: String): List<Uri> {
        val chosen = if (soundName.startsWith("content://")) {
            Uri.parse(soundName)
        } else {
            resourceUri(context.findSoundResource(soundName)).also {
                if (it == null) log("No bundled resource for requested sound")
            }
        }
        return listOfNotNull(
            chosen,
            RingtoneManager.getDefaultUri(RingtoneManager.TYPE_ALARM),
            resourceUri(context.findSoundResource(FALLBACK_SOUND))
        ).distinct()
    }

    private fun resourceUri(resId: Int): Uri? =
        if (resId == 0) null else Uri.parse("android.resource://${context.packageName}/$resId")

    // Every source plays through MediaPlayer with USAGE_ALARM, so it follows the alarm
    // stream, the alarm Do Not Disturb rules and the gentle ramp. The Ringtone API
    // defaults to USAGE_NOTIFICATION_RINGTONE, which is inaudible on a phone set to
    // vibrate. Steps to the next candidate when a source cannot open or decode.
    @Synchronized
    private fun startPlayer(candidates: List<Uri>, startVolume: Float, index: Int = 0): Boolean {
        if (index >= candidates.size) {
            log("No alarm sound source could be played")
            return false
        }
        val uri = candidates[index]
        // The position, never the address: a custom sound is a content address.
        val source = "source ${index + 1}/${candidates.size}"

        // A stop (or a newer start) can run between prepareAsync and the queued
        // callbacks; a generation token plus identity check make the callback a no-op
        // so start() never lands on a released or superseded player. The player is
        // published before prepareAsync, so that check cannot reject its own player.
        // Both callbacks hold the monitor across check and action, so a stop landing
        // mid-callback cannot be overtaken by a retry.
        val generation = ++mediaPlayerGeneration
        val player = MediaPlayer()
        mediaPlayer = player
        return try {
            player.setAudioAttributes(
                AudioAttributes.Builder()
                    .setUsage(AudioAttributes.USAGE_ALARM)
                    .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                    .build()
            )
            player.setDataSource(context, uri)
            player.isLooping = true
            player.setVolume(startVolume, startVolume)
            player.setOnPreparedListener { mp ->
                synchronized(this) {
                    if (generation == mediaPlayerGeneration && mp === mediaPlayer) {
                        try {
                            mp.start()
                            log("MediaPlayer prepared and started: $source")
                        } catch (e: Exception) {
                            log("MediaPlayer start failed on $source: ${NativeCause.cleanMessage(e.message)}")
                            releasePlayer(mp)
                            startPlayer(candidates, startVolume, index + 1)
                        }
                    }
                }
            }
            player.setOnErrorListener { mp, what, extra ->
                synchronized(this) {
                    if (generation == mediaPlayerGeneration) {
                        log("MediaPlayer error on $source: what=$what extra=$extra")
                        releasePlayer(mp)
                        startPlayer(candidates, startVolume, index + 1)
                    }
                }
                true
            }
            player.prepareAsync()
            true
        } catch (e: Exception) {
            log("Cannot open $source: ${NativeCause.cleanMessage(e.message)}")
            releasePlayer(player)
            startPlayer(candidates, startVolume, index + 1)
        }
    }

    @Synchronized
    private fun releasePlayer(player: MediaPlayer) {
        try {
            player.release()
        } catch (_: Exception) {}
        if (mediaPlayer === player) mediaPlayer = null
    }

    // Steps the per-player attenuation from RAMP_START_FRACTION*target up to target,
    // one step per RAMP_STEP_INTERVAL_MS, over the given duration. A generation token
    // makes any step that survives a cancel a no-op, so nothing fires after stop.
    private fun startVolumeRamp(targetAtten: Float, durationMinutes: Int) {
        cancelVolumeRamp()
        val durationMs = durationMinutes * 60_000L
        val totalSteps = (durationMs / RAMP_STEP_INTERVAL_MS).toInt().coerceAtLeast(1)
        val startAtten = targetAtten * RAMP_START_FRACTION
        val generation = ++rampGeneration
        var step = 0
        log("Gentle wake-up ramp $startAtten -> $targetAtten over ${durationMinutes}min ($totalSteps steps)")
        rampRunnable = object : Runnable {
            override fun run() {
                if (generation != rampGeneration) return
                step++
                val fraction = (step.toFloat() / totalSteps).coerceAtMost(1f)
                applyPlaybackVolume(startAtten + (targetAtten - startAtten) * fraction)
                if (fraction < 1f) {
                    rampHandler.postDelayed(this, RAMP_STEP_INTERVAL_MS)
                } else {
                    rampRunnable = null
                    log("Gentle wake-up ramp complete at $targetAtten")
                }
            }
        }
        rampHandler.postDelayed(rampRunnable!!, RAMP_STEP_INTERVAL_MS)
    }

    private fun cancelVolumeRamp() {
        rampGeneration++
        rampRunnable?.let { rampHandler.removeCallbacks(it) }
        rampRunnable = null
    }

    // Applies attenuation to whichever player is active. Does not touch the `volume`
    // field (the ramp target) or the STREAM_ALARM system volume.
    private fun applyPlaybackVolume(atten: Float) {
        val v = atten.coerceIn(0f, 1f)
        try {
            mediaPlayer?.setVolume(v, v)
        } catch (e: Exception) {
            log("applyPlaybackVolume mediaPlayer failed: ${e.message}")
        }
    }

    @Synchronized
    fun stopAlarmSound() {
        cancelVolumeRamp()
        // Invalidate any in-flight prepareAsync callback before releasing the player.
        mediaPlayerGeneration++
        try {
            mediaPlayer?.let {
                if (it.isPlaying) it.stop()
                it.release()
            }
        } catch (_: Exception) {}
        mediaPlayer = null
    }

    @Synchronized
    fun isPlaying(): Boolean {
        return try {
            mediaPlayer?.isPlaying == true
        } catch (e: Exception) {
            AlarmLogger.getInstance(context).d("AlarmAudio", "isPlaying check failed: ${e.message}")
            false
        }
    }

    @Synchronized
    fun setVolume(vol: Float) {
        volume = vol.coerceIn(0f, 1f)
        try {
            mediaPlayer?.setVolume(volume, volume)
        } catch (e: Exception) {
            AlarmLogger.getInstance(context).d("AlarmAudio", "setVolume failed: ${e.message}")
        }
    }

    fun getVolume(): Float = volume

    fun startVibration() {
        startVibration("default")
    }

    @Synchronized
    fun startVibration(patternName: String) {
        if (isVibrating) return
        isVibrating = true
        log("Starting vibration with pattern=$patternName")
        try {
            val vib = getVibrator()
            val pattern = when (patternName) {
                "gentle" -> longArrayOf(0, 200, 800, 200, 800, 200, 800)
                "aggressive" -> longArrayOf(0, 100, 100, 100, 100, 100, 100, 100, 100)
                else -> longArrayOf(0, 800, 200, 800, 200, 800, 200, 800) // default
            }
            // Alarm usage keeps the vibration through Battery Saver, which drops unknown usage.
            when {
                Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU -> vib.vibrate(
                    VibrationEffect.createWaveform(pattern, 0),
                    VibrationAttributes.createForUsage(VibrationAttributes.USAGE_ALARM)
                )
                Build.VERSION.SDK_INT >= Build.VERSION_CODES.O -> vib.vibrate(
                    VibrationEffect.createWaveform(pattern, 0),
                    AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_ALARM).build()
                )
                else -> {
                    @Suppress("DEPRECATION")
                    vib.vibrate(pattern, 0)
                }
            }
        } catch (e: Exception) {
            log("Failed to start vibration: ${e.message}")
            isVibrating = false
        }
    }

    @Synchronized
    fun stopVibration() {
        if (!isVibrating) return
        isVibrating = false
        try {
            getVibrator().cancel()
        } catch (e: Exception) {
            AlarmLogger.getInstance(context).d("AlarmAudio", "stopVibration failed: ${e.message}")
        }
    }

    @Synchronized
    fun stopAll() {
        stopAlarmSound()
        stopVibration()
        restoreSystemVolume()
    }
}

private const val RAW_RESOURCE_TYPE = "raw"
private val SOUND_EXTENSION = Regex("\\.(ogg|mp3|wav|m4a|caf)$")

internal fun Context.findSoundResource(name: String): Int {
    val cleanName = name.replace(SOUND_EXTENSION, "")
    return resources.getIdentifier(cleanName, RAW_RESOURCE_TYPE, packageName)
}

internal fun Context.soundLogLabel(name: String): String =
    SoundLabel.of(name, this::isBundledSound)

private fun Context.isBundledSound(name: String): Boolean {
    val id = findSoundResource(name)
    if (id == 0) return false

    // The raw resource directory also holds XML.
    val value = TypedValue()
    resources.getValue(id, value, true)
    return value.string?.let(SOUND_EXTENSION::containsMatchIn) ?: false
}
