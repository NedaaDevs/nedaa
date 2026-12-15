package dev.nedaa.android.widgets.notification

import androidx.annotation.StringRes
import dev.nedaa.android.widgets.data.PrayerData
import dev.nedaa.android.widgets.prayer.Hero
import dev.nedaa.android.widgets.prayer.HeroMode
import dev.nedaa.android.widgets.prayer.PrayerHero
import dev.nedaa.android.widgets.prayer.PrayerRows

/** The header Chronometer: down to [target] or up from it, with its caption. */
internal data class ShadeCount(val countDown: Boolean, val target: Long, @StringRes val caption: Int)

/** What one publish of the shade card shows, by the prayer widget's own figure rule. */
internal data class PrayerShade(
    val rows: PrayerRows,
    val hero: Hero,
    /** The header count, or null while the figure is the prayer time. */
    val count: ShadeCount?,
    /** The prayers after [hero]'s, for the second line. */
    val followers: List<PrayerData>,
) {
    /** The lit column; none while Imsak leads, since it has no column. */
    val litIndex: Int get() = if (hero.isImsak) NO_ROW else rows.nextIndex

    companion object {
        const val NO_ROW = -1
        private const val FOLLOWERS = 2

        /**
         * The card at the wall [clock]: drawn at the count end inside its lead, as the widget is,
         * so an early redraw already counts up. Null without times.
         */
        fun at(
            clock: Long,
            rowsAt: (Long) -> PrayerRows?,
            imsakAt: (Long) -> PrayerData?,
            ticking: Boolean,
        ): PrayerShade? {
            val now = PrayerHero.drawInstant(null, clock) { PrayerHero.ends(rowsAt(it), imsakAt(it), ticking) }
            val rows = rowsAt(now) ?: return null
            val hero = PrayerHero.pick(now, rows.previous, rows.next, imsakAt(now), ticking)
            val count = if (hero.mode == HeroMode.TIME) {
                null
            } else {
                ShadeCount(hero.mode == HeroMode.COUNTDOWN, PrayerHero.tickerTarget(hero, clock), PrayerHero.caption(hero))
            }
            return PrayerShade(rows, hero, count, rows.after(hero.prayer).take(FOLLOWERS))
        }
    }
}
