package dev.nedaa.android.widgets.qada

import android.content.Context
import androidx.glance.GlanceId
import androidx.glance.LocalContext
import androidx.glance.LocalSize
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.SizeMode
import androidx.glance.appwidget.provideContent
import dev.nedaa.android.R
import dev.nedaa.android.widgets.common.NedaaWidgetTheme
import dev.nedaa.android.widgets.common.Occasions
import dev.nedaa.android.widgets.common.SkyRedraw
import dev.nedaa.android.widgets.common.WidgetConfig
import dev.nedaa.android.widgets.common.WidgetLanguage
import dev.nedaa.android.widgets.common.WidgetRedraw
import dev.nedaa.android.widgets.common.WidgetSnapshot
import dev.nedaa.android.widgets.common.redrawStamp
import dev.nedaa.android.widgets.data.QadaDataService

/** Days of fasting left to make up, with a record control where 48dp fits. */
class QadaWidget : GlanceAppWidget() {

    override val sizeMode = SizeMode.Responsive(QadaLayout.sizes)

    override suspend fun provideGlance(context: Context, id: GlanceId) {
        // Glance runs this once per session and recomposes on each app update,
        // so the snapshot is read again inside the content.
        val reads = QadaSnapshotRead(QadaTaps.snapshot(context))
        provideContent {
            val now = WidgetRedraw.drawnAt(redrawStamp(), System.currentTimeMillis())
            val config = WidgetConfig.get(context)
            val qada = reads.next(WidgetSnapshot.load(context))
            val (summary, offer) = QadaDataService(context, qada).getWidgetState(now)
            val data = QadaWidgetData(
                summary = summary,
                ramadan = Occasions.upcoming(config.localized(context), config, OCCASIONS, now)
                    .firstOrNull { it.id == Occasions.RAMADAN },
                phase = SkyRedraw.phase(context, now),
                offer = offer,
            )
            val size = LocalSize.current
            WidgetLanguage(config) {
                NedaaWidgetTheme {
                    val local = LocalContext.current
                    val labels = QadaLabels(
                        local.getString(R.string.widget_qada_record),
                        local.getString(R.string.widget_qada_undo),
                    )
                    val fontScale = local.resources.configuration.fontScale
                    val layout = QadaLayout.forSize(size.width.value, size.height.value, fontScale, labels)
                    QadaWidgetContent(data, layout, config)
                }
            }
        }
    }

    private companion object {
        // Ramadan is among the first few rows JS writes.
        const val OCCASIONS = 10
    }
}
