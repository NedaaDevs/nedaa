package dev.nedaa.android.widgets.prayer

import android.content.Context
import android.content.res.Resources
import android.os.Build
import androidx.annotation.StringRes
import dev.nedaa.android.R
import dev.nedaa.android.widgets.common.WidgetConfig
import dev.nedaa.android.widgets.common.WidgetHeartbeat
import dev.nedaa.android.widgets.common.WidgetRedraw
import dev.nedaa.android.widgets.data.PrayerData
import dev.nedaa.android.widgets.hijri.DayLabels
import dev.nedaa.android.widgets.hijri.dayLabels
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

    fun on(context: Context, config: WidgetConfig): Boolean =
        context.getSharedPreferences(WidgetHeartbeat.PREFS, Context.MODE_PRIVATE)
            .getBoolean(KEY_SHOW_TIMER, true) && launcherWrites(context, config)

    /** Whether a clock the launcher draws comes out in the widget's language and digits. */
    fun launcherWrites(context: Context, config: WidgetConfig): Boolean {
        val system = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            // The in-process system resources hold the app's language here, so without
            // the phone's own language the count stays off.
            WidgetConfig.systemLocale(context) ?: return false
        } else {
            Resources.getSystem().configuration.locales[0]
        }
        return on(showTimer = true, system, DecimalFormatSymbols.getInstance(system).zeroDigit, config.locale, config.arabicNumerals)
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

    // A redraw lands 1.0 to 1.4 s after its alarm, so a count's end redraws early.
    const val EDGE_LEAD_MS = 2_000L

    // A count-up whose start is over half a second ahead of the clock reads -00:01.
    private const val COUNT_UP_SLACK_MS = 499L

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

    // The redraws that change the figure's mode on time. A count's end redraws early;
    // the athan redraws again on time to set its count-up's start exactly.
    fun redraws(
        previous: PrayerData?,
        next: PrayerData,
        imsak: PrayerData? = null,
        ticking: Boolean,
    ): List<Long> =
        if (!ticking) emptyList()
        else listOfNotNull(
            next.time.time - COUNTDOWN_OPENS_MS,
            next.time.time - EDGE_LEAD_MS,
            next.time.time,
            next.time.time + COUNT_UP_MS,
            previous?.let { it.time.time + COUNT_UP_MS },
            imsak?.let { it.time.time - COUNTDOWN_OPENS_MS },
            imsak?.let { it.time.time - EDGE_LEAD_MS },
        )

    /** Where each count ends: the next athan, and Imsak in Ramadan. */
    fun ends(rows: PrayerRows?, imsak: PrayerData?, ticking: Boolean): List<Long> =
        if (!ticking || rows == null) emptyList() else listOfNotNull(rows.next.time.time, imsak?.time?.time)

    /** The early redraws before each count's end; their alarms wake the phone. */
    fun earlyEnds(rows: PrayerRows?, imsak: PrayerData?, ticking: Boolean): List<Long> =
        ends(rows, imsak, ticking).map { it - EDGE_LEAD_MS }

    /** A count's end at most [EDGE_LEAD_MS] after [now], else [now]. */
    fun drawnAt(now: Long, ends: List<Long>): Long =
        ends.filter { it > now && it - now <= EDGE_LEAD_MS }.minOrNull() ?: now

    // What a composition draws: a fresh early stamp, else the wall clock;
    // inside the lead of a count end it draws that end, stamped or not.
    fun drawInstant(stamp: Long?, clock: Long, ends: (Long) -> List<Long>): Long {
        val base = WidgetRedraw.drawnAt(stamp, clock, EDGE_LEAD_MS)
        return drawnAt(base, ends(base))
    }

    // The instant a composition draws, and its day's dates from the wall clock,
    // so a count end drawn early never turns the day.
    internal fun drawnDay(
        stamp: Long?,
        clock: Long,
        config: WidgetConfig,
        ends: (Long) -> List<Long>,
        hijri: (Long) -> String,
    ): Pair<Long, DayLabels> = drawInstant(stamp, clock, ends) to dayLabels(config, clock, hijri)

    /** The words under a count, so it reads as until Imsak, until the athan, or since it. */
    @StringRes
    fun caption(hero: Hero): Int = when {
        hero.isImsak -> R.string.widget_until_imsak
        hero.mode == HeroMode.COUNTDOWN -> R.string.widget_until_athan
        else -> R.string.widget_since_athan
    }

    // The Chronometer's target against the wall [clock]; a count-up drawn early
    // starts no more than its slack ahead, so it never reads negative.
    fun tickerTarget(hero: Hero, clock: Long): Long =
        if (hero.mode == HeroMode.COUNT_UP) minOf(hero.prayer.time.time, clock + COUNT_UP_SLACK_MS)
        else hero.prayer.time.time

    /** The redraws for the widget's [rows]; none without times. */
    fun ticks(rows: PrayerRows?, imsak: PrayerData?, ticking: Boolean): List<Long> =
        rows?.let { redraws(it.previous, it.next, imsak, ticking) }.orEmpty()

    /** The first Imsak still ahead, kept only when its own date is in Ramadan. */
    fun nextImsak(now: Long, candidates: List<PrayerData>, inRamadan: (Long) -> Boolean): PrayerData? =
        candidates.sortedBy { it.time }.firstOrNull { it.time.time > now }?.takeIf { inRamadan(it.time.time) }
}
