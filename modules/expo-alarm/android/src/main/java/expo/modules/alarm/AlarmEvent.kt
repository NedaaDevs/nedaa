package expo.modules.alarm

// Named alarm events for the alarm log. Fields take a word from a closed set,
// a number or a yes/no, so no title, sound address or place reaches a line.

/** A field value from a closed set; `word` is what the line shows. */
interface LogWord {
    val word: String
}

enum class RingKind(override val word: String) : LogWord {
    ALARM("alarm"),
    ATHAN("athan"),
}

/** Why the system refused to start a ringing service. */
enum class StartRefusal(override val word: String) : LogWord {
    FOREGROUND_NOT_ALLOWED("foreground_not_allowed"),
    SECURITY("security"),
    ILLEGAL_STATE("illegal_state"),
    OTHER("other");

    companion object {
        // Matched by name: the API 31 class does not load on older phones.
        private const val FOREGROUND_REFUSAL = "ForegroundServiceStartNotAllowedException"

        fun of(error: Throwable): StartRefusal = when {
            error.javaClass.simpleName == FOREGROUND_REFUSAL -> FOREGROUND_NOT_ALLOWED
            error is SecurityException -> SECURITY
            error is IllegalStateException -> ILLEGAL_STATE
            else -> OTHER
        }
    }
}

/** The service call the system refused: the start request, the foreground promotion, or a stop request. */
enum class ServiceStep(override val word: String) : LogWord {
    REQUEST("request"),
    FOREGROUND("foreground"),
    STOP("stop"),
}

/** Where a request with a missing part was dropped. */
enum class RequestPlace(override val word: String) : LogWord {
    ALARM_RECEIVER("alarm_receiver"),
    ATHAN_RECEIVER("athan_receiver"),
    ALARM_SERVICE("alarm_service"),
    ATHAN_SERVICE("athan_service"),
}

enum class RequestPart(override val word: String) : LogWord {
    ALARM_ID("alarm_id"),
    ATHAN_ID("athan_id"),
    PRAYER_ID("prayer_id"),
    SOUND_NAME("sound"),
    ACTION("action");

    companion object {
        /** The first part an athan start needs and lacks, or null. */
        fun firstMissingAthan(athanId: String?, prayerId: String?, soundName: String?): RequestPart? = when {
            athanId == null -> ATHAN_ID
            prayerId == null -> PRAYER_ID
            soundName == null -> SOUND_NAME
            else -> null
        }
    }
}

/** Who or what ended a ring; carried as a word on the stop intent. */
enum class StopBy(override val word: String) : LogWord {
    SOLVED("solved"),
    STOPPED("stopped"),
    ABANDONED("abandoned"),
    SNOOZED("snoozed"),
    CANCEL_ALL("cancel_all"),
    STOP_EFFECTS("stop_effects"),
    APP("app"),
    NOTIFICATION("notification"),
    FINISHED("finished"),
    PLAYER_ERROR("player_error"),
    SILENCED("silenced"),
    NO_SOUND("no_sound"),
    START_FAILED("start_failed"),
    UNKNOWN("unknown");

    companion object {
        fun fromWord(word: String?): StopBy = values().firstOrNull { it.word == word } ?: UNKNOWN

        /** The stop for a challenge outcome stored in AlarmDatabase. */
        fun forOutcome(outcome: String): StopBy = when (outcome) {
            AlarmDatabase.OUTCOME_SOLVED -> SOLVED
            AlarmDatabase.OUTCOME_STOPPED -> STOPPED
            AlarmDatabase.OUTCOME_ABANDONED -> ABANDONED
            else -> UNKNOWN
        }
    }
}

/** Shows a sound name only when it resolves to a bundled resource. */
object SoundLabel {
    private const val CUSTOM = "custom"
    // Resource lookup also accepts numeric IDs.
    private val RESOURCE_NAME = Regex("^[a-z_][a-z0-9_]*(?:\\.[a-z]+)?$")

    fun of(soundName: String, isBundled: (String) -> Boolean): String =
        if (RESOURCE_NAME.matches(soundName) && isBundled(soundName)) soundName else CUSTOM
}

enum class EventLevel(override val word: String) : LogWord {
    INFO("INFO"),
    WARN("WARN"),
    ERROR("ERROR"),
}

/** One event line; built only through the typed factories below. */
class AlarmEventLine private constructor(
    private val name: String,
    val level: EventLevel,
    private val fields: List<Pair<String, String>>,
    private val error: Throwable? = null,
) {
    /** `name key=value …`, then the error's chain and frames if any. */
    fun format(): String {
        val head = (listOf(name) + fields.map { (key, value) -> "$key=$value" }).joinToString(" ")
        return if (error == null) head else "$head ${NativeCause.describe("error", error)}"
    }

    companion object {
        private const val SERVICE = "service"

        fun startRefused(kind: RingKind, step: ServiceStep, error: Throwable) = AlarmEventLine(
            "alarm.start_refused", EventLevel.ERROR,
            listOf(SERVICE to kind.word, "step" to step.word, "reason" to StartRefusal.of(error).word),
            error,
        )

        /** Runs a service call; a refusal is logged and thrown on unchanged. */
        inline fun <T> loggingRefusal(kind: RingKind, step: ServiceStep, log: (AlarmEventLine) -> Unit, call: () -> T): T =
            try {
                call()
            } catch (e: RuntimeException) {
                log(startRefused(kind, step, e))
                throw e
            }

        fun requestDropped(place: RequestPlace, missing: RequestPart) = AlarmEventLine(
            "alarm.request_dropped", EventLevel.WARN,
            listOf("where" to place.word, "missing" to missing.word),
        )

        fun stopped(kind: RingKind, by: StopBy, ringing: Boolean) = AlarmEventLine(
            "alarm.stopped", EventLevel.INFO,
            listOf(SERVICE to kind.word, "by" to by.word, "ringing" to ringing.toString()),
        )

        fun serviceDestroyed(kind: RingKind, ringing: Boolean) = AlarmEventLine(
            "alarm.service_destroyed", EventLevel.INFO,
            listOf(SERVICE to kind.word, "ringing" to ringing.toString()),
        )

        fun taskRemoved(kind: RingKind, ringing: Boolean, rearmed: Boolean) = AlarmEventLine(
            "alarm.task_removed", EventLevel.WARN,
            listOf(SERVICE to kind.word, "ringing" to ringing.toString(), "rearmed" to rearmed.toString()),
        )

        fun soundMissing(kind: RingKind) = AlarmEventLine(
            "alarm.sound_missing", EventLevel.ERROR,
            listOf(SERVICE to kind.word),
        )

        fun playFailed(kind: RingKind, error: Throwable) = AlarmEventLine(
            "alarm.play_failed", EventLevel.ERROR,
            listOf(SERVICE to kind.word),
            error,
        )

        fun playerError(kind: RingKind, what: Int, extra: Int) = AlarmEventLine(
            "alarm.player_error", EventLevel.ERROR,
            listOf(SERVICE to kind.word, "what" to what.toString(), "extra" to extra.toString()),
        )
    }
}

/** An error's class chain, masked messages, then the root's frames. */
object NativeCause {
    private const val MAX_DEPTH = 4
    private const val MAX_FRAMES = 8
    private const val MAX_MESSAGE = 200
    // The masks backtrack, so a long message is cut before they run.
    private const val MAX_MESSAGE_INPUT = 1000

    private val WHITESPACE = Regex("\\s+")

    // As the JS cleaner: an address or path runs to the end, since a file
    // name may hold spaces, and a path may open after a quote or `>`; digits
    // in any script go.
    private val MASKS = listOf(
        Regex("[a-z][a-z0-9+.-]*://.*$", RegexOption.IGNORE_CASE) to "<url>",
        Regex("(^|[\\s(=:,\\['\"`>])[~.]?/.*$") to "$1<path>",
        Regex("\\p{Nd}+([.,\u066B]\\p{Nd}+)*") to "<num>",
    )

    fun cleanMessage(message: String?): String {
        var out = (message ?: "").take(MAX_MESSAGE_INPUT).replace(WHITESPACE, " ").trim()
        for ((pattern, mask) in MASKS) out = pattern.replace(out, mask)
        // The message is written inside double quotes.
        return out.replace('"', '\'').take(MAX_MESSAGE)
    }

    private fun prefixFor(depth: Int, first: String): String = when (depth) {
        0 -> first
        1 -> "cause"
        else -> "cause$depth"
    }

    fun describe(prefix: String, error: Throwable): String {
        val chain = mutableListOf<Throwable>()
        var current: Throwable? = error
        while (current != null && chain.size < MAX_DEPTH && current !in chain) {
            chain.add(current)
            current = current.cause
        }
        val head = chain.mapIndexed { depth, e ->
            val p = prefixFor(depth, prefix)
            val type = e.javaClass.simpleName.ifEmpty { "Throwable" }
            "$p.type=$type $p.message=\"${cleanMessage(e.message)}\""
        }.joinToString(" ")
        val frames = chain.last().stackTrace.take(MAX_FRAMES).map {
            "  at ${it.className.substringAfterLast('.')}.${it.methodName}:${it.lineNumber}"
        }
        return (listOf(head) + frames).joinToString("\n")
    }
}
