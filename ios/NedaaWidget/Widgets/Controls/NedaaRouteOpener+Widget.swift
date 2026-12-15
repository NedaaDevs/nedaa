/// The intent runs in the app, so the extension never opens a screen.
enum NedaaRouteOpener {
    @MainActor
    static func open(_ screen: NedaaScreen) {}
}
