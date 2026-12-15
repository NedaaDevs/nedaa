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

public class ExpoWidgetModule: Module {
    public func definition() -> ModuleDefinition {
        Name("ExpoWidget")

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
