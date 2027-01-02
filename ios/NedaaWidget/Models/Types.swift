import Foundation
import SwiftUI
import WidgetKit

#if canImport(AppIntents)
import AppIntents
#endif

// MARK: - Data Structures

/// A place saved beside the user's own, as the app wrote it for the widgets.
struct SavedPlace: Equatable {
    let id: String
    /// The place's name in the app's language.
    let name: String
    let timeZone: TimeZone
}

/// Single prayer data point with name and date
struct PrayerData: Decodable, Hashable, Identifiable {
    var id: String { "\(name)-\(date.timeIntervalSince1970)" }
    var name: String
    let date: Date

    /// The name Imsak's entries carry; it has no row of its own.
    static let imsakName = "imsak"

    func isSame(as other: PrayerData?) -> Bool {
        guard let other = other else { return false }
        return self.name == other.name && self.date == other.date
    }

    /// The first prayer after `date`, today's before tomorrow's.
    static func next(at date: Date, today: [PrayerData], tomorrow: [PrayerData]?) -> PrayerData? {
        today.first { $0.date > date } ?? tomorrow?.first { $0.date > date }
    }
}

/// Prayer timings structure for database storage
struct PrayerTimings: Decodable {
    let fajr: String
    let dhuhr: String
    let asr: String
    let maghrib: String
    let isha: String
}

/// Other prayer-related timings stored in the database
struct OtherTimings: Decodable {
    let sunrise: String
    let sunset: String
    let imsak: String
    let midnight: String
    let firstthird: String
    let lastthird: String
}

// Widget Entry Types

/// Entry type for Athkar widgets
struct AthkarEntry: TimelineEntry {
    let date: Date
    let progress: AthkarSummary?
}

// Error Types

enum DatabaseError: Error {
    case openError(message: String)
    case queryError(message: String)
    case dataError(message: String)
    case migrationError(message: String)
    case schemaError(message: String)

    var localizedDescription: String {
        switch self {
        case .openError(let message):
            return "Database open error: \(message)"
        case .queryError(let message):
            return "Database query error: \(message)"
        case .dataError(let message):
            return "Database data error: \(message)"
        case .migrationError(let message):
            return "Database migration error: \(message)"
        case .schemaError(let message):
            return "Database schema error: \(message)"
        }
    }
}

/// Error type for prayer data operations
enum PrayerDataError: Error {
    case timezoneError(message: String)
    case dateError(message: String)
    case dataError(message: String)

    var localizedDescription: String {
        switch self {
        case .timezoneError(let message):
            return "Timezone error: \(message)"
        case .dateError(let message):
            return "Date error: \(message)"
        case .dataError(let message):
            return "Data error: \(message)"
        }
    }
}

// Helper Constants

/// Default prayer times for fallback
struct DefaultPrayerTimes {
    static func getTimes(for baseDate: Date = Date()) -> [PrayerData] {
        return [
            PrayerData(
                name: "fajr",
                date: Calendar.current.date(bySettingHour: 5, minute: 0, second: 0, of: baseDate)!),
            PrayerData(
                name: "sunrise",
                date: Calendar.current.date(bySettingHour: 6, minute: 30, second: 0, of: baseDate)!),
            PrayerData(
                name: "dhuhr",
                date: Calendar.current.date(bySettingHour: 12, minute: 0, second: 0, of: baseDate)!),
            PrayerData(
                name: "asr",
                date: Calendar.current.date(bySettingHour: 15, minute: 0, second: 0, of: baseDate)!),
            PrayerData(
                name: "maghrib",
                date: Calendar.current.date(bySettingHour: 18, minute: 0, second: 0, of: baseDate)!),
            PrayerData(
                name: "isha",
                date: Calendar.current.date(bySettingHour: 19, minute: 30, second: 0, of: baseDate)!
            ),
        ]
    }
}

//  Helper Extensions

/// Extension to handle timezone conversions
extension Date {
    @available(*, deprecated, message: "Use Date() directly with timezone-aware Calendar instead. This causes double-timezone conversion when used with Calendar.dateComponents.")
    func toLocalTime(timezone: TimeZone) -> Date {
        let timezoneOffset = TimeInterval(timezone.secondsFromGMT(for: self))
        return self.addingTimeInterval(timezoneOffset)
    }

    /// Returns a formatted string representation of the date
    func formattedTime(format: String = "h:mm a") -> String {
        let formatter = DateFormatter()
        formatter.dateFormat = format
        return formatter.string(from: self)
    }

    var isRamadan: Bool {
        Calendar(identifier: .islamicUmmAlQura).component(.month, from: self) == 9
    }

    var ramadanDay: Int {
        Calendar(identifier: .islamicUmmAlQura).component(.day, from: self)
    }
}

/// Compute Smart Stack relevance based on proximity to prayer times.
/// Higher scores make the widget surface to the top of the Smart Stack.
func prayerTimelineRelevance(
    nextPrayerDate: Date?,
    previousPrayerDate: Date?,
    currentDate: Date,
    isRamadan: Bool = false,
    imsakDate: Date? = nil,
    maghribDate: Date? = nil
) -> TimelineEntryRelevance? {
    // Ramadan high-priority windows
    if isRamadan {
        // 45min before imsak (suhoor urgency)
        if let imsak = imsakDate {
            let toImsak = imsak.timeIntervalSince(currentDate)
            if toImsak > 0 && toImsak <= 2700 {
                return TimelineEntryRelevance(score: 1.0, duration: toImsak)
            }
        }

        // 60min before maghrib (iftar anticipation)
        if let maghrib = maghribDate {
            let toMaghrib = maghrib.timeIntervalSince(currentDate)
            if toMaghrib > 0 && toMaghrib <= 3600 {
                return TimelineEntryRelevance(score: 1.0, duration: toMaghrib)
            }
        }
    }

    // Count-up: 0-30min after previous prayer
    if let prevDate = previousPrayerDate {
        let sincePrev = currentDate.timeIntervalSince(prevDate)
        if sincePrev >= 0 && sincePrev < 1800 {
            return TimelineEntryRelevance(score: 0.75, duration: 1800 - sincePrev)
        }
    }

    // Countdown tiers before next prayer
    if let nextDate = nextPrayerDate {
        let toNext = nextDate.timeIntervalSince(currentDate)
        if toNext >= 0 && toNext <= 900 {
            // 0-15min: highest priority
            return TimelineEntryRelevance(score: 1.0, duration: toNext + 1800)
        } else if toNext > 900 && toNext <= 1800 {
            // 15-30min: high
            return TimelineEntryRelevance(score: 0.75, duration: toNext)
        } else if toNext > 1800 && toNext <= 3600 {
            // 30-60min: medium
            return TimelineEntryRelevance(score: 0.5, duration: toNext)
        }
    }

    // Ramadan baseline boost (widget is more useful during Ramadan)
    if isRamadan {
        return TimelineEntryRelevance(score: 0.25, duration: 3600)
    }

    return nil
}

/// Utility class for date operations
class DateUtils {
    /// The city's day as yyyyMMdd, as the app keys Athkar days; the phone's
    /// zone only when no city zone is stored.
    static func cityDayInt(_ date: Date, zoneID: String) -> Int {
        dateToInt(date, in: TimeZone(identifier: zoneID) ?? .current)
    }

    /// Gregorian in `timeZone`: every prayer day is counted in it.
    static func calendar(in timeZone: TimeZone) -> Calendar {
        var calendar = Calendar(identifier: .gregorian)
        calendar.timeZone = timeZone
        return calendar
    }

    /// Converts a date to YYYYMMDD integer format, Gregorian always:
    /// the app writes Gregorian keys whatever the phone's calendar.
    static func dateToInt(_ date: Date, in timeZone: TimeZone) -> Int {
        let components = calendar(in: timeZone).dateComponents([.year, .month, .day], from: date)
        return (components.year ?? 0) * 10000 + (components.month ?? 0) * 100
            + (components.day ?? 0)
    }

    /// Returns true if the date is Friday
    static func isFriday(_ date: Date) -> Bool {
        return Calendar.current.component(.weekday, from: date) == 6
    }
}



// MARK: - Qada Data Models

/// Represents Qada fasts data
struct QadaFastData {
    let totalMissed: Int
    let totalCompleted: Int

    var totalOriginal: Int {
        totalMissed + totalCompleted
    }

    var completionPercentage: Int {
        guard totalOriginal > 0 else { return 0 }
        return Int((Double(totalCompleted) / Double(totalOriginal)) * 100)
    }

    var remaining: Int {
        totalMissed
    }
}

/// Qada fasts missed and made up.
struct QadaSummary {
    let totalMissed: Int
    let totalCompleted: Int

    var totalFasts: Int {
        totalMissed + totalCompleted
    }

    var overallProgress: Double {
        guard totalFasts > 0 else { return 0 }
        return Double(totalCompleted) / Double(totalFasts)
    }
}

// MARK: - Athkar Types

/// Athkar progress data for widgets
struct AthkarProgressData {
    let totalItems: Int
    let completedItems: Int
    
    var progressPercentage: Int {
        guard totalItems > 0 else { return 0 }
        return Int((Double(completedItems) / Double(totalItems)) * 100)
    }
    
    var progress: Double {
        guard totalItems > 0 else { return 0 }
        return Double(completedItems) / Double(totalItems)
    }
    
    var isComplete: Bool {
        totalItems > 0 && completedItems == totalItems
    }
}

/// What the Qada widget shows. The app cannot know what someone owes, so
/// nothing recorded asks for the days rather than saying none are owed.
enum QadaWidgetState: Equatable {
    case counting, done, empty

    static func of(remaining: Int, completed: Int) -> QadaWidgetState {
        if remaining > 0 { return .counting }
        return completed > 0 ? .done : .empty
    }
}

/// One session's items today: how many are done of how many.
struct AthkarSessionCount {
    var done = 0
    var total = 0

    var progress: Double { total > 0 ? Double(done) / Double(total) : 0 }
}

/// Complete summary of athkar data for widgets
struct AthkarSummary {
    let morningCompleted: Bool
    let eveningCompleted: Bool
    let currentStreak: Int
    let longestStreak: Int
    let totalItems: Int
    let completedItems: Int
    /// Today's items per session: done of total.
    var morning = AthkarSessionCount()
    var evening = AthkarSessionCount()

    var bothCompleted: Bool {
        morningCompleted && eveningCompleted
    }

    var completionCount: Int {
        (morningCompleted ? 1 : 0) + (eveningCompleted ? 1 : 0)
    }

    var itemProgress: Double {
        guard totalItems > 0 else { return 0 }
        return Double(completedItems) / Double(totalItems)
    }

    var progressPercentage: Int {
        Int(itemProgress * 100)
    }

    var isComplete: Bool {
        totalItems > 0 && completedItems == totalItems
    }
}

// MARK: - App Intents Types

#if canImport(AppIntents)
@available(iOS 16.0, *)
// MARK: - Prayer Name Entity

/// Enum representing prayer names for Siri interaction
public enum PrayerNameEntity: String, AppEnum {
    case fajr
    case sunrise
    case dhuhr
    case asr
    case maghrib
    case isha
    case jumuah
    
    public static var typeDisplayRepresentation: TypeDisplayRepresentation {
        TypeDisplayRepresentation(name: "Prayer")
    }
    
    public static var caseDisplayRepresentations: [PrayerNameEntity: DisplayRepresentation] {
        [
            .fajr: DisplayRepresentation(
                title: LocalizedStringResource("fajr"),
                subtitle: LocalizedStringResource("dawn_prayer")
            ),
            .sunrise: DisplayRepresentation(
                title: LocalizedStringResource("sunrise"),
                subtitle: LocalizedStringResource("sunrise_time")
            ),
            .dhuhr: DisplayRepresentation(
                title: LocalizedStringResource("dhuhr"),
                subtitle: LocalizedStringResource("noon_prayer")
            ),
            .asr: DisplayRepresentation(
                title: LocalizedStringResource("asr"),
                subtitle: LocalizedStringResource("afternoon_prayer")
            ),
            .maghrib: DisplayRepresentation(
                title: LocalizedStringResource("maghrib"),
                subtitle: LocalizedStringResource("sunset_prayer")
            ),
            .isha: DisplayRepresentation(
                title: LocalizedStringResource("isha"),
                subtitle: LocalizedStringResource("night_prayer")
            ),
            .jumuah: DisplayRepresentation(
                title: LocalizedStringResource("jumuah"),
                subtitle: LocalizedStringResource("friday_prayer")
            )
        ]
    }
}
#endif
