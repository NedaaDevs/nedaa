package dev.nedaa.android.widgets.athkar

import android.content.Context
import androidx.glance.GlanceId
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.SizeMode
import androidx.glance.LocalSize
import androidx.glance.LocalState
import androidx.glance.appwidget.provideContent
import dev.nedaa.android.widgets.common.ATHKAR_SESSION_EVENING
import dev.nedaa.android.widgets.common.CardLayout
import dev.nedaa.android.widgets.common.NedaaWidgetTheme
import dev.nedaa.android.widgets.common.WidgetConfig
import dev.nedaa.android.widgets.common.WidgetLanguage
import dev.nedaa.android.widgets.common.SkyRedraw
import dev.nedaa.android.widgets.data.AthkarDataService

/** The Athkar session due now: from 2x1 up to 4x2, a layout per breakpoint. */
class AthkarWidget : GlanceAppWidget() {

    override val sizeMode = SizeMode.Responsive(CardLayout.sizes)

    override suspend fun provideGlance(context: Context, id: GlanceId) {
        provideContent {
            // Observe update events so the reads below rerun in a warm session.
            LocalState.current
            val config = WidgetConfig.get(context)
            val now = System.currentTimeMillis()
            val service = AthkarDataService(context)
            // The app's own period: morning from Fajr, evening from Asr until the next Fajr.
            val due = service.sessionAt(now)
            val data = AthkarWidgetData(
                session = due.period,
                done = due.done,
                total = due.total,
                morningDone = due.period == ATHKAR_SESSION_EVENING && due.summary.morningCompleted,
                streak = due.summary.currentStreak,
                finished = due.finished,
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
