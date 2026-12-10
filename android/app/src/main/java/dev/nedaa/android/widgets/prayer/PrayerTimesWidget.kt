package dev.nedaa.android.widgets.prayer

import android.content.Context
import androidx.glance.GlanceId
import androidx.glance.LocalSize
import androidx.glance.LocalState
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.SizeMode
import androidx.glance.appwidget.provideContent
import dev.nedaa.android.widgets.common.NedaaWidgetTheme
import dev.nedaa.android.widgets.common.Occasions
import dev.nedaa.android.widgets.common.WidgetConfig
import dev.nedaa.android.widgets.data.PrayerDataService
import dev.nedaa.android.widgets.hijri.hijriTodayLabel

/** The prayer widget: one entry from 2x1 to 5x4, a layout per breakpoint. */
class PrayerTimesWidget : GlanceAppWidget() {

    override val sizeMode = SizeMode.Responsive(PrayerLayout.sizes)

    override suspend fun provideGlance(context: Context, id: GlanceId) {
        provideContent {
            // Observe update events so the reads below rerun in a warm session.
            LocalState.current
            val config = WidgetConfig.get(context)
            val prayers = PrayerDataService(context)
            val now = System.currentTimeMillis()
            val data = PrayerWidgetData(
                rows = PrayerRows.build(
                    now,
                    prayers.getTodaysPrayerTimes(showSunrise = false)?.prayers.orEmpty(),
                    prayers.getTomorrowsPrayerTimes(showSunrise = false)?.prayers.orEmpty(),
                ),
                phase = SkyPhase.at(now, prayers.getTodaysPrayerTimes(showSunrise = true)?.prayers.orEmpty()),
                hijri = hijriTodayLabel(context, config),
                city = prayers.city,
                occasions = Occasions.upcoming(context, config, OCCASIONS, now),
                now = now,
                imsak = prayers.getRamadanImsak(now),
            )
            val size = LocalSize.current
            NedaaWidgetTheme {
                PrayerWidgetContent(data, PrayerLayout.forSize(size.width.value, size.height.value), WidgetClock(context, config))
            }
        }
    }

    private companion object {
        const val OCCASIONS = 2
    }
}
