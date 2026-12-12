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
import dev.nedaa.android.widgets.hijri.gregorianLabel
import dev.nedaa.android.widgets.hijri.hijriTodayLabel
import dev.nedaa.android.widgets.hijri.weekdayLabel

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
            val data = PrayerWidgetData(
                rows = prayers.rows(now),
                phase = SkyPhase.at(now, prayers.getTodaysPrayerTimes(now, showSunrise = true)?.prayers.orEmpty()),
                hijri = hijriTodayLabel(local, config),
                weekday = weekdayLabel(config, now),
                gregorian = gregorianLabel(config, now),
                city = config.snapshotText(prayers.city),
                occasions = Occasions.upcoming(local, config, OCCASIONS, now),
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
