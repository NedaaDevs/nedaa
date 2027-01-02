package dev.nedaa.android.widgets.prayer

import androidx.annotation.DrawableRes
import dev.nedaa.android.R
import dev.nedaa.android.widgets.data.PrayerData

/** The V3 sky behind the widget; each drawable has a night variant. */
enum class SkyPhase(
    @param:DrawableRes val background: Int,
    /** The night variant on its own, for another place's night; null in the phases the app draws light. */
    @param:DrawableRes val dark: Int? = null,
) {
    DAWN(R.drawable.widget_sky_dawn),
    DAY(R.drawable.widget_sky_plain),
    ASR(R.drawable.widget_sky_asr),
    MAGHRIB(R.drawable.widget_sky_maghrib, R.drawable.widget_sky_maghrib_dark),
    NIGHT(R.drawable.widget_sky_plain, R.drawable.widget_sky_plain_dark);

    companion object {
        private val starts = listOf(
            PrayerData.ISHA to NIGHT,
            PrayerData.MAGHRIB to MAGHRIB,
            PrayerData.ASR to ASR,
            PrayerData.SUNRISE to DAY,
            PrayerData.FAJR to DAWN,
        )

        /** Each phase starts at its prayer; [prayers] is today's, sunrise included. */
        fun at(now: Long, prayers: List<PrayerData>): SkyPhase {
            if (prayers.isEmpty()) return DAY
            return starts.firstOrNull { (name, _) ->
                prayers.firstOrNull { it.name == name }?.let { now >= it.time.time } == true
            }?.second ?: NIGHT
        }

        /** The times today when the sky changes, for a redraw at each. */
        fun changes(prayers: List<PrayerData>): List<Long> {
            val names = starts.map { it.first }.toSet()
            return prayers.filter { it.name in names }.map { it.time.time }
        }
    }
}
