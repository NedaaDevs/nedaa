package dev.nedaa.android.widgets.prayer

import android.content.Context
import dev.nedaa.android.R
import dev.nedaa.android.widgets.data.PrayerData

/** A prayer's name in [context]'s language. */
internal fun getPrayerDisplayName(name: String, context: Context): String {
    return when (name.lowercase()) {
        PrayerData.FAJR -> context.getString(R.string.prayer_fajr)
        PrayerData.SUNRISE -> context.getString(R.string.prayer_sunrise)
        PrayerData.DHUHR -> context.getString(R.string.prayer_dhuhr)
        PrayerData.JUMUAH -> context.getString(R.string.prayer_jumuah)
        PrayerData.ASR -> context.getString(R.string.prayer_asr)
        PrayerData.MAGHRIB -> context.getString(R.string.prayer_maghrib)
        PrayerData.ISHA -> context.getString(R.string.prayer_isha)
        PrayerData.IMSAK -> context.getString(R.string.prayer_imsak)
        else -> name.replaceFirstChar { it.uppercase() }
    }
}
