import AppIntents
import Foundation

/// The saved place the prayer widget's arrows turned to.
enum WidgetPlaceTurn {
    /// How long the widget stays there. It then shows the user's own place again,
    /// so another city's times are never taken for theirs.
    static let lasts: TimeInterval = 60 * 60
    private static let idKey = "prayerWidgetPlace"
    private static let untilKey = "prayerWidgetPlaceUntil"

    private static var defaults: UserDefaults? { UserDefaults(suiteName: AppGroup.id) }

    /// The place on show at `now` and when its turn ends; nil for the user's own.
    static func current(in places: [SavedPlace], at now: Date) -> (place: SavedPlace, until: Date)? {
        place(defaults?.string(forKey: idKey), until: defaults?.object(forKey: untilKey) as? Date, in: places, at: now)
    }

    static func place(
        _ id: String?, until: Date?, in places: [SavedPlace], at now: Date
    ) -> (place: SavedPlace, until: Date)? {
        guard let until, until > now, let place = places.first(where: { $0.id == id }) else { return nil }
        return (place, until)
    }

    /// Turns `step` places on.
    static func turn(by step: Int, now: Date = Date()) {
        let places = DatabaseService().getSavedPlaces()
        let shown = current(in: places, at: now).flatMap { shown in places.firstIndex { $0.id == shown.place.id } }
        let next = index(step: step, from: shown.map { $0 + 1 } ?? 0, of: places.count)
        defaults?.set(next == 0 ? nil : places[next - 1].id, forKey: idKey)
        defaults?.set(now.addingTimeInterval(lasts), forKey: untilKey)
    }

    /// The user's own place is 0, before the `saved` ones; past either end it goes round.
    static func index(step: Int, from shown: Int, of saved: Int) -> Int {
        let count = saved + 1
        return ((shown + step) % count + count) % count
    }
}

/// An arrow of the prayer widget; WidgetKit reloads the widget after it.
@available(iOS 17.0, *)
struct TurnPlaceIntent: AppIntent {
    static let title: LocalizedStringResource = "a11y_place_next"
    static let isDiscoverable = false

    /// 1 for the next place, -1 for the one before.
    @Parameter(title: "a11y_place_next")
    var step: Int

    init() {}

    init(step: Int) {
        self.step = step
    }

    func perform() async throws -> some IntentResult {
        WidgetPlaceTurn.turn(by: step)
        return .result()
    }
}
