import AppIntents
import Foundation

/// A screen a Control opens, by its path in the app's routes.
enum NedaaScreen: String, CaseIterable {
    case qibla = "compass"
    case athkar = "athkar"
    case prayerTimes = ""

    /// The app's deep link to the screen.
    var url: URL { URL(string: "myapp:///\(rawValue)")! }
}

/// Opens the app, then hands the screen's link to the app's own URL handling.
@available(iOS 18.0, *)
struct OpenNedaaScreenIntent: AppIntent {
    static let title: LocalizedStringResource = "Open Nedaa screen"
    static let openAppWhenRun = true
    static let isDiscoverable = false

    @Parameter(title: "Screen")
    var route: String

    init() { route = NedaaScreen.prayerTimes.rawValue }

    init(_ screen: NedaaScreen) { route = screen.rawValue }

    @MainActor
    func perform() async throws -> some IntentResult {
        let screen = NedaaScreen(rawValue: route) ?? .prayerTimes
        NedaaRouteOpener.open(screen.url)
        return .result()
    }
}
