package dev.nedaa.android.widgets.athkar

import android.content.Context
import androidx.glance.GlanceId
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.SizeMode
import androidx.glance.LocalSize
import androidx.glance.LocalState
import androidx.glance.appwidget.provideContent
import dev.nedaa.android.widgets.common.CardLayout
import dev.nedaa.android.widgets.common.NedaaWidgetTheme
import dev.nedaa.android.widgets.common.WidgetConfig
import dev.nedaa.android.widgets.common.WidgetLanguage
import dev.nedaa.android.widgets.common.SkyRedraw
import dev.nedaa.android.widgets.data.AthkarDataService
import dev.nedaa.android.widgets.data.PrayerData
import dev.nedaa.android.widgets.data.PrayerDataService

/** The Athkar session due now: from 2x1 up to 4x2, a layout per breakpoint. */
class AthkarWidget : GlanceAppWidget() {

    override val sizeMode = SizeMode.Responsive(CardLayout.sizes)

    override suspend fun provideGlance(context: Context, id: GlanceId) {
        provideContent {
            // Observe update events so the reads below rerun in a warm session.
            LocalState.current
            val config = WidgetConfig.get(context)
            val now = System.currentTimeMillis()
            val session = promotedAthkarSession(context)
            val (done, total) = sessionAthkarProgress(context, session)
            val summary = AthkarDataService(context).getAthkarSummary()
            val data = AthkarWidgetData(
                session = session,
                done = done,
                total = total,
                morningDone = session == ATHKAR_SESSION_EVENING && summary.morningCompleted,
                streak = summary.currentStreak,
                phase = SkyRedraw.phase(context, now),
            )
            val size = LocalSize.current
            WidgetLanguage(config) {
                NedaaWidgetTheme {
                    AthkarWidgetContent(data, CardLayout.forSize(size.width.value, size.height.value), config)
                }
            }
        }
    }
}

/**
 * Which Athkar session to surface right now: morning before Dhuhr, evening after Asr,
 * and — between the two — whichever is still incomplete (evening if both are done).
 */
internal fun promotedAthkarSession(context: Context): String {
    val dayPrayers = PrayerDataService(context).getTodaysPrayerTimes(showSunrise = false)
    val dhuhr = dayPrayers?.prayers?.firstOrNull {
        it.name == PrayerData.DHUHR || it.name == PrayerData.JUMUAH
    }?.time
    val asr = dayPrayers?.prayers?.firstOrNull { it.name == PrayerData.ASR }?.time
    val now = System.currentTimeMillis()

    return when {
        dhuhr != null && now < dhuhr.time -> ATHKAR_SESSION_MORNING
        asr != null && now >= asr.time -> ATHKAR_SESSION_EVENING
        else -> {
            val summary = AthkarDataService(context).getAthkarSummary()
            when {
                !summary.morningCompleted -> ATHKAR_SESSION_MORNING
                else -> ATHKAR_SESSION_EVENING
            }
        }
    }
}

/** Completed/total items for a single Athkar session today (thikr_id suffix `-morning`/`-evening`). */
internal fun sessionAthkarProgress(context: Context, session: String): Pair<Int, Int> =
    AthkarDataService(context).sessionProgress(session)

internal const val ATHKAR_SESSION_MORNING = "morning"
internal const val ATHKAR_SESSION_EVENING = "evening"
