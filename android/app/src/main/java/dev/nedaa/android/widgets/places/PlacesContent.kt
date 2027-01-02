package dev.nedaa.android.widgets.places

import android.content.Context
import android.content.res.Configuration
import android.os.Build
import android.util.TypedValue
import android.widget.RemoteViews
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.GlanceModifier
import androidx.glance.LocalContext
import androidx.glance.appwidget.AndroidRemoteViews
import androidx.glance.layout.Alignment
import androidx.glance.layout.Box
import androidx.glance.layout.Spacer
import androidx.glance.layout.fillMaxSize
import androidx.glance.layout.fillMaxWidth
import androidx.glance.layout.padding
import androidx.glance.layout.width
import androidx.glance.layout.wrapContentSize
import androidx.glance.text.FontWeight
import androidx.glance.text.Text
import androidx.glance.unit.ColorProvider
import dev.nedaa.android.R
import dev.nedaa.android.widgets.common.LocalDarkSky
import dev.nedaa.android.widgets.common.LocalPhoneColours
import dev.nedaa.android.widgets.common.ReadingColumn
import dev.nedaa.android.widgets.common.ReadingRow
import dev.nedaa.android.widgets.common.SkyColors
import dev.nedaa.android.widgets.common.SkyFoot
import dev.nedaa.android.widgets.common.SkyGlyph
import dev.nedaa.android.widgets.common.SkyRoot
import dev.nedaa.android.widgets.common.reading
import dev.nedaa.android.widgets.common.skyStyle
import dev.nedaa.android.widgets.data.PrayerData
import dev.nedaa.android.widgets.prayer.Clock
import dev.nedaa.android.widgets.prayer.SkyPhase
import dev.nedaa.android.widgets.prayer.WidgetClock
import dev.nedaa.android.widgets.prayer.getPrayerDisplayName
import dev.nedaa.android.widgets.prayer.glyphFor
import dev.nedaa.android.widgets.prayer.prayerAt
import expo.modules.alarm.APP_SCHEME

/** One place as the widget draws it. */
internal data class PlaceBand(
    /** Null for the user's own city when its name is in another language. */
    val name: String?,
    val own: Boolean,
    val phase: SkyPhase,
    val next: PrayerData?,
    /** [next] by the user's own clock, or null when both keep the same time. */
    val yours: String?,
    val clock: WidgetClock,
    /** The zone of the ticking local time, or null for none. */
    val zone: String?,
) {
    fun title(context: Context): String = name ?: context.getString(R.string.widget_places_own)
}

private const val NAME_SP = 16
private const val LINE_SP = 12
private const val LINK = "$APP_SCHEME:///places"

@Composable
internal fun PlacesWidgetContent(bands: List<PlaceBand>) {
    val context = LocalContext.current
    if (bands.size < 2) return NoPlaces(bands.firstOrNull()?.phase ?: SkyPhase.DAY)
    val spoken = bands.joinToString(". ") { band ->
        val next = band.next?.let { prayerAt(it, band.clock, context) }
            ?: context.getString(R.string.widget_unavailable_title)
        listOfNotNull(band.title(context), next, band.yours).joinToString(", ")
    }
    SkyRoot(bands.first().phase.background, spoken, LINK, padV = 0.dp, padH = 0.dp) {
        ReadingColumn(modifier = GlanceModifier.fillMaxSize()) {
            bands.forEach { band ->
                Box(GlanceModifier.fillMaxWidth().defaultWeight()) {
                    CompositionLocalProvider(LocalDarkSky provides (band.phase.dark != null)) { Band(band) }
                }
            }
        }
    }
}

@Composable
private fun NoPlaces(phase: SkyPhase) {
    val context = LocalContext.current
    val title = context.getString(R.string.widget_places_empty)
    SkyRoot(phase.background, title, LINK) {
        ReadingColumn(modifier = GlanceModifier.fillMaxSize(), verticalAlignment = Alignment.Bottom) {
            Text(title, style = skyStyle(SkyColors.fg, NAME_SP.sp, FontWeight.Bold).reading(), maxLines = 1)
        }
    }
}

/** The place and its local time at the start; its next prayer, and that moment by the user's clock, at the end. */
@Composable
private fun Band(band: PlaceBand) {
    val context = LocalContext.current
    if (!LocalPhoneColours.current) BandSky(band.phase)
    ReadingRow(
        modifier = GlanceModifier.fillMaxSize().padding(horizontal = 16.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        cell {
            ReadingColumn(modifier = GlanceModifier.defaultWeight()) {
                Text(
                    band.title(context),
                    style = skyStyle(SkyColors.fg, NAME_SP.sp, FontWeight.Bold).reading(),
                    maxLines = 1,
                )
                when {
                    band.zone != null -> LocalTime(band.zone)
                    band.own && band.name != null -> SkyFoot(context.getString(R.string.widget_places_own))
                }
            }
        }
        cell { Spacer(GlanceModifier.width(8.dp)) }
        cell {
            ReadingColumn(horizontalAlignment = Alignment.End) {
                if (band.next == null) SkyFoot(context.getString(R.string.widget_unavailable_title))
                else NextPrayer(band.next, band.clock)
                band.yours?.let { SkyFoot(it) }
            }
        }
    }
}

@Composable
private fun NextPrayer(prayer: PrayerData, clock: WidgetClock) {
    val name = getPrayerDisplayName(prayer.name, LocalContext.current)
    ReadingRow(verticalAlignment = Alignment.CenterVertically) {
        cell { SkyGlyph(glyphFor(prayer.name), SkyColors.accent, 16.dp) }
        cell { Spacer(GlanceModifier.width(6.dp)) }
        cell { Text(name, style = skyStyle(SkyColors.accentText, NAME_SP.sp), maxLines = 1) }
        cell { Spacer(GlanceModifier.width(6.dp)) }
        cell { Clock(prayer, clock, NAME_SP.sp, SkyColors.fg, markerScale = 0.7f) }
    }
}

// The sky drawables have round corners; the layout pushes them out of the band.
@Composable
private fun BandSky(phase: SkyPhase) {
    val views = RemoteViews(LocalContext.current.packageName, R.layout.widget_band_sky).apply {
        setImageViewResource(R.id.band_sky, phase.dark ?: phase.background)
    }
    AndroidRemoteViews(views, GlanceModifier.fillMaxSize())
}

/** The time there now; the launcher keeps it ticking. */
@Composable
private fun LocalTime(zone: String) {
    val context = LocalContext.current
    val ink = SkyColors.mutedSky
    val views = RemoteViews(context.packageName, R.layout.widget_place_clock).apply {
        setString(R.id.place_clock, "setTimeZone", zone)
        setTextViewTextSize(R.id.place_clock, TypedValue.COMPLEX_UNIT_SP, LINE_SP.toFloat())
        // Both colours are given, so the launcher swaps them with the phone's theme between
        // redraws. Below Android 12 the layout's own colour does that, except for a dark place.
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
            setColorInt(
                R.id.place_clock, "setTextColor",
                ink.argb(context, Configuration.UI_MODE_NIGHT_NO), ink.argb(context, Configuration.UI_MODE_NIGHT_YES),
            )
        } else if (LocalDarkSky.current) {
            setTextColor(R.id.place_clock, ink.getColor(context).toArgb())
        }
    }
    AndroidRemoteViews(views, GlanceModifier.wrapContentSize())
}

/** This colour in the day or the [night] theme. */
private fun ColorProvider.argb(context: Context, night: Int): Int {
    val config = Configuration(context.resources.configuration).apply {
        uiMode = (uiMode and Configuration.UI_MODE_NIGHT_MASK.inv()) or night
    }
    return getColor(context.createConfigurationContext(config)).toArgb()
}
