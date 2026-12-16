package expo.modules.alarm

import java.util.concurrent.ConcurrentHashMap

// When this process asked for each alarm that has not rung yet.
class RingRequests {

    private val requestedAt = ConcurrentHashMap<String, RingStart.Clocks>()

    fun mark(alarmId: String, at: RingStart.Clocks) {
        requestedAt[alarmId] = at
    }

    fun take(alarmId: String): RingStart.Clocks? = requestedAt.remove(alarmId)
}
