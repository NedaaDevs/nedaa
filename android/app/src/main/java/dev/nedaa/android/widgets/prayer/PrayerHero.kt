package dev.nedaa.android.widgets.prayer

import android.content.Context
import android.content.res.Resources
import android.os.Build
import dev.nedaa.android.widgets.common.WidgetConfig
import dev.nedaa.android.widgets.common.WidgetHeartbeat
import dev.nedaa.android.widgets.data.PrayerData
import java.text.DecimalFormatSymbols
import java.util.Locale

/**
 * Whether a widget shows the ticking count. It ticks while Show Timer is on
 * (Settings > Widgets, on by default) and the launcher can draw it right: the launcher draws the
 * Chronometer in the phone's system language, so that language must be the widget's and its
 * digits the widget's digits. Otherwise the figure is the prayer time.
 * When it may show is [PrayerHero]'s rule: the last 60 minutes before, 30 minutes after.
 */
object CountdownSwitch {
    /** The Show Timer setting, written by the app's widget module into [WidgetHeartbeat.PREFS]. */
    const val KEY_SHOW_TIMER = "widgetShowTimer"
    private const val ARABIC_ZERO = '\u0660'

    internal fun on(
        showTimer: Boolean,
        system: Locale,
        systemZero: Char,
        widget: Locale,
        arabicNumerals: Boolean,
    ): Boolean =
        showTimer &&
            WidgetConfig.sameLanguage(system, widget) &&
            systemZero == if (arabicNumerals) ARABIC_ZERO else '0'

    fun on(context: Context, config: WidgetConfig): Boolean {
        val showTimer = context.getSharedPreferences(WidgetHeartbeat.PREFS, Context.MODE_PRIVATE)
            .getBoolean(KEY_SHOW_TIMER, true)
        val system = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            // The in-process system resources hold the app's language here, so without
            // the phone's own language the count stays off.
            WidgetConfig.systemLocale(context) ?: return false
        } else {
            Resources.getSystem().configuration.locales[0]
        }
        return on(showTimer, system, DecimalFormatSymbols.getInstance(system).zeroDigit, config.locale, config.arabicNumerals)
    }
}

enum class HeroMode { TIME, COUNTDOWN, COUNT_UP }

/** What the widget's figure shows, and for which prayer. */
data class Hero(val mode: HeroMode, val prayer: PrayerData) {
    val isImsak: Boolean get() = prayer.name == PrayerData.IMSAK
}

object PrayerHero {
    private const val COUNT_UP_MS = 30 * 60_000L
    private const val COUNTDOWN_MS = 60 * 60_000L

    // The Chronometer rounds to the nearest second, so a countdown drawn in the window's first
    // second reads 1:00:00, wider than 59:59. The window opens one second in.
    private const val COUNTDOWN_OPENS_MS = COUNTDOWN_MS - 1_000

    /**
     * Count up for 30 min after a prayer, from its athan instant; in Ramadan, down to Imsak in
     * its last hour; down in a prayer's last hour; else its time. Imsak never counts up.
     * When a count-up and the next prayer's last hour overlap, the count-up shows.
     */
    fun pick(
        now: Long,
        previous: PrayerData?,
        next: PrayerData,
        imsak: PrayerData? = null,
        ticking: Boolean,
    ): Hero {
        // At its athan instant the next prayer has come in: it counts up from 0:00, never down to it.
        val arrived = if (next.time.time <= now) next else previous
        val sinceArrived = arrived?.let { now - it.time.time }
        val untilImsak = imsak?.let { it.time.time - now }
        return when {
            !ticking -> Hero(HeroMode.TIME, next)
            arrived != null && sinceArrived != null && sinceArrived in 0 until COUNT_UP_MS ->
                Hero(HeroMode.COUNT_UP, arrived)
            imsak != null && untilImsak != null && untilImsak in 1..COUNTDOWN_OPENS_MS -> Hero(HeroMode.COUNTDOWN, imsak)
            next.time.time - now in 1..COUNTDOWN_OPENS_MS -> Hero(HeroMode.COUNTDOWN, next)
            else -> Hero(HeroMode.TIME, next)
        }
    }

    /** The redraws a ticking figure needs to change mode on time, the athan instant included. */
    fun redraws(
        previous: PrayerData?,
        next: PrayerData,
        imsak: PrayerData? = null,
        ticking: Boolean,
    ): List<Long> =
        if (!ticking) emptyList()
        else listOfNotNull(
            next.time.time - COUNTDOWN_OPENS_MS,
            next.time.time,
            next.time.time + COUNT_UP_MS,
            previous?.let { it.time.time + COUNT_UP_MS },
            imsak?.let { it.time.time - COUNTDOWN_OPENS_MS },
            imsak?.time?.time,
        )

    /** The redraws for the widget's [rows]; none without times. */
    fun ticks(rows: PrayerRows?, imsak: PrayerData?, ticking: Boolean): List<Long> =
        rows?.let { redraws(it.previous, it.next, imsak, ticking) }.orEmpty()

    /** The first Imsak still ahead, kept only when its own date is in Ramadan. */
    fun nextImsak(now: Long, candidates: List<PrayerData>, inRamadan: (Long) -> Boolean): PrayerData? =
        candidates.sortedBy { it.time }.firstOrNull { it.time.time > now }?.takeIf { inRamadan(it.time.time) }
}
