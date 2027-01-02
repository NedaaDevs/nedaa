package dev.nedaa.android.widgets.common

import android.content.Context
import dev.nedaa.android.widgets.qada.QadaJournalJson
import dev.nedaa.android.widgets.qada.QadaLedger
import org.json.JSONArray
import org.json.JSONException
import org.json.JSONObject
import java.io.File
import java.util.Calendar
import java.util.TimeZone

data class SnapshotConfig(
    val useWesternNumerals: Boolean,
    val timezone: String,
    val hijriDaysOffset: Int,
    /** The app language the snapshot text is written in. */
    val language: String? = null,
)
data class SnapshotDay(val date: Int, val timings: JSONObject, val otherTimings: JSONObject)
data class SnapshotPrayerTimes(val timezone: String, val days: List<SnapshotDay>)
/** A place saved beside the user's own, named as the app names it. */
data class SnapshotPlace(val id: String, val name: String, val times: SnapshotPrayerTimes)
/** Today's Hijri date as the app shows it; the parts are 0 in an older snapshot. */
data class SnapshotHijriToday(
    val date: Int,
    val hijriLabel: String,
    val day: Int = 0,
    val month: Int = 0,
    val year: Int = 0,
)
/** The current Ramadan, or the next one outside it, as the app counts it. */
data class SnapshotRamadan(val startISO: String, val length: Int)
data class SnapshotImportantDay(val id: String, val name: String, val hijriLabel: String, val dateISO: String)
data class SnapshotSession(val completed: Int, val total: Int, val completedAt: String?)
data class SnapshotStreak(val current: Int, val longest: Int)

internal const val ATHKAR_SESSION_MORNING = "morning"
internal const val ATHKAR_SESSION_EVENING = "evening"

/** One stretch of an athkar period, credited to [day]; [until] is not part of it. */
data class AthkarSpan(val from: Long, val until: Long, val period: String, val day: Int)
data class SnapshotAthkar(
    val date: Int,
    val morning: SnapshotSession,
    val evening: SnapshotSession,
    val streak: SnapshotStreak,
    /** The day the counts belong to; a snapshot from before this field carries [date]. */
    val creditedDay: Int = date,
    /** The periods the app worked out from its stored times, in order. */
    val periods: List<AthkarSpan> = emptyList(),
)
data class SnapshotQada(
    val date: Int,
    val totalMissed: Int,
    val totalCompleted: Int,
    val completedToday: Int,
    /** The rows the widget's record rule reads; null in an older snapshot. */
    val ledger: QadaLedger? = null,
    /** The newest widget tap the app has written. */
    val widgetOpsApplied: Long = 0,
)

/**
 * The document JS writes for the widgets. Every group is nullable: a document missing one
 * group still serves the others, and each reader falls back on its own.
 */
data class Snapshot(
    val writtenAt: Long,
    val config: SnapshotConfig?,
    val prayerTimes: SnapshotPrayerTimes?,
    val hijriToday: SnapshotHijriToday?,
    val importantDays: List<SnapshotImportantDay>?,
    val ramadan: SnapshotRamadan?,
    val athkar: SnapshotAthkar?,
    val qada: SnapshotQada?,
    /** The place the times are for, as the app names it; null when unknown. */
    val city: String?,
    /** The places saved beside the user's own, in the app's order. */
    val places: List<SnapshotPlace> = emptyList(),
)

/**
 * The only way widget code reads app data. JS writes `files/widgets/snapshot.json` through
 * expo-sqlite's own connection, so no second SQLite library ever opens the databases
 * from this process — that second attacher is what truncated the WAL index under a live
 * mapping.
 */
object WidgetSnapshot {
    const val VERSION = 1
    private const val DIR = "widgets"
    private const val FILE = "snapshot.json"

    fun load(context: Context): Snapshot? =
        read(File(File(context.filesDir, DIR), FILE)) { event, error ->
            WidgetDiagnosticLog.record(context, event, error = error)
        }

    internal fun read(file: File, emit: (WidgetDiagnosticEvent, Throwable?) -> Unit): Snapshot? {
        if (!file.exists()) {
            runCatching { emit(WidgetDiagnosticEvent.SNAPSHOT_MISSING, null) }
            return null
        }
        return try {
            parse(file.readText()).also {
                if (it == null) runCatching { emit(WidgetDiagnosticEvent.SNAPSHOT_BROKEN, null) }
            }
        } catch (e: Exception) {
            runCatching { emit(WidgetDiagnosticEvent.SNAPSHOT_BROKEN, e) }
            null
        }
    }

    /** Null for anything that is not a complete document of the known version. */
    internal fun parse(json: String): Snapshot? {
        val root = try {
            JSONObject(json)
        } catch (_: JSONException) {
            return null
        }
        if (root.optInt("version", -1) != VERSION) return null
        return Snapshot(
            writtenAt = root.optLong("writtenAt", 0L),
            config = root.optJSONObject("config")?.let {
                SnapshotConfig(
                    useWesternNumerals = it.optBoolean("useWesternNumerals", false),
                    timezone = it.optString("timezone", ""),
                    hijriDaysOffset = it.optInt("hijriDaysOffset", 0),
                    language = it.optString("language", "").ifEmpty { null },
                )
            },
            prayerTimes = root.optJSONObject("prayerTimes")?.let(::prayerTimes),
            hijriToday = root.optJSONObject("hijriToday")?.let {
                SnapshotHijriToday(
                    it.optInt("date", 0),
                    it.optString("hijriLabel", ""),
                    it.optInt("day", 0),
                    it.optInt("month", 0),
                    it.optInt("year", 0),
                )
            },
            ramadan = root.optJSONObject("ramadan")?.let {
                SnapshotRamadan(it.optString("ramadanStartISO", ""), it.optInt("ramadanLength", 0))
                    .takeIf { r -> r.startISO.isNotBlank() && r.length > 0 }
            },
            importantDays = root.optJSONArray("importantDays")?.let { arr ->
                objects(arr).map {
                    SnapshotImportantDay(
                        it.optString("id", ""),
                        it.optString("name", ""),
                        it.optString("hijriLabel", ""),
                        it.optString("dateISO", ""),
                    )
                }
            },
            athkar = root.optJSONObject("athkar")?.let { a ->
                val streak = a.optJSONObject("streak")
                SnapshotAthkar(
                    date = a.optInt("date", 0),
                    morning = session(a.optJSONObject("morning")),
                    evening = session(a.optJSONObject("evening")),
                    streak = SnapshotStreak(streak?.optInt("current", 0) ?: 0, streak?.optInt("longest", 0) ?: 0),
                    creditedDay = a.optInt("creditedDay", a.optInt("date", 0)),
                    periods = objects(a.optJSONArray("periods")).mapNotNull(::athkarSpan),
                )
            },
            qada = root.optJSONObject("qada")?.let {
                SnapshotQada(
                    it.optInt("date", 0),
                    it.optInt("totalMissed", 0),
                    it.optInt("totalCompleted", 0),
                    it.optInt("completedToday", 0),
                    QadaJournalJson.ledger(it),
                    it.optLong("widgetOpsApplied", 0L),
                )
            },
            city = root.optString("city", "").takeIf { it.isNotBlank() },
            places = objects(root.optJSONArray("places")).mapNotNull(::place),
        )
    }

    private fun prayerTimes(o: JSONObject) = SnapshotPrayerTimes(
        timezone = o.optString("timezone", ""),
        days = objects(o.optJSONArray("days")).mapNotNull { d ->
            val timings = d.optJSONObject("timings") ?: return@mapNotNull null
            SnapshotDay(d.optInt("date", 0), timings, d.optJSONObject("otherTimings") ?: JSONObject())
        },
    )

    // Without a zone its times would be drawn by the phone's, so such a place is left out.
    private fun place(o: JSONObject): SnapshotPlace? =
        SnapshotPlace(o.optString("id", ""), o.optString("name", ""), prayerTimes(o))
            .takeIf { it.id.isNotBlank() && it.name.isNotBlank() && it.times.timezone.isNotBlank() }

    /** YYYYMMDD for the instant in the zone, matching JS's `dateToInt(toZonedTime(...))`. */
    internal fun dateIntFor(nowMillis: Long, tz: TimeZone): Int {
        val c = Calendar.getInstance(tz).apply { timeInMillis = nowMillis }
        return c.get(Calendar.YEAR) * 10000 + (c.get(Calendar.MONTH) + 1) * 100 + c.get(Calendar.DAY_OF_MONTH)
    }

    private val ATHKAR_SESSIONS = setOf(ATHKAR_SESSION_MORNING, ATHKAR_SESSION_EVENING)

    internal fun athkarSpan(o: JSONObject): AthkarSpan? {
        val from = o.optLong("from", -1)
        val until = o.optLong("until", -1)
        val period = o.optString("period", "")
        val day = o.optInt("day", 0)
        // An unknown period or a missing day would draw the wrong session; drop the span.
        if (from < 0 || until <= from || period !in ATHKAR_SESSIONS || day <= 0) return null
        return AthkarSpan(from, until, period, day)
    }

    private fun objects(arr: JSONArray?): List<JSONObject> =
        if (arr == null) emptyList() else (0 until arr.length()).mapNotNull { arr.optJSONObject(it) }

    // optString turns a JSON null into the text "null"; isNull is the only honest check.
    private fun session(o: JSONObject?): SnapshotSession = SnapshotSession(
        completed = o?.optInt("completed", 0) ?: 0,
        total = o?.optInt("total", 0) ?: 0,
        completedAt = o?.takeUnless { it.isNull("completedAt") }?.optString("completedAt"),
    )
}
