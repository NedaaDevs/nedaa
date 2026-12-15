internal import ExpoWidget

/// Hands a Control's screen to JS, which takes it once, cold start or warm.
enum NedaaRouteOpener {
    @MainActor
    static func open(_ screen: NedaaScreen) {
        PendingScreen.hold(screen.rawValue)
    }
}
