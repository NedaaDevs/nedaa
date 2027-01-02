package dev.nedaa.android.widgets.prayer

import android.content.Context
import androidx.glance.GlanceId
import androidx.glance.LocalSize
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.SizeMode
import androidx.glance.appwidget.provideContent
import dev.nedaa.android.widgets.common.NedaaWidgetTheme
import dev.nedaa.android.widgets.common.Occasions
import dev.nedaa.android.widgets.common.WidgetConfig
import dev.nedaa.android.widgets.common.WidgetLanguage
import dev.nedaa.android.widgets.common.redrawStamp
import dev.nedaa.android.widgets.data.PrayerDataService
import dev.nedaa.android.widgets.hijri.hijriTodayLabel

/** The prayer widget: one entry from 2x1 to 5x4, a layout per breakpoint. */
class PrayerTimesWidget : GlanceAppWidget() {

    override val sizeMode = SizeMode.Responsive(PrayerLayout.sizes)

    override suspend fun provideGlance(context: Context, id: GlanceId) {
        provideContent {
            val clock = System.currentTimeMillis()
            val layout = LocalSize.current.let { PrayerLayout.forSize(it.width.value, it.height.value) }
            val ownConfig = WidgetConfig.get(context)
            val local = ownConfig.localized(context)
            val own = PrayerDataService(context)
            val arrows = layout.holdsArrows && own.places.isNotEmpty()
            val away = if (arrows) PlaceTurn.current(context, own.places, clock)?.place else null
            val prayers = away?.let(own::at) ?: own
            val config = if (away == null) ownConfig else ownConfig.copy(timezone = prayers.zone)
            val ticking = CountdownSwitch.on(context, config)
            val (now, day) = PrayerHero.drawnDay(
                redrawStamp(), clock, config,
                ends = { PrayerHero.ends(prayers.rows(it), prayers.getRamadanImsak(it), ticking) },
                hijri = { hijriTodayLabel(local, config, it) },
            )
            val data = PrayerWidgetData(
                rows = prayers.rows(now),
                phase = SkyPhase.at(now, prayers.getTodaysPrayerTimes(now, showSunrise = true)?.prayers.orEmpty()),
                hijri = day.hijri,
                weekday = day.weekday,
                gregorian = day.gregorian,
                city = if (away == null) config.snapshotText(own.city) else away.name,
                occasions = Occasions.upcoming(local, ownConfig, OCCASIONS, clock),
                now = now,
                clock = clock,
                imsak = prayers.getRamadanImsak(now),
                ticking = ticking,
                arrows = arrows,
                yours = away?.let { YourClock(local, config) },
            )
            WidgetLanguage(config) {
                NedaaWidgetTheme {
                    PrayerWidgetContent(data, layout, WidgetClock(local, config))
                }
            }
        }
    }

    private companion object {
        const val OCCASIONS = 2
    }
}
