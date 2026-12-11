package dev.nedaa.android.widgets.qada

import android.content.Context
import androidx.glance.GlanceId
import androidx.glance.LocalSize
import androidx.glance.LocalState
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.SizeMode
import androidx.glance.appwidget.provideContent
import dev.nedaa.android.widgets.common.CardLayout
import dev.nedaa.android.widgets.common.NedaaWidgetTheme
import dev.nedaa.android.widgets.common.Occasions
import dev.nedaa.android.widgets.common.SkyRedraw
import dev.nedaa.android.widgets.common.WidgetConfig
import dev.nedaa.android.widgets.common.WidgetLanguage
import dev.nedaa.android.widgets.data.QadaDataService

/** Days of fasting left to make up: from 2x1 up to 2x2, a layout per breakpoint. */
class QadaWidget : GlanceAppWidget() {

    override val sizeMode = SizeMode.Responsive(CardLayout.sizes)

    override suspend fun provideGlance(context: Context, id: GlanceId) {
        provideContent {
            // Observe update events so the reads below rerun in a warm session.
            LocalState.current
            val config = WidgetConfig.get(context)
            val now = System.currentTimeMillis()
            val data = QadaWidgetData(
                summary = QadaDataService(context).getQadaSummary(now),
                ramadan = Occasions.upcoming(config.localized(context), config, OCCASIONS, now)
                    .firstOrNull { it.id == Occasions.RAMADAN },
                phase = SkyRedraw.phase(context, now),
            )
            val size = LocalSize.current
            WidgetLanguage(config) {
                NedaaWidgetTheme {
                    QadaWidgetContent(data, CardLayout.forSize(size.width.value, size.height.value), config)
                }
            }
        }
    }

    private companion object {
        // Ramadan is among the first few rows JS writes.
        const val OCCASIONS = 10
    }
}
