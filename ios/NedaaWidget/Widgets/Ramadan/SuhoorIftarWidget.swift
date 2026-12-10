import AppIntents
import SwiftUI
import WidgetKit

// MARK: - Widget Configuration Intent

@available(iOS 17.0, *)
struct SuhoorIftarConfigurationIntent: WidgetConfigurationIntent {
    static var title: LocalizedStringResource = "widget_suhoor_iftar_settings"
    static var description = IntentDescription("widget_suhoor_iftar_settings_desc")
}

// MARK: - Timeline Provider

@available(iOS 17.0, *)
struct SuhoorIftarProvider: AppIntentTimelineProvider {
    func placeholder(in context: Context) -> RamadanEntry {
        RamadanTimeline.placeholder
    }

    func snapshot(for configuration: SuhoorIftarConfigurationIntent, in context: Context) async -> RamadanEntry {
        RamadanTimeline.snapshot()
    }

    func timeline(
        for configuration: SuhoorIftarConfigurationIntent, in context: Context
    ) async -> Timeline<RamadanEntry> {
        RamadanTimeline.entries(kind: "SuhoorIftarWidget", isPreview: context.isPreview)
    }
}

// MARK: - Widget Definition

@available(iOSApplicationExtension 17.0, *)
struct SuhoorIftarWidget: Widget {
    let kind: String = "SuhoorIftarWidget"

    var body: some WidgetConfiguration {
        AppIntentConfiguration(
            kind: kind,
            intent: SuhoorIftarConfigurationIntent.self,
            provider: SuhoorIftarProvider()
        ) { entry in
            RamadanWidgetView(entry: entry)
                .standByAware()
                .widgetSky(entry.phase)
        }
        .configurationDisplayName(NSLocalizedString("suhoorIftarWidgetTitle", comment: ""))
        .description(NSLocalizedString("suhoorIftarWidgetDesc", comment: ""))
        .supportedFamilies([.systemSmall])
        .contentMarginsDisabledIfAvailable()
    }
}
