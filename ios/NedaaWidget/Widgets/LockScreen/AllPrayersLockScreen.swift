import AppIntents
import SwiftUI
import WidgetKit

// MARK: - Widget Configuration Intent

@available(iOS 17.0, *)
struct AllPrayersConfigurationIntent: WidgetConfigurationIntent {
    static var title: LocalizedStringResource = "widget_all_prayers_settings"
    static var description = IntentDescription("widget_all_prayers_settings_desc")
    
    @Parameter(title: "widget_show_timer", default: true)
    var showTimer: Bool
    
    @Parameter(title: "widget_show_sunrise", default: true)
    var showSunrise: Bool

    @Parameter(title: "widget_show_ramadan_labels", default: true)
    var showRamadanLabels: Bool
}

// MARK: - Timeline Provider

@available(iOS 17.0, *)
/// Every lock list's timeline: the prayer timeline, stamped with its own kind.
struct LockListProvider: AppIntentTimelineProvider {
    /// Neither protocol exposes the widget's kind, so each widget passes its own.
    let kind: String

    typealias Entry = PrayerHomeScreenEntry
    typealias Intent = AllPrayersConfigurationIntent

    func placeholder(in context: Context) -> PrayerHomeScreenEntry {
        .preview
    }

    func snapshot(for configuration: AllPrayersConfigurationIntent, in context: Context) async -> PrayerHomeScreenEntry {
        PrayerEntries.snapshot(
            showSunrise: configuration.showSunrise,
            showTimer: configuration.showTimer,
            showRamadanLabels: PrayerTimelineUtils.ramadanLabels(configuration.showRamadanLabels, kind: kind),
            isPreview: context.isPreview
        )
    }

    func timeline(for configuration: AllPrayersConfigurationIntent, in context: Context) async -> Timeline<PrayerHomeScreenEntry> {
        if !context.isPreview { WidgetHeartbeat.stamp(kind: kind) }
        return PrayerEntries.timeline(
            showSunrise: configuration.showSunrise,
            showTimer: configuration.showTimer,
            showRamadanLabels: PrayerTimelineUtils.ramadanLabels(configuration.showRamadanLabels, kind: kind)
        )
    }
}

// MARK: - Widgets

@available(iOSApplicationExtension 17.0, *)
struct MorningPrayerWidget: Widget {
    let kind: String = "MorningPrayerWidget"

    var body: some WidgetConfiguration {
        AppIntentConfiguration(
            kind: kind,
            intent: AllPrayersConfigurationIntent.self,
            provider: LockListProvider(kind: kind)
        ) { entry in
            LockHalfView(entry: entry, half: .morning)
                .widgetURL(URL(string: "myapp:///"))
                .widgetBackground(Color.clear)
        }
        .configurationDisplayName(NSLocalizedString("morningPrayersWidgetTitle", comment: ""))
        .description(NSLocalizedString("morningPrayersWidgetDesc", comment: ""))
        .supportedFamilies([.accessoryRectangular])
        .contentMarginsDisabledIfAvailable()
    }
}

@available(iOSApplicationExtension 17.0, *)
struct EveningPrayerWidget: Widget {
    let kind: String = "EveningPrayerWidget"

    var body: some WidgetConfiguration {
        AppIntentConfiguration(
            kind: kind,
            intent: AllPrayersConfigurationIntent.self,
            provider: LockListProvider(kind: kind)
        ) { entry in
            LockHalfView(entry: entry, half: .evening)
                .widgetURL(URL(string: "myapp:///"))
                .widgetBackground(Color.clear)
        }
        .configurationDisplayName(NSLocalizedString("eveningPrayersWidgetTitle", comment: ""))
        .description(NSLocalizedString("eveningPrayersWidgetDesc", comment: ""))
        .supportedFamilies([.accessoryRectangular])
        .contentMarginsDisabledIfAvailable()
    }
}
