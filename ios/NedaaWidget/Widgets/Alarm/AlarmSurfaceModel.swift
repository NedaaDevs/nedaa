import Foundation

// What the alarm surfaces show. No SwiftUI, so plain `swiftc` can check it.

/// The `ContentState.state` values the app sends.
enum AlarmActivityStateName {
    static let countdown = "countdown"
    static let firing = "firing"
    static let snoozed = "snoozed"
}

/// The alarm type ids that pick a glyph.
enum AlarmTypeName {
    static let fajr = "fajr"
    static let jummah = "jummah"
}

/// The button an alarm Live Activity offers. Both open the alarm in the app.
enum AlarmActivityAction: Equatable {
    case openAlarm
    case wakeNow

    var labelKey: String {
        switch self {
        case .openAlarm: return "alarm.activity.openAlarm"
        case .wakeNow: return "Wake Now"
        }
    }
}

/// What the Live Activity is showing.
/// `upcoming` is a preview or an emergency quiet: both wait, with no button.
enum AlarmActivityPhase: Equatable {
    case upcoming
    case snoozed
    case ringing

    /// A stale activity outlived its trigger time, so the alarm is ringing.
    static func from(state: String, isStale: Bool) -> AlarmActivityPhase {
        if isStale || state == AlarmActivityStateName.firing { return .ringing }
        if state == AlarmActivityStateName.snoozed { return .snoozed }
        return .upcoming
    }

    func glyph(alarmType: String) -> String {
        switch self {
        case .ringing: return "bell.and.waves.left.and.right.fill"
        case .snoozed: return "zzz"
        case .upcoming:
            switch alarmType {
            case AlarmTypeName.fajr: return "sun.horizon.fill"
            case AlarmTypeName.jummah: return "building.columns.fill"
            default: return "bell.fill"
            }
        }
    }

    var showsCountdown: Bool { self != .ringing }

    var action: AlarmActivityAction? {
        switch self {
        case .upcoming: return nil
        case .snoozed: return .wakeNow
        case .ringing: return .openAlarm
        }
    }

    /// The status line's key; the countdown phases take the ring time as `%@`.
    var statusKey: String {
        switch self {
        case .upcoming: return "alarm.activity.ringsAt %@"
        case .snoozed: return "alarm.activity.ringsAgainAt %@"
        case .ringing: return "alarm.activity.ringing"
        }
    }
}

/// The status key for an AlarmKit countdown the user paused.
enum AlarmKitStatusKey {
    static let paused = "alarm.activity.paused"
}

/// V3 palette tokens as 0xRRGGBB, from src/constants/Palette.ts.
struct AlarmSurfacePalette: Equatable {
    let surface: UInt32
    let fg: UInt32
    let muted: UInt32
    let accent: UInt32
    let onAccent: UInt32
    let tile: UInt32

    static let light = AlarmSurfacePalette(
        surface: 0xE7F9FF, fg: 0x081D36, muted: 0x3B596E,
        accent: 0x005372, onAccent: 0xFCFCFC, tile: 0xC4E8F6)

    static let dark = AlarmSurfacePalette(
        surface: 0x071C3B, fg: 0xDCEAF2, muted: 0x93A7BA,
        accent: WidgetDesignTokens.darkInk.accent >> 8, onAccent: 0x000103, tile: 0x223653)

    /// The Dynamic Island is always black, so it takes the night palette.
    static let island = dark

    static func forScheme(isDark: Bool) -> AlarmSurfacePalette { isDark ? dark : light }

    static func components(_ hex: UInt32) -> (red: Double, green: Double, blue: Double) {
        (
            Double((hex >> 16) & 0xFF) / 255,
            Double((hex >> 8) & 0xFF) / 255,
            Double(hex & 0xFF) / 255
        )
    }
}

/// The Plex family for a run of text; Arabic and Urdu take Plex Sans Arabic.
enum AlarmTypeface: Equatable {
    case latin
    case arabic

    enum Weight: String {
        case regular = "Regular"
        case medium = "Medium"
        case semibold = "SemiBold"
        case bold = "Bold"
    }

    /// The PostScript name of a face the extension registers in its Info.plist.
    func face(_ weight: Weight) -> String {
        switch self {
        case .latin: return "IBMPlexSans-\(weight.rawValue)"
        case .arabic: return "IBMPlexSansArabic-\(weight.rawValue)"
        }
    }

    private static let arabicScriptLanguages: Set<String> = ["ar", "ur"]

    /// Text the extension localizes follows the language its strings resolve in.
    static func forLanguage(_ code: String?) -> AlarmTypeface {
        guard let code else { return .latin }
        let base = code.split(whereSeparator: { $0 == "-" || $0 == "_" }).first.map(String.init) ?? code
        return arabicScriptLanguages.contains(base.lowercased()) ? .arabic : .latin
    }

    /// Text the app sends, such as the alarm's name, is in the app's language.
    static func forText(_ text: String, otherwise fallback: AlarmTypeface) -> AlarmTypeface {
        let hasArabicScript = text.unicodeScalars.contains { scalar in
            switch scalar.value {
            case 0x0600...0x06FF, 0x0750...0x077F, 0x08A0...0x08FF,
                 0xFB50...0xFDFF, 0xFE70...0xFEFF:
                return true
            default:
                return false
            }
        }
        if hasArabicScript { return .arabic }
        return text.unicodeScalars.contains { $0.properties.isAlphabetic } ? .latin : fallback
    }
}
