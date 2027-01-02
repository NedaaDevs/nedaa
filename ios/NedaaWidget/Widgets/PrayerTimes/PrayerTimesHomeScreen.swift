import SwiftUI
import WidgetKit
import AppIntents

@available(iOS 17.0, *)
struct PrayerTimesHomeScreen: Widget {
    let kind: String = "PrayerTimesHomeScreen"
    
    var body: some WidgetConfiguration {
        AppIntentConfiguration(kind: kind, intent: PrayerTimesConfigurationIntent.self, provider: PrayerHomeScreenProvider()) { entry in
            PrayerTimesHomeScreenEntryView(entry: entry)
                .placeScheme(entry.away ? entry.phase : nil)
                .standByAware()
                .widgetSky(entry.phase, away: entry.away)
        }
        .configurationDisplayName(NSLocalizedString("prayerTimesWidgetTitle", comment: ""))
        .description(NSLocalizedString("prayerTimesWidgetDesc", comment: ""))
        .supportedFamilies([.systemSmall, .systemMedium, .systemLarge, .systemExtraLarge])
        .contentMarginsDisabled()
    }
}

@available(iOS 17.0, *)
struct PrayerTimesHomeScreenEntryView: View {
    var entry: PrayerHomeScreenEntry
    @Environment(\.widgetFamily) private var widgetFamily
    @Environment(\.colorScheme) private var colorScheme
    @Environment(\.showsBackground) private var showsBackground

    var body: some View {
        // With no sky behind it (StandBy, tinted, clear) the text is light.
        let ink = WidgetInk.forScheme(showsBackground ? colorScheme : .dark)
        Group {
            switch widgetFamily {
            case .systemMedium:
                PrayerMediumView(entry: entry, ink: ink)
            case .systemLarge:
                PrayerLargeView(entry: entry, ink: ink)
            case .systemExtraLarge:
                PrayerExtraLargeView(entry: entry, ink: ink)
            default:
                PrayerSmallView(entry: entry, ink: ink)
            }
        }
        .padding(16)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .topLeading)
        .widgetURL(URL(string: "\(AppLink.scheme):///"))
    }
}

#if swift(>=5.9)
@available(iOS 17.0, *)
#Preview(as: .systemSmall) {
    PrayerTimesHomeScreen()
} timeline: {
    PrayerHomeScreenEntry.preview
}

@available(iOS 17.0, *)
#Preview(as: .systemMedium) {
    PrayerTimesHomeScreen()
} timeline: {
    PrayerHomeScreenEntry.preview
}

@available(iOS 17.0, *)
#Preview(as: .systemLarge) {
    PrayerTimesHomeScreen()
} timeline: {
    PrayerHomeScreenEntry.preview
}

@available(iOS 17.0, *)
#Preview(as: .systemExtraLarge) {
    PrayerTimesHomeScreen()
} timeline: {
    PrayerHomeScreenEntry.preview
}
#endif

