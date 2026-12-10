package dev.nedaa.android.widgets.common

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import android.util.Log
import dev.nedaa.android.widgets.athkar.AthkarWorker
import dev.nedaa.android.widgets.common.WidgetPlacement.Family
import dev.nedaa.android.widgets.hijri.HijriDateWorker
import dev.nedaa.android.widgets.importantdays.ImportantDaysWorker
import dev.nedaa.android.widgets.notification.PrayerNotificationPublisher
import dev.nedaa.android.widgets.prayer.PrayerTimesWorker
import dev.nedaa.android.widgets.qada.QadaWorker
import dev.nedaa.android.widgets.ramadan.SuhoorIftarWorker

/** Re-chains each placed widget family when its work is lost or stale. */
// Reboot and update lose chains; zone, clock and language stale the drawing.
class WidgetSystemReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        Log.d("WidgetSystemReceiver", "Refreshing widgets for ${intent.action}")
        val placed = Family.entries.filter { WidgetPlacement.has(context, it) }
        armed(placed, PrayerNotificationPublisher.isEnabled(context)).forEach { arm(context, it) }
    }

    companion object {
        /** The broadcasts the manifest routes here. */
        val ACTIONS = setOf(
            Intent.ACTION_BOOT_COMPLETED,
            // An update can drop a worker class an old chain names; that chain then dies.
            Intent.ACTION_MY_PACKAGE_REPLACED,
            Intent.ACTION_TIMEZONE_CHANGED,
            Intent.ACTION_TIME_CHANGED,
            Intent.ACTION_LOCALE_CHANGED,
        )

        /** Families to re-chain; the shade card rides the prayer chain. */
        internal fun armed(placed: Collection<Family>, shadeCard: Boolean): Set<Family> =
            if (shadeCard) placed.toSet() + Family.PRAYER else placed.toSet()

        // Exhaustive, so a new family cannot be left without a chain.
        private fun arm(context: Context, family: Family) = when (family) {
            Family.PRAYER -> PrayerTimesWorker.scheduleUpdate(context, 0)
            Family.ATHKAR -> AthkarWorker.scheduleUpdate(context, 0)
            Family.QADA -> QadaWorker.schedulePeriodicUpdate(context)
            Family.IMPORTANT_DAYS -> ImportantDaysWorker.scheduleUpdate(context, 0)
            Family.SUHOOR_IFTAR -> SuhoorIftarWorker.scheduleUpdate(context, 0)
            Family.HIJRI_DATE -> HijriDateWorker.scheduleUpdate(context, 0)
        }
    }
}
