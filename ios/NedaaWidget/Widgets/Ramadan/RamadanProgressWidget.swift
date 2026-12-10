import AppIntents
import SwiftUI
import WidgetKit

// MARK: - Widget Configuration Intent

@available(iOS 17.0, *)
struct RamadanProgressConfigurationIntent: WidgetConfigurationIntent {
    static var title: LocalizedStringResource = "widget_ramadan_progress_settings"
    static var description = IntentDescription("widget_ramadan_progress_settings_desc")
}

// MARK: - Timeline Provider

@available(iOS 17.0, *)
struct RamadanProgressProvider: AppIntentTimelineProvider {
    func placeholder(in context: Context) -> RamadanEntry {
        RamadanTimeline.placeholder
    }

    func snapshot(for configuration: RamadanProgressConfigurationIntent, in context: Context) async -> RamadanEntry {
        RamadanTimeline.snapshot()
    }

    func timeline(
        for configuration: RamadanProgressConfigurationIntent, in context: Context
    ) async -> Timeline<RamadanEntry> {
        RamadanTimeline.entries(kind: "RamadanProgressWidget", isPreview: context.isPreview)
    }
}

// MARK: - Widget Definition

@available(iOSApplicationExtension 17.0, *)
struct RamadanProgressWidget: Widget {
    let kind: String = "RamadanProgressWidget"

    var body: some WidgetConfiguration {
        AppIntentConfiguration(
            kind: kind,
            intent: RamadanProgressConfigurationIntent.self,
            provider: RamadanProgressProvider()
        ) { entry in
            RamadanWidgetView(entry: entry)
                .standByAware()
                .widgetSky(entry.phase)
        }
        .configurationDisplayName(NSLocalizedString("ramadanProgressWidgetTitle", comment: ""))
        .description(NSLocalizedString("ramadanProgressWidgetDesc", comment: ""))
        .supportedFamilies([.systemMedium])
        .contentMarginsDisabledIfAvailable()
    }
}
