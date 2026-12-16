import AppIntents
import SwiftUI
import WidgetKit

@available(iOSApplicationExtension 17.0, *)
/// All Prayers: three rows, turning to the rest when Dhuhr's count-up ends, or
/// at Dhuhr with the timer off; without Sunrise listed, the same at Asr.
struct AllPrayersCombinedWidget: Widget {
    let kind: String = "AllPrayersCombinedWidget"

    var body: some WidgetConfiguration {
        AppIntentConfiguration(
            kind: kind,
            intent: AllPrayersConfigurationIntent.self,
            provider: LockListProvider(kind: kind)
        ) { entry in
            LockHalfView(entry: entry, half: .turning)
                .widgetURL(URL(string: "\(AppLink.scheme):///"))
                .widgetBackground(Color.clear)
        }
        .configurationDisplayName(NSLocalizedString("allPrayersCombinedWidgetTitle", comment: ""))
        .description(NSLocalizedString("allPrayersCombinedWidgetDesc", comment: ""))
        .supportedFamilies([.accessoryRectangular])
        .contentMarginsDisabledIfAvailable()
    }
}

@available(iOSApplicationExtension 17.0, *)
/// Today's prayers: the prayer before, the next one and the one after.
struct TodayPrayersLockWidget: Widget {
    let kind: String = "TodayPrayersLockWidget"

    var body: some WidgetConfiguration {
        AppIntentConfiguration(
            kind: kind,
            intent: AllPrayersConfigurationIntent.self,
            provider: LockListProvider(kind: kind)
        ) { entry in
            LockTodayPrayersView(entry: entry)
                .widgetURL(URL(string: "\(AppLink.scheme):///"))
                .widgetBackground(Color.clear)
        }
        .configurationDisplayName(NSLocalizedString("widget_today_prayers_title", comment: ""))
        .description(NSLocalizedString("widget_today_prayers_desc", comment: ""))
        .supportedFamilies([.accessoryRectangular])
        .contentMarginsDisabledIfAvailable()
    }
}
