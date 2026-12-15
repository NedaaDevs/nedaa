import UIKit

/// Opens the app's own deep link, so the route goes through the app's URL handling.
enum NedaaRouteOpener {
    @MainActor
    static func open(_ url: URL) {
        UIApplication.shared.open(url)
    }
}
