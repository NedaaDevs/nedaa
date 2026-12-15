import AppIntents
import SwiftUI
import WidgetKit

/// A Control Center, Lock Screen and Action button control that opens one screen.
@available(iOS 18.0, *)
private struct ScreenControl {
    let kind: String
    let screen: NedaaScreen
    let name: LocalizedStringResource
    let symbol: String

    var configuration: some ControlWidgetConfiguration {
        StaticControlConfiguration(kind: kind) {
            ControlWidgetButton(action: OpenNedaaScreenIntent(screen)) {
                Label {
                    Text(name)
                } icon: {
                    Image(symbol)
                }
            }
        }
        .displayName(name)
    }
}

/// Opens Qibla.
@available(iOS 18.0, *)
struct QiblaControl: ControlWidget {
    var body: some ControlWidgetConfiguration {
        ScreenControl(kind: "dev.nedaa.app.control.qibla", screen: .qibla,
                      name: "control_qibla", symbol: "control.qibla").configuration
    }
}

/// Opens Athkar at the session due now.
@available(iOS 18.0, *)
struct AthkarControl: ControlWidget {
    var body: some ControlWidgetConfiguration {
        ScreenControl(kind: "dev.nedaa.app.control.athkar", screen: .athkar,
                      name: "control_athkar", symbol: "control.athkar").configuration
    }
}

/// Opens Today, where the prayer times are.
@available(iOS 18.0, *)
struct PrayerTimesControl: ControlWidget {
    var body: some ControlWidgetConfiguration {
        ScreenControl(kind: "dev.nedaa.app.control.prayer-times", screen: .prayerTimes,
                      name: "control_prayer_times", symbol: "control.prayer-times").configuration
    }
}
