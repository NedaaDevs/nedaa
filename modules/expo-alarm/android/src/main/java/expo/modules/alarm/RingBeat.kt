package expo.modules.alarm

// Logs at a steady interval while an alarm rings. A long gap, or a last line well
// before the process ended, shows when the app stopped running.
class RingBeat(
    private val now: () -> RingStart.Clocks,
    private val post: (Runnable, Long) -> Unit,
    private val cancel: (Runnable) -> Unit,
    private val log: (String) -> Unit,
) {
    companion object {
        const val INTERVAL_MS = 30_000L
        // Twenty minutes of lines, so an unanswered ring cannot push out the rest of the log.
        const val MAX_BEATS = 40
    }

    private var pending: Runnable? = null

    fun start(alarmId: String) {
        stop()
        schedule(alarmId, beatsLeft = MAX_BEATS, last = now())
    }

    fun stop() {
        pending?.let(cancel)
        pending = null
    }

    private fun schedule(alarmId: String, beatsLeft: Int, last: RingStart.Clocks) {
        if (beatsLeft == 0) return
        val beat = Runnable {
            val current = now()
            log("Still ringing: id=$alarmId ${current.since(last)}")
            schedule(alarmId, beatsLeft - 1, current)
        }
        pending = beat
        post(beat, INTERVAL_MS)
    }
}
