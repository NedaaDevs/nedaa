import SwiftUI
import WidgetKit
import AppIntents

// MARK: - Widget Configuration Intent

@available(iOS 17.0, *)
struct PrayerTimesConfigurationIntent: WidgetConfigurationIntent {
    static var title: LocalizedStringResource = "widget_prayer_times_settings"
    static var description = IntentDescription("widget_prayer_times_settings_desc")
    
    @Parameter(title: "widget_show_timer", default: true)
    var showTimer: Bool
    
    @Parameter(title: "widget_show_sunrise", default: true)
    var showSunrise: Bool

    @Parameter(title: "widget_show_ramadan_labels", default: true)
    var showRamadanLabels: Bool
}

// MARK: - Localization Extension
@available(iOS 17.0, *)
extension LocalizedStringResource {
    // Widget Configuration
    static let widgetPrayerTimesSettings = LocalizedStringResource(
        "widget_prayer_times_settings",
        defaultValue: "Prayer Times Settings",
        table: "Localizable",
        locale: .current,
        bundle: .main,
        comment: "Widget configuration title"
    )
    
    static let widgetPrayerTimesSettingsDesc = LocalizedStringResource(
        "widget_prayer_times_settings_desc",
        defaultValue: "Customize your prayer times widget display",
        table: "Localizable",
        locale: .current,
        bundle: .main,
        comment: "Widget configuration description"
    )
    
    static let widgetShowTimer = LocalizedStringResource(
        "widget_show_timer",
        defaultValue: "Show Timer",
        table: "Localizable",
        locale: .current,
        bundle: .main,
        comment: "Show timer option"
    )
    
    static let widgetShowSunrise = LocalizedStringResource(
        "widget_show_sunrise",
        defaultValue: "Show Sunrise",
        table: "Localizable",
        locale: .current,
        bundle: .main,
        comment: "Show sunrise option"
    )
}

// MARK: - Timeline Entry

@available(iOS 17.0, *)
struct PrayerHomeScreenEntry: TimelineEntry, RedactableEntry {
    let date: Date
    let previousPrayer: PrayerData?
    let nextPrayer: PrayerData?
    let allPrayers: [PrayerData]
    let showTimer: Bool
    let showSunrise: Bool
    let isRamadan: Bool
    let showRamadanLabels: Bool
    /// The coming Imsak on a fasting day; nil otherwise.
    let imsak: PrayerData?
    /// Tomorrow's times until midnight, for lists that run past Isha.
    var nextDay: [PrayerData]?
    var isUnavailable = false
    var city = ""
    var hijri = ""
    var occasions: [ImportantDayItem] = []
    var clock = WidgetClock(westernNumerals: true, timeZone: .current)

    /// The five prayers, without Sunrise.
    var prayers: [PrayerData] { allPrayers.filter { $0.name != "sunrise" } }

    /// The sky's phase now; nil outside the stored times.
    var phase: WidgetPhase? { WidgetPhase.at(date, times: allPrayers) }

    /// The name key, with Iftar for Maghrib in Ramadan when asked.
    func displayName(_ prayer: PrayerData) -> String {
        ramadanDisplayName(for: prayer.name, isRamadan: isRamadan, showLabels: showRamadanLabels)
    }

    var relevance: TimelineEntryRelevance? {
        guard !isUnavailable else { return nil }
        return prayerTimelineRelevance(
            nextPrayerDate: nextPrayer?.date,
            previousPrayerDate: previousPrayer?.date,
            currentDate: date,
            isRamadan: isRamadan,
            imsakDate: nil,
            maghribDate: isRamadan ? allPrayers.first(where: { $0.name == "maghrib" })?.date : nil
        )
    }

    static var preview: PrayerHomeScreenEntry {
        let now = Date()
        let calendar = Calendar.current

        let prayers = [
            PrayerData(name: "fajr", date: calendar.date(bySettingHour: 5, minute: 30, second: 0, of: now)!),
            PrayerData(name: "sunrise", date: calendar.date(bySettingHour: 6, minute: 45, second: 0, of: now)!),
            PrayerData(name: "dhuhr", date: calendar.date(bySettingHour: 12, minute: 15, second: 0, of: now)!),
            PrayerData(name: "asr", date: calendar.date(bySettingHour: 15, minute: 30, second: 0, of: now)!),
            PrayerData(name: "maghrib", date: calendar.date(bySettingHour: 18, minute: 0, second: 0, of: now)!),
            PrayerData(name: "isha", date: calendar.date(bySettingHour: 19, minute: 30, second: 0, of: now)!)
        ]

        return PrayerHomeScreenEntry(
            date: now,
            previousPrayer: prayers[2],
            nextPrayer: prayers[3],
            allPrayers: prayers,
            showTimer: true,
            showSunrise: true,
            isRamadan: false,
            showRamadanLabels: true,
            imsak: nil
        )
    }
}

// Extension to add convenience properties
extension PrayerData {
    /// Check if prayer is past relative to a reference date (for widget archived views)
    func isPast(at referenceDate: Date) -> Bool {
        date < referenceDate
    }

    /// Kept for non-widget code compatibility
    var isPast: Bool {
        date < Date()
    }

}

// MARK: - Timeline Provider

@available(iOS 17.0, *)
struct PrayerHomeScreenProvider: AppIntentTimelineProvider {
    typealias Entry = PrayerHomeScreenEntry
    typealias Intent = PrayerTimesConfigurationIntent
    
    private let prayerService = PrayerDataService()

    func placeholder(in context: Context) -> PrayerHomeScreenEntry {
        PrayerHomeScreenEntry.preview
    }

    func snapshot(for configuration: PrayerTimesConfigurationIntent, in context: Context) async -> PrayerHomeScreenEntry {
        let sample = WidgetContext.read().apply(to: PrayerHomeScreenEntry.preview)
        return createEntry(for: Date(), configuration: configuration)
            ?? (context.isPreview ? sample : sample.markedUnavailable)
    }

    func timeline(for configuration: PrayerTimesConfigurationIntent, in context: Context) async -> Timeline<PrayerHomeScreenEntry> {
        if !context.isPreview { WidgetHeartbeat.stamp(kind: "PrayerTimesHomeScreen") }
        return PrayerEntries.timeline(
            showSunrise: configuration.showSunrise,
            showTimer: configuration.showTimer,
            showRamadanLabels: configuration.showRamadanLabels
        )
    }

    private func createEntry(for date: Date, configuration: PrayerTimesConfigurationIntent) -> PrayerHomeScreenEntry? {
        let showSunrise = configuration.showSunrise
        let showTimer = configuration.showTimer
        
        guard let prayers = prayerService.getTodaysPrayerTimes(showSunrise: true) else {
            return nil
        }

        // Get previous and next prayers
        let previousPrayer = prayerService.getPreviousPrayer(showSunrise: showSunrise)
        let nextPrayer = prayerService.getNextPrayer(showSunrise: showSunrise)
        // The same moment the timeline would hold, so the snapshot names Imsak too.
        guard let moment = PrayerTimelineUtils.timerEntries(
            at: [date], from: date, imsakCandidates: prayerService.imsakCandidates(from: date),
            timerEnabled: showTimer, isRamadan: PrayerTimelineUtils.ramadanTest()
        ).first(where: { $0.date == date }) else { return nil }

        return WidgetContext.read().apply(to: PrayerHomeScreenEntry(
            moment: moment,
            previousPrayer: previousPrayer,
            nextPrayer: nextPrayer,
            allPrayers: prayers,
            showTimer: showTimer,
            showSunrise: showSunrise,
            showRamadanLabels: configuration.showRamadanLabels
        ))
    }
}

/// What every prayer entry shows beside the times: city, Hijri date, occasions.

@available(iOS 17.0, *)
extension PrayerHomeScreenEntry {
    /// A timeline entry: the moment brings its date, Ramadan and Imsak together.
    init(
        moment: PrayerTimelineUtils.TimerEntry, previousPrayer: PrayerData?, nextPrayer: PrayerData?,
        allPrayers: [PrayerData], showTimer: Bool, showSunrise: Bool, showRamadanLabels: Bool
    ) {
        self.init(
            date: moment.date, previousPrayer: previousPrayer, nextPrayer: nextPrayer,
            allPrayers: allPrayers, showTimer: showTimer, showSunrise: showSunrise,
            isRamadan: moment.isRamadan, showRamadanLabels: showRamadanLabels, imsak: moment.imsak
        )
    }
}

@available(iOS 16.0, *)
struct WidgetContext {
    let config: WidgetConfig
    let occasions: [ImportantDayItem]
    let timeZone: TimeZone

    static func read() -> WidgetContext {
        let db = DatabaseService()
        db.getTimezone()
        return WidgetContext(
            config: WidgetConfigService.read(),
            occasions: ImportantDaysDataService().getUpcomingImportantDays(),
            timeZone: TimeZone(identifier: db.timeZone) ?? .current
        )
    }

    @available(iOS 17.0, *)
    func apply(to entry: PrayerHomeScreenEntry) -> PrayerHomeScreenEntry {
        var entry = entry
        let clock = WidgetClock(westernNumerals: config.useWesternNumerals, timeZone: timeZone)
        entry.clock = clock
        entry.city = config.city
        entry.hijri = clock.hijri(entry.date, offsetDays: config.hijriDaysOffset)
        entry.occasions = occasions
            .filter { (ImportantDaysDataService.daysUntil($0.dateISO, from: entry.date) ?? -1) >= 0 }
            .prefix(2)
            .map { $0 }
        return entry
    }
}

/// The prayer entries every prayer widget draws, Home and Lock alike.
@available(iOS 17.0, *)
enum PrayerEntries {
    /// Entries from now to the last stored change; one unavailable entry if none.
    /// `tick` adds an entry every that many seconds, for drawings the clock moves.
    static func timeline(
        showSunrise: Bool,
        showTimer: Bool,
        showRamadanLabels: Bool,
        tick: TimeInterval? = nil,
        from currentDate: Date = Date()
    ) -> Timeline<PrayerHomeScreenEntry> {
        let context = WidgetContext.read()
        guard let entries = make(
            showSunrise: showSunrise, showTimer: showTimer,
            showRamadanLabels: showRamadanLabels, tick: tick,
            from: currentDate, context: context
        ) else {
            let fallback = context.apply(to: PrayerHomeScreenEntry.preview.markedUnavailable)
            return Timeline(entries: [fallback], policy: .after(currentDate.addingTimeInterval(3600)))
        }
        return Timeline(entries: entries, policy: .atEnd)
    }

    /// The first entry, for the gallery; the greyed sample without times.
    static func snapshot(
        showSunrise: Bool, showTimer: Bool, showRamadanLabels: Bool, isPreview: Bool
    ) -> PrayerHomeScreenEntry {
        let context = WidgetContext.read()
        let sample = context.apply(to: PrayerHomeScreenEntry.preview)
        let first = make(
            showSunrise: showSunrise, showTimer: showTimer,
            showRamadanLabels: showRamadanLabels, tick: nil,
            from: Date(), context: context
        )?.first
        return first ?? (isPreview ? sample : sample.markedUnavailable)
    }

    private static func make(
        showSunrise: Bool,
        showTimer: Bool,
        showRamadanLabels: Bool,
        tick: TimeInterval?,
        from currentDate: Date,
        context: WidgetContext
    ) -> [PrayerHomeScreenEntry]? {
        let prayerService = PrayerDataService()
        guard let todayAll = prayerService.getTodaysPrayerTimes(showSunrise: true) else {
            return nil
        }
        let tomorrowAll = prayerService.getTomorrowsPrayerTimes(showSunrise: true)
        // Sunrise always starts the day's sky; the setting only lets the hero count to it.
        let todayPrayers = showSunrise ? todayAll : todayAll.filter { $0.name != "sunrise" }
        let tomorrowPrayers = tomorrowAll.map { list in
            showSunrise ? list : list.filter { $0.name != "sunrise" }
        }
        let yesterdayPrayers = prayerService.getYesterdaysPrayerTimes()

        let ramadan = PrayerTimelineUtils.ramadanTest()
        let isRamadan = ramadan(currentDate)
        let imsakTime = isRamadan ? prayerService.getImsakTime()?.date : nil
        let maghribTime = isRamadan ? todayPrayers.first(where: { $0.name == "maghrib" })?.date : nil

        var entryDates = PrayerTimelineUtils.generateEntryDates(
            from: currentDate,
            todayPrayers: todayPrayers,
            tomorrowPrayers: tomorrowPrayers,
            isRamadan: isRamadan,
            imsakTime: imsakTime,
            maghribTime: maghribTime,
            showTimer: showTimer
        )
        // A new entry at each sky change, so the background turns with the day.
        let horizon = entryDates.max() ?? currentDate
        var cursor = currentDate
        while let next = WidgetPhase.nextStart(after: cursor, times: todayAll + (tomorrowAll ?? [])),
              next <= horizon {
            entryDates.append(next)
            cursor = next
        }
        if let tick {
            entryDates += PrayerTimelineUtils.tickDates(from: currentDate, every: tick, until: horizon)
        }
        let moments = PrayerTimelineUtils.timerEntries(
            at: entryDates, from: currentDate,
            imsakCandidates: prayerService.imsakCandidates(from: currentDate),
            timerEnabled: showTimer, isRamadan: ramadan
        )

        let tomorrowStart = Calendar.current.startOfDay(
            for: Calendar.current.date(byAdding: .day, value: 1, to: currentDate) ?? currentDate
        )
        return moments.map { moment in
            let entryDate = moment.date
            let isAfterMidnight = entryDate >= tomorrowStart
            let days = PrayerTimelineUtils.entryDays(
                at: entryDate, tomorrowStart: tomorrowStart,
                yesterday: yesterdayPrayers, today: todayPrayers, tomorrow: tomorrowPrayers
            )
            let dayAll = isAfterMidnight ? (tomorrowAll ?? todayAll) : todayAll

            var entry = PrayerHomeScreenEntry(
                moment: moment,
                previousPrayer: PrayerTimelineUtils.previousPrayer(
                    at: entryDate, todayPrayers: days.today, yesterdayPrayers: days.yesterday
                ),
                nextPrayer: PrayerTimelineUtils.nextPrayer(
                    at: entryDate, todayPrayers: days.today, tomorrowPrayers: days.tomorrow
                ),
                allPrayers: dayAll,
                showTimer: showTimer,
                showSunrise: showSunrise,
                showRamadanLabels: showRamadanLabels
            )
            entry.nextDay = isAfterMidnight ? nil : tomorrowAll
            return context.apply(to: entry)
        }
    }
}
