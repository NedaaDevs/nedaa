import Foundation

/// The screen intent opens the app before it runs, so the extension never opens a route.
enum NedaaRouteOpener {
    @MainActor
    static func open(_ url: URL) {}
}
