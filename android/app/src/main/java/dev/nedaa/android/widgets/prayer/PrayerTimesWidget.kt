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
import dev.nedaa.android.widgets.hijri.dayLabels
import dev.nedaa.android.widgets.hijri.hijriTodayLabel

/** The prayer widget: one entry from 2x1 to 5x4, a layout per breakpoint. */
class PrayerTimesWidget : GlanceAppWidget() {

    override val sizeMode = SizeMode.Responsive(PrayerLayout.sizes)

    override suspend fun provideGlance(context: Context, id: GlanceId) {
        provideContent {
            val clock = System.currentTimeMillis()
            val config = WidgetConfig.get(context)
            val local = config.localized(context)
            val prayers = PrayerDataService(context)
            val ticking = CountdownSwitch.on(context, config)
            // Inside the lead of a count end, the end is drawn.
            val now = PrayerHero.drawInstant(redrawStamp(), clock) {
                PrayerHero.ends(prayers.rows(it), prayers.getRamadanImsak(it), ticking)
            }
            // The dates read the wall clock: a count end drawn early must not turn the day.
            val day = dayLabels(config, clock) { hijriTodayLabel(local, config, it) }
            val data = PrayerWidgetData(
                rows = prayers.rows(now),
                phase = SkyPhase.at(now, prayers.getTodaysPrayerTimes(now, showSunrise = true)?.prayers.orEmpty()),
                hijri = day.hijri,
                weekday = day.weekday,
                gregorian = day.gregorian,
                city = config.snapshotText(prayers.city),
                occasions = Occasions.upcoming(local, config, OCCASIONS, clock),
                now = now,
                clock = clock,
                imsak = prayers.getRamadanImsak(now),
                ticking = ticking,
            )
            val size = LocalSize.current
            WidgetLanguage(config) {
                NedaaWidgetTheme {
                    PrayerWidgetContent(data, PrayerLayout.forSize(size.width.value, size.height.value), WidgetClock(local, config))
                }
            }
        }
    }

    private companion object {
        const val OCCASIONS = 2
    }
}
