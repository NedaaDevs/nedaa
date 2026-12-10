package dev.nedaa.android.widgets.prayer

import android.content.Context
import android.os.Build
import android.os.SystemClock
import android.text.format.DateFormat
import android.util.TypedValue
import android.widget.RemoteViews
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.TextUnit
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.ColorFilter
import androidx.glance.GlanceModifier
import androidx.glance.Image
import androidx.glance.ImageProvider
import androidx.glance.LocalContext
import androidx.glance.action.clickable
import androidx.glance.appwidget.AndroidRemoteViews
import androidx.glance.appwidget.action.actionStartActivity
import androidx.glance.appwidget.appWidgetBackground
import androidx.glance.appwidget.cornerRadius
import androidx.glance.background
import androidx.glance.layout.Alignment
import androidx.glance.layout.Box
import androidx.glance.layout.Column
import androidx.glance.layout.ColumnScope
import androidx.glance.layout.ContentScale
import androidx.glance.layout.Row
import androidx.glance.layout.Spacer
import androidx.glance.layout.fillMaxHeight
import androidx.glance.layout.fillMaxSize
import androidx.glance.layout.fillMaxWidth
import androidx.glance.layout.height
import androidx.glance.layout.padding
import androidx.glance.layout.size
import androidx.glance.layout.width
import androidx.glance.semantics.contentDescription
import androidx.glance.semantics.semantics
import androidx.glance.text.FontWeight
import androidx.glance.text.Text
import androidx.glance.text.TextAlign
import androidx.glance.text.TextStyle
import androidx.glance.unit.ColorProvider
import dev.nedaa.android.R
import dev.nedaa.android.widgets.common.WidgetConfig
import dev.nedaa.android.widgets.data.PrayerData
import java.text.SimpleDateFormat

/** Everything one render of the prayer widget draws. */
internal data class PrayerWidgetData(
    val rows: PrayerRows?,
    val phase: SkyPhase,
    val hijri: String,
    val city: String?,
    /** The coming occasions: name and whole days until it. */
    val occasions: List<Pair<String, Int>>,
    val now: Long,
)

/** Prayer times as the widget prints them: the clock and its AM/PM apart. */
internal class WidgetClock(context: Context, private val config: WidgetConfig) {
    private val is24Hour = DateFormat.is24HourFormat(context)
    private val clock = SimpleDateFormat(if (is24Hour) "HH:mm" else "h:mm", config.locale)
        .apply { timeZone = config.timezone }
    private val marker = if (is24Hour) null else SimpleDateFormat("a", config.locale)
        .apply { timeZone = config.timezone }

    fun clock(prayer: PrayerData): String = config.localizeNumber(clock.format(prayer.time))
    fun marker(prayer: PrayerData): String? = marker?.format(prayer.time)
    fun full(prayer: PrayerData): String = listOfNotNull(clock(prayer), marker(prayer)).joinToString(" ")
    fun digits(text: String): String = config.localizeNumber(text)
}

private val FIVE = listOf(PrayerData.FAJR, PrayerData.DHUHR, PrayerData.ASR, PrayerData.MAGHRIB, PrayerData.ISHA)
private const val DASHES = "–:––"

private fun glyphFor(name: String): Int = when (name) {
    PrayerData.FAJR -> R.drawable.widget_glyph_fajr
    PrayerData.ASR -> R.drawable.widget_glyph_asr
    PrayerData.MAGHRIB -> R.drawable.widget_glyph_maghrib
    PrayerData.ISHA -> R.drawable.widget_glyph_isha
    else -> R.drawable.widget_glyph_dhuhr
}

private fun style(color: ColorProvider, size: TextUnit, weight: FontWeight = FontWeight.Medium) =
    TextStyle(color = color, fontSize = size, fontWeight = weight)

@Composable
internal fun PrayerWidgetContent(data: PrayerWidgetData, layout: PrayerLayout, clock: WidgetClock) {
    val context = LocalContext.current
    val rows = data.rows
    val description = if (rows == null) {
        context.getString(R.string.widget_unavailable_title)
    } else {
        context.getString(R.string.widget_prayer_at, getPrayerDisplayName(rows.next.name, context), clock.full(rows.next))
    }
    val launch = context.packageManager.getLaunchIntentForPackage(context.packageName)
    var root = GlanceModifier.fillMaxSize()
        .background(ImageProvider(data.phase.background))
        .appWidgetBackground()
        .semantics { contentDescription = description }
    if (launch != null) root = root.clickable(actionStartActivity(launch))
    if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
        root = root.cornerRadius(android.R.dimen.system_app_widget_background_radius)
    }
    Box(modifier = root.padding(horizontal = 14.dp, vertical = layout.padV.dp)) {
        if (rows == null) Unavailable(data, layout) else Available(data, rows, layout, clock)
    }
}

@Composable
private fun Available(data: PrayerWidgetData, rows: PrayerRows, layout: PrayerLayout, clock: WidgetClock) {
    val hero = PrayerHero.pick(data.now, rows.previous, rows.next)
    val followers = rows.prayers.drop(rows.nextIndex + 1).take(2)
    val hijriCity = listOfNotNull(data.hijri, data.city).joinToString(" · ")
    when (layout) {
        PrayerLayout.SLIM, PrayerLayout.SLIM_WIDE -> Row(
            modifier = GlanceModifier.fillMaxSize(),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Row(modifier = GlanceModifier.defaultWeight(), verticalAlignment = Alignment.CenterVertically) {
                Head(hero.prayer, PrayerType.HEAD_SMALL.sp)
                Spacer(GlanceModifier.defaultWeight())
                Figure(hero, data.now, clock, PrayerType.FIGURE_SLIM.sp)
            }
            if (layout == PrayerLayout.SLIM_WIDE && followers.isNotEmpty()) {
                Spacer(GlanceModifier.width(16.dp))
                FollowerLine(followers, clock, GlanceModifier.defaultWeight())
            }
        }
        PrayerLayout.ROW, PrayerLayout.ROW_WIDE -> Row(modifier = GlanceModifier.fillMaxSize()) {
            Column(
                modifier = GlanceModifier.defaultWeight().fillMaxHeight(),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Head(hero.prayer, PrayerType.HEAD_SMALL.sp, glyph = false)
                Figure(hero, data.now, clock, PrayerType.FIGURE_ROW.sp)
            }
            if (layout == PrayerLayout.ROW_WIDE && followers.isNotEmpty()) {
                Spacer(GlanceModifier.width(16.dp))
                Column(
                    modifier = GlanceModifier.defaultWeight().fillMaxHeight(),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    followers.forEach { PrayerLine(it, clock, past = false, lit = false, vertical = 2.dp, horizontal = 0.dp) }
                }
            }
        }
        PrayerLayout.SQUARE -> Column(modifier = GlanceModifier.fillMaxSize()) {
            Head(hero.prayer, PrayerType.HEAD.sp)
            Figure(hero, data.now, clock, PrayerType.FIGURE.sp)
            Spacer(GlanceModifier.defaultWeight())
            followers.forEach { PrayerLine(it, clock, past = false, lit = false, vertical = 3.dp, horizontal = 0.dp) }
            Spacer(GlanceModifier.height(6.dp))
            Foot(data.city.orEmpty())
        }
        PrayerLayout.WIDE -> Row(modifier = GlanceModifier.fillMaxSize()) {
            Column(modifier = GlanceModifier.defaultWeight().fillMaxHeight()) {
                Head(hero.prayer, PrayerType.HEAD.sp)
                Figure(hero, data.now, clock, PrayerType.FIGURE.sp)
                Spacer(GlanceModifier.defaultWeight())
                Foot(hijriCity)
            }
            Spacer(GlanceModifier.width(16.dp))
            Column(modifier = GlanceModifier.defaultWeight().fillMaxHeight()) {
                rows.prayers.forEachIndexed { i, prayer ->
                    if (i > 0) Spacer(GlanceModifier.height(4.dp))
                    PrayerLine(
                        prayer, clock, past = rows.isPast(i), lit = i == rows.nextIndex,
                        vertical = 0.dp, horizontal = 8.dp, size = PrayerType.LINE_WIDE.sp,
                        modifier = GlanceModifier.defaultWeight(),
                    )
                }
            }
        }
        PrayerLayout.LARGE -> Column(modifier = GlanceModifier.fillMaxSize()) {
            Head(hero.prayer, PrayerType.HEAD.sp)
            Figure(hero, data.now, clock, PrayerType.FIGURE.sp)
            Bowl(rows)
            Columns(rows, clock)
            if (data.occasions.isNotEmpty()) Spacer(GlanceModifier.height(12.dp))
            data.occasions.forEach { (name, days) -> OccasionLine(name, days, clock) }
            Spacer(GlanceModifier.height(4.dp))
            Foot(hijriCity)
        }
    }
}

@Composable
private fun Head(prayer: PrayerData, size: TextUnit, glyph: Boolean = true) {
    val context = LocalContext.current
    Row(verticalAlignment = Alignment.CenterVertically) {
        if (glyph) {
            Glyph(prayer.name, SkyColors.accent)
            Spacer(GlanceModifier.width(8.dp))
        }
        Text(getPrayerDisplayName(prayer.name, context), style = style(SkyColors.fg, size, FontWeight.Bold), maxLines = 1)
    }
}

@Composable
private fun Glyph(name: String, color: ColorProvider, size: Dp = PrayerType.GLYPH_DP.dp) {
    Image(
        provider = ImageProvider(glyphFor(name)),
        contentDescription = null,
        modifier = GlanceModifier.size(size),
        colorFilter = ColorFilter.tint(color),
    )
}

/** The accent figure: the next prayer's time, or a ticking count. */
@Composable
private fun Figure(hero: Hero, now: Long, clock: WidgetClock, size: TextUnit) {
    if (hero.mode == HeroMode.TIME) {
        Clock(hero.prayer, clock, size, SkyColors.accentText, markerScale = 0.5f)
        return
    }
    val context = LocalContext.current
    Ticker(hero, now, size)
    val caption = if (hero.mode == HeroMode.COUNTDOWN) R.string.widget_until_athan else R.string.widget_since_athan
    Text(context.getString(caption), style = style(SkyColors.mutedSky, PrayerType.CAPTION.sp), maxLines = 1)
}

@Composable
private fun Ticker(hero: Hero, now: Long, size: TextUnit) {
    val context = LocalContext.current
    val color = SkyColors.accentText.getColor(context).toArgb()
    val views = RemoteViews(context.packageName, R.layout.widget_hero_chronometer).apply {
        val base = SystemClock.elapsedRealtime() + (hero.prayer.time.time - now)
        setChronometer(R.id.hero_chronometer, base, null, true)
        setChronometerCountDown(R.id.hero_chronometer, hero.mode == HeroMode.COUNTDOWN)
        setTextViewTextSize(R.id.hero_chronometer, TypedValue.COMPLEX_UNIT_SP, size.value)
        setTextColor(R.id.hero_chronometer, color)
    }
    AndroidRemoteViews(views)
}

@Composable
private fun Clock(
    prayer: PrayerData,
    clock: WidgetClock,
    size: TextUnit,
    color: ColorProvider,
    markerScale: Float = 0.78f,
) {
    Row(verticalAlignment = Alignment.Bottom) {
        Text(clock.clock(prayer), style = style(color, size), maxLines = 1)
        clock.marker(prayer)?.let {
            Spacer(GlanceModifier.width(2.dp))
            Text(it, style = style(color, size * markerScale), maxLines = 1)
        }
    }
}

@Composable
private fun PrayerLine(
    prayer: PrayerData,
    clock: WidgetClock,
    past: Boolean,
    lit: Boolean,
    vertical: Dp,
    horizontal: Dp,
    size: TextUnit = PrayerType.LINE.sp,
    modifier: GlanceModifier = GlanceModifier,
) {
    val context = LocalContext.current
    val nameColor = when {
        lit -> SkyColors.accentText
        past -> SkyColors.pastMutedSky
        else -> SkyColors.mutedSky
    }
    val timeColor = when {
        lit -> SkyColors.accentText
        past -> SkyColors.pastFg
        else -> SkyColors.fg
    }
    var box = modifier.fillMaxWidth()
    if (lit) box = box.background(ImageProvider(R.drawable.widget_row_lit))
    Row(modifier = box.padding(horizontal = horizontal, vertical = vertical), verticalAlignment = Alignment.CenterVertically) {
        Text(
            getPrayerDisplayName(prayer.name, context),
            style = style(nameColor, size, if (lit) FontWeight.Medium else FontWeight.Normal),
            maxLines = 1,
        )
        Spacer(GlanceModifier.defaultWeight())
        Clock(prayer, clock, size, timeColor)
    }
}

@Composable
private fun FollowerLine(followers: List<PrayerData>, clock: WidgetClock, modifier: GlanceModifier) {
    val context = LocalContext.current
    val line = followers.joinToString(" · ") { "${getPrayerDisplayName(it.name, context)} ${clock.full(it)}" }
    Text(line, modifier = modifier, style = style(SkyColors.mutedSky, 12.sp), maxLines = 1)
}

@Composable
private fun Foot(text: String) {
    Text(text, style = style(SkyColors.mutedSky, PrayerType.FOOT.sp), maxLines = 1)
}

@Composable
private fun ColumnScope.Bowl(rows: PrayerRows) {
    val context = LocalContext.current
    val rtl = context.resources.configuration.layoutDirection == android.view.View.LAYOUT_DIRECTION_RTL
    val bowl = PrayerBowl(
        ticks = PrayerBowl.ticksFor(rows.prayers.map { it.time.time }),
        sunIndex = rows.lastPassedIndex,
        rtl = rtl,
        widthDp = BOWL_WIDTH_DP,
        heightDp = BOWL_HEIGHT_DP,
        density = context.resources.displayMetrics.density,
    )
    Box(modifier = GlanceModifier.defaultWeight().fillMaxWidth().padding(top = 10.dp, bottom = 6.dp)) {
        BowlLayer(bowl.track(), SkyColors.fg)
        BowlLayer(bowl.ticks(), SkyColors.muted)
        BowlLayer(bowl.progress(), SkyColors.accent)
    }
}

private const val BOWL_WIDTH_DP = 321f
private const val BOWL_HEIGHT_DP = 100f

@Composable
private fun BowlLayer(bitmap: android.graphics.Bitmap, color: ColorProvider) {
    Image(
        provider = ImageProvider(bitmap),
        contentDescription = null,
        modifier = GlanceModifier.fillMaxSize(),
        contentScale = ContentScale.FillBounds,
        colorFilter = ColorFilter.tint(color),
    )
}

@Composable
private fun Columns(rows: PrayerRows, clock: WidgetClock) {
    val context = LocalContext.current
    Row(modifier = GlanceModifier.fillMaxWidth()) {
        rows.prayers.forEachIndexed { i, prayer ->
            if (i > 0) Spacer(GlanceModifier.width(5.dp))
            val lit = i == rows.nextIndex
            val past = rows.isPast(i)
            val ink = when {
                lit -> SkyColors.accentText
                past -> SkyColors.pastMutedSky
                else -> SkyColors.mutedSky
            }
            val time = when {
                lit -> SkyColors.accentText
                past -> SkyColors.pastFg
                else -> SkyColors.fg
            }
            val glyph = when {
                lit -> SkyColors.accentText
                past -> SkyColors.pastMuted
                else -> SkyColors.muted
            }
            Column(
                modifier = GlanceModifier.defaultWeight()
                    .background(ImageProvider(if (lit) R.drawable.widget_col_lit else R.drawable.widget_col))
                    .padding(vertical = 8.dp, horizontal = 2.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
            ) {
                Glyph(prayer.name, glyph)
                Spacer(GlanceModifier.height(3.dp))
                Text(
                    getPrayerDisplayName(prayer.name, context),
                    style = style(ink, PrayerType.COLUMN_NAME.sp).copy(textAlign = TextAlign.Center),
                    maxLines = 1,
                )
                Spacer(GlanceModifier.height(3.dp))
                Clock(prayer, clock, PrayerType.COLUMN_TIME.sp, time, markerScale = 0.7f)
            }
        }
    }
}

@Composable
private fun OccasionLine(name: String, days: Int, clock: WidgetClock) {
    val context = LocalContext.current
    val until = if (days == 0) {
        context.getString(R.string.widget_occasion_today)
    } else {
        clock.digits(context.resources.getQuantityString(R.plurals.widget_occasion_in_days, days, days))
    }
    Row(modifier = GlanceModifier.fillMaxWidth().padding(vertical = 4.dp), verticalAlignment = Alignment.CenterVertically) {
        Text(name, style = style(SkyColors.mutedSky, PrayerType.LINE.sp), maxLines = 1)
        Spacer(GlanceModifier.defaultWeight())
        Text(until, style = style(SkyColors.fg, PrayerType.LINE.sp), maxLines = 1)
    }
}

@Composable
private fun Unavailable(data: PrayerWidgetData, layout: PrayerLayout) {
    val context = LocalContext.current
    when (layout) {
        PrayerLayout.SLIM, PrayerLayout.SLIM_WIDE -> Row(
            modifier = GlanceModifier.fillMaxSize(),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Text(
                context.getString(R.string.widget_unavailable_title),
                modifier = GlanceModifier.defaultWeight(),
                style = style(SkyColors.fg, PrayerType.HEAD_SMALL.sp),
                maxLines = 1,
            )
            Spacer(GlanceModifier.width(8.dp))
            Dashes(PrayerType.FIGURE_SLIM.sp)
        }
        PrayerLayout.ROW, PrayerLayout.ROW_WIDE -> Column(
            modifier = GlanceModifier.fillMaxSize(),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Dashes(PrayerType.FIGURE_ROW.sp)
            Text(
                context.getString(R.string.widget_unavailable_title),
                style = style(SkyColors.fg, PrayerType.EMPTY_TITLE.sp),
                maxLines = 1,
            )
        }
        PrayerLayout.WIDE -> Row(modifier = GlanceModifier.fillMaxSize()) {
            Column(modifier = GlanceModifier.defaultWeight().fillMaxHeight()) {
                Spacer(GlanceModifier.defaultWeight())
                UnavailableText(bodyLines = 3)
                Spacer(GlanceModifier.height(8.dp))
                Foot(listOfNotNull(data.hijri, data.city).joinToString(" · "))
            }
            Spacer(GlanceModifier.width(16.dp))
            Column(modifier = GlanceModifier.defaultWeight().fillMaxHeight()) { DashedRows() }
        }
        PrayerLayout.SQUARE -> Column(modifier = GlanceModifier.fillMaxSize()) {
            Spacer(GlanceModifier.defaultWeight())
            Dashes(PrayerType.FIGURE.sp)
            Spacer(GlanceModifier.height(4.dp))
            UnavailableText(bodyLines = 2)
        }
        PrayerLayout.LARGE -> Column(modifier = GlanceModifier.fillMaxSize()) {
            Spacer(GlanceModifier.defaultWeight())
            Dashes(PrayerType.FIGURE.sp)
            Spacer(GlanceModifier.height(4.dp))
            UnavailableText(bodyLines = 3)
            Spacer(GlanceModifier.height(8.dp))
            Foot(listOfNotNull(data.hijri, data.city).joinToString(" · "))
        }
    }
}

/** The empty state's figure: dashes where the time would be. */
@Composable
private fun Dashes(size: TextUnit) {
    Text(DASHES, style = style(SkyColors.muted, size), maxLines = 1)
}

@Composable
private fun UnavailableText(bodyLines: Int) {
    val context = LocalContext.current
    Text(
        context.getString(R.string.widget_unavailable_title),
        style = style(SkyColors.fg, PrayerType.EMPTY_TITLE.sp),
        maxLines = 2,
    )
    Spacer(GlanceModifier.height(4.dp))
    Text(
        context.getString(R.string.widget_unavailable_body),
        style = style(SkyColors.mutedSky, PrayerType.EMPTY_BODY.sp),
        maxLines = bodyLines,
    )
}

@Composable
private fun ColumnScope.DashedRows() {
    val context = LocalContext.current
    FIVE.forEach { name ->
        Row(modifier = GlanceModifier.defaultWeight().fillMaxWidth(), verticalAlignment = Alignment.CenterVertically) {
            Text(getPrayerDisplayName(name, context), style = style(SkyColors.mutedSky, PrayerType.LINE.sp, FontWeight.Normal), maxLines = 1)
            Spacer(GlanceModifier.defaultWeight())
            Text(DASHES, style = style(SkyColors.muted, PrayerType.LINE.sp), maxLines = 1)
        }
    }
}
