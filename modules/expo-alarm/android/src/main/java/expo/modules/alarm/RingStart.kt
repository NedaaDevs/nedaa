package expo.modules.alarm

import android.os.Process
import android.os.SystemClock

// How long an alarm took to ring, and whether the process ran meanwhile.
object RingStart {

    // awakeMs stops while the device sleeps; cpuMs stops while the process does not run.
    data class Clocks(val elapsedMs: Long, val awakeMs: Long, val cpuMs: Long) {
        fun since(earlier: Clocks): String =
            "took=${elapsedMs - earlier.elapsedMs}ms" +
                " awake=${awakeMs - earlier.awakeMs}ms" +
                " cpu=${cpuMs - earlier.cpuMs}ms"
    }

    fun now() = Clocks(
        elapsedMs = SystemClock.elapsedRealtime(),
        awakeMs = SystemClock.uptimeMillis(),
        cpuMs = Process.getElapsedCpuTime(),
    )

    // A start the system redelivers to a new process has no request in it.
    fun describe(requested: Clocks?, ringing: Clocks): String =
        if (requested == null) "start=restarted" else "start ${ringing.since(requested)}"
}
