import ExpoModulesCore
import WidgetKit

// The widget extension's AppGroup.id, QadaRecordService's day key and
// WidgetHeartbeat's file; this target can't share their file, and a test pins them.
private let appGroupId = "group.dev.nedaa.app"
private let qadaRecordedDayKey = "qadaWidgetRecordedDay"
private let heartbeatFileName = "widget-heartbeat"

/// Kinds whose content or sky derives from prayer times. Must stay in step
/// with the widgets registered in NedaaWidgetBundle.swift.
private let prayerWidgetKinds = [
    "PrayerTimesHomeScreen",
    "PrayerCountdownLockScreenWidget",
    "InlinePrayerWidget",
    "MorningPrayerWidget",
    "EveningPrayerWidget",
    "AllPrayersCombinedWidget",
    "TodayPrayersLockWidget",
    "PrayerAthkarWidget",
    "SuhoorIftarWidget",
    "RamadanProgressWidget",
    "ImportantDaysWidget",
    "AthkarProgressWidget",
    "QadaHomeScreen",
]

/// Kinds that show athkar progress or streaks. These lists and the widgets' `kind`
/// live in separate targets; src/__tests__/ios-widget-reload-kinds.test.ts keeps them in step.
private let athkarWidgetKinds = [
    "AthkarProgressWidget",
    "PrayerAthkarWidget",
]

/// Kinds that show the Qada count.
private let qadaWidgetKinds = [
    "QadaHomeScreen",
]

/// The screen a Control asked for, held until JS takes it, cold start or warm.
public enum PendingScreen {
    private static let lock = NSLock()
    // The lock guards both, in any Swift language mode.
    nonisolated(unsafe) private static var route: String?
    nonisolated(unsafe) private static var listener: (token: UUID, notify: () -> Void)?

    /// Holds the route, replacing an untaken one, and tells a running module.
    public static func hold(_ route: String) {
        lock.lock()
        self.route = route
        let notify = listener?.notify
        lock.unlock()
        notify?()
    }

    /// The held route, once; nil after it is taken.
    static func take() -> String? {
        lock.lock()
        defer { lock.unlock() }
        let held = route
        route = nil
        return held
    }

    /// Makes `notify` the one told of a hold; the token ends it.
    static func listen(_ notify: @escaping () -> Void) -> UUID {
        let token = UUID()
        lock.lock()
        listener = (token, notify)
        lock.unlock()
        return token
    }

    /// Ends a listener, unless a newer module's has replaced it.
    static func stopListening(_ token: UUID) {
        lock.lock()
        if listener?.token == token { listener = nil }
        lock.unlock()
    }
}

public class ExpoWidgetModule: Module {
    private var pendingScreenToken: UUID?

    public func definition() -> ModuleDefinition {
        Name("ExpoWidget")

        Events("onPendingScreen")

        OnCreate { [weak self] in
            self?.pendingScreenToken = PendingScreen.listen { [weak self] in
                self?.sendEvent("onPendingScreen", [:])
            }
        }

        // A reload may create the next module before this one is torn down.
        OnDestroy { [weak self] in
            if let token = self?.pendingScreenToken { PendingScreen.stopListening(token) }
        }

        // JS asks at mount and on each onPendingScreen; one caller gets the route.
        Function("takePendingScreen") { () -> String? in
            PendingScreen.take()
        }

        Function("reloadPrayerWidgets") {
            if #available(iOS 14.0, *) {
                prayerWidgetKinds.forEach { WidgetCenter.shared.reloadTimelines(ofKind: $0) }
            }
        }

        // A reload asked for while the app is in the foreground does not count
        // against the widget's daily budget, so each data write may ask for one.
        Function("reloadAthkarWidgets") {
            if #available(iOS 14.0, *) {
                athkarWidgetKinds.forEach { WidgetCenter.shared.reloadTimelines(ofKind: $0) }
            }
        }

        // The app calls this after each Qada write of its own, which ends the
        // widget's Undo offer for the day the widget recorded.
        Function("reloadQadaWidgets") {
            UserDefaults(suiteName: appGroupId)?.removeObject(forKey: qadaRecordedDayKey)
            if #available(iOS 14.0, *) {
                qadaWidgetKinds.forEach { WidgetCenter.shared.reloadTimelines(ofKind: $0) }
            }
        }

        Function("reloadAllWidgets") {
            if #available(iOS 14.0, *) {
                WidgetCenter.shared.reloadAllTimelines()
            }
        }

        // The extension writes this file.
        Function("getWidgetLastRenderedAt") { () -> Double in
            guard let url = FileManager.default
                    .containerURL(forSecurityApplicationGroupIdentifier: appGroupId)?
                    .appendingPathComponent(heartbeatFileName),
                  let text = try? String(contentsOf: url, encoding: .utf8),
                  let millis = Double(text.trimmingCharacters(in: .whitespacesAndNewlines))
            else { return 0 }
            return millis
        }

        AsyncFunction("getPlacedWidgetCount") { (promise: Promise) in
            guard #available(iOS 14.0, *) else { return promise.resolve(0) }
            WidgetCenter.shared.getCurrentConfigurations { result in
                switch result {
                case .success(let widgets):
                    promise.resolve(widgets.count)
                case .failure(let error):
                    // Rejecting keeps "unknown" distinct from "none placed".
                    promise.reject("ERR_WIDGET_CONFIGURATIONS", error.localizedDescription)
                }
            }
        }
    }
}
