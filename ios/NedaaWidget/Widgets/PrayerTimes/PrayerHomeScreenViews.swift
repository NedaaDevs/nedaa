import SwiftUI
import WidgetKit

// MARK: - Date Extensions

extension Date {
    /// Automatic locale-aware Hijri date with weekday (uses device language)
    func hijriDateString(timezone: TimeZone = .current) -> String {
        var calendar = Calendar(identifier: .islamicUmmAlQura)
        calendar.timeZone = timezone
        calendar.locale = Locale.current

        let formatter = DateFormatter()
        formatter.calendar = calendar
        formatter.locale = Locale.current
        formatter.timeZone = timezone
        formatter.dateFormat = "EEEE، d MMMM yyyy"

        return formatter.string(from: self)
    }

    /// Compact Hijri date without weekday (for small widgets)
    func hijriDateStringCompact(timezone: TimeZone = .current) -> String {
        var calendar = Calendar(identifier: .islamicUmmAlQura)
        calendar.timeZone = timezone
        calendar.locale = Locale.current

        let formatter = DateFormatter()
        formatter.calendar = calendar
        formatter.locale = Locale.current
        formatter.timeZone = timezone
        formatter.dateFormat = "d MMMM yyyy"

        return formatter.string(from: self)
    }

    /// Always returns Arabic Hijri date with weekday
    func hijriDateStringArabic(timezone: TimeZone = .current) -> String {
        var calendar = Calendar(identifier: .islamicUmmAlQura)
        calendar.timeZone = timezone
        calendar.locale = Locale(identifier: "ar")

        let formatter = DateFormatter()
        formatter.calendar = calendar
        formatter.locale = Locale(identifier: "ar")
        formatter.timeZone = timezone
        formatter.dateFormat = "EEEE، d MMMM yyyy"

        return formatter.string(from: self)
    }

    /// Always returns English Hijri date with weekday
    func hijriDateStringEnglish(timezone: TimeZone = .current) -> String {
        var calendar = Calendar(identifier: .islamicUmmAlQura)
        calendar.timeZone = timezone
        calendar.locale = Locale(identifier: "en")

        let formatter = DateFormatter()
        formatter.calendar = calendar
        formatter.locale = Locale(identifier: "en")
        formatter.timeZone = timezone
        formatter.dateFormat = "EEEE, d MMMM yyyy"

        return formatter.string(from: self)
    }
    
    /// Compact time format without AM/PM to avoid ellipsis in Arabic
    func compactTimeString(timezone: TimeZone = .current) -> String {
        let formatter = DateFormatter()
        formatter.timeZone = timezone
        formatter.locale = Locale.current
        // Use 24-hour format or very short time format
        formatter.dateStyle = .none
        formatter.timeStyle = .short
        
        return formatter.string(from: self)
    }
}

// MARK: - Background View

struct WidgetBackgroundView: View {
    @Environment(\.colorScheme) var colorScheme

    var body: some View {
        LinearGradient(
            gradient: Gradient(colors: [
                NedaaColors.primary(for: colorScheme).opacity(0.15),
                NedaaColors.primary(for: colorScheme).opacity(0.05),
            ]),
            startPoint: .topLeading,
            endPoint: .bottomTrailing
        )
    }
}

// MARK: - Prayer Time Text Helper
/// Helper view to display prayer time without ellipsis in Arabic
struct PrayerTimeText: View {
    let date: Date
    let font: Font
    let color: Color
    
    var body: some View {
        Text(date, style: .time)
            .font(font)
            .foregroundStyle(color)
            .fixedSize(horizontal: true, vertical: false)
            .minimumScaleFactor(0.7)
    }
}

// MARK: - Ramadan Display Name Helper

/// Returns Ramadan-specific display name when applicable
func ramadanDisplayName(for prayerName: String, isRamadan: Bool, showLabels: Bool) -> String {
    guard isRamadan, showLabels else { return prayerName }
    switch prayerName.lowercased() {
    case "maghrib": return "iftar"
    default: return prayerName
    }
}
