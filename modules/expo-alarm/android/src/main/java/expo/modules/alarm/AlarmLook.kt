package expo.modules.alarm

import android.content.Context
import android.content.res.Configuration
import android.content.res.Resources

// The app's theme, saved by JS setAlarmLook. Adaptive needs the day's lit
// spans, since native code has no prayer times of its own.
object AlarmLook {
    private const val PREFS_NAME = "alarm_look"
    private const val KEY_MODE = "mode"
    private const val KEY_FROM = "from"
    private const val KEY_UNTIL = "until"
    private const val KEY_LIGHT = "light"
    private const val SPAN_SEPARATOR = ","
    private const val END_SEPARATOR = "-"

    // As JS AppMode.
    object Mode {
        const val SYSTEM = "system"
        const val LIGHT = "light"
        const val DARK = "dark"
        const val ADAPTIVE = "adaptive"
    }

    // Lit spans end before their last moment; the stored days run from..until.
    data class Look(val mode: String, val from: Long, val until: Long, val light: List<LongRange>)

    // As JS isDarkMode: Adaptive and System follow the phone outside the days.
    fun isDark(look: Look?, now: Long, phoneDark: Boolean): Boolean {
        val mode = look?.mode ?: Mode.SYSTEM
        if (mode == Mode.ADAPTIVE && look != null && now >= look.from && now < look.until) {
            return look.light.none { now in it }
        }
        if (mode == Mode.SYSTEM || mode == Mode.ADAPTIVE) return phoneDark
        return mode == Mode.DARK
    }

    // Flat [start, end, start, end, ...] millis from JS, as spans.
    fun spansOf(moments: List<Double>): List<LongRange> {
        require(moments.size % 2 == 0) { "a span needs a start and an end" }
        return moments.chunked(2).map { (start, end) -> start.toLong() until end.toLong() }
    }

    fun encodeSpans(spans: List<LongRange>): String =
        spans.joinToString(SPAN_SEPARATOR) { "${it.first}$END_SEPARATOR${it.last + 1}" }

    fun decodeSpans(text: String): List<LongRange> =
        text.split(SPAN_SEPARATOR).filter { it.isNotEmpty() }.map { span ->
            val (start, end) = span.split(END_SEPARATOR).map { it.toLong() }
            start until end
        }

    fun save(context: Context, mode: String, from: Long, until: Long, light: List<LongRange>) {
        prefs(context).edit()
            .putString(KEY_MODE, mode)
            .putLong(KEY_FROM, from)
            .putLong(KEY_UNTIL, until)
            .putString(KEY_LIGHT, encodeSpans(light))
            .apply()
    }

    fun load(context: Context): Look? {
        val prefs = prefs(context)
        val mode = prefs.getString(KEY_MODE, null) ?: return null
        return Look(
            mode,
            prefs.getLong(KEY_FROM, 0),
            prefs.getLong(KEY_UNTIL, 0),
            decodeSpans(prefs.getString(KEY_LIGHT, "") ?: ""),
        )
    }

    // The phone's own night mode, not the app process's pinned one.
    private fun phoneDark(): Boolean =
        (Resources.getSystem().configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK) ==
            Configuration.UI_MODE_NIGHT_YES

    fun brightnessNow(context: Context): OverlayBrightness =
        if (isDark(load(context), System.currentTimeMillis(), phoneDark())) OverlayBrightness.DARK
        else OverlayBrightness.LIGHT

    private fun prefs(context: Context) =
        DeviceStorage.context(context).getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
}
