import SwiftUI
import WidgetKit

// MARK: - Timeline Entry

/// One moment of a Ramadan day, shared by Suhoor & Iftar and Ramadan Progress.
@available(iOS 16.0, *)
struct RamadanEntry: TimelineEntry {
    let date: Date
    let phase: WidgetPhase?
    let clock: WidgetClock
    /// Day of Ramadan from 1; nil outside Ramadan.
    let day: Int?
    let length: Int
    let times: RamadanTimes
    /// "Ramadan in 60 days" outside Ramadan; "Eid al-Fitr tomorrow" once it ends.
    let occasionLine: String?
    /// Days until 1 Ramadan, while it is ahead and the app wrote its date.
    var daysToRamadan: Int? = nil

    var imsak: Date? { times.imsak }
    var iftar: Date? { times.iftar }
    var fasting: Bool { times.fasting(at: date) }
    var target: Date? { times.target(at: date) }

    var dayOf: String? {
        day.map { clock.count("widget_ramadan_day_of", $0, length) }
    }

    var relevance: TimelineEntryRelevance? {
        guard day != nil else { return nil }
        return prayerTimelineRelevance(
            nextPrayerDate: nil, previousPrayerDate: nil, currentDate: date,
            isRamadan: true, imsakDate: fasting ? nil : target, maghribDate: fasting ? iftar : nil
        )
    }
}

// MARK: - Timeline

@available(iOS 16.0, *)
enum RamadanTimeline {
    /// The stored Imsaks the timeline can reach, read once.
    static func imsaks(from date: Date) -> [Date] {
        let service = PrayerDataService()
        return RamadanCalendar.imsaks(from: date, calendar: PrayerTimelineUtils.cityCalendar()) {
            service.getImsakTime(for: $0)?.date
        }
    }

    // Redrawn at each sky change, Imsak, Maghrib and city midnight; the
    // figure ticks on its own between them.
    static func entries(kind: String, isPreview: Bool) -> Timeline<RamadanEntry> {
        if !isPreview { WidgetHeartbeat.stamp(kind: kind) }
        let now = Date()
        let day = WidgetDay.read()
        let imsaks = imsaks(from: now)
        let window = RamadanDataService.current()
        let dates = RamadanCalendar.timeline(
            from: now, times: day.times, imsaks: imsaks, window: window, calendar: day.calendar
        )
        return Timeline(
            entries: dates.map { entry(at: $0, day: day, imsaks: imsaks, window: window) },
            policy: .atEnd
        )
    }

    /// Sample data for the placeholder: day 15, four hours to Iftar.
    static var placeholder: RamadanEntry {
        let now = Date()
        return RamadanEntry(
            date: now, phase: nil, clock: WidgetClock(westernNumerals: true, timeZone: .current),
            day: 15, length: 30,
            times: RamadanTimes(
                imsak: now.addingTimeInterval(-6 * 3600), iftar: now.addingTimeInterval(4 * 3600),
                nextImsak: now.addingTimeInterval(18 * 3600), ended: false
            ),
            occasionLine: nil
        )
    }

    static func snapshot() -> RamadanEntry {
        let now = Date()
        return entry(at: now, day: WidgetDay.read(), imsaks: imsaks(from: now), window: RamadanDataService.current())
    }

    static func maghribs(in day: WidgetDay) -> [Date] {
        day.times.filter { $0.name == "maghrib" }.map(\.date)
    }

    static func entry(at date: Date, day: WidgetDay, imsaks: [Date], window: RamadanWindow?) -> RamadanEntry {
        let calendar = day.calendar
        let times = RamadanCalendar.times(
            at: date, imsaks: imsaks, maghribs: maghribs(in: day), window: window, calendar: calendar
        )
        let ramadan = day.occasions(from: date).first { $0.id == "ramadan" }
        return RamadanEntry(
            date: date, phase: day.phase(at: date), clock: day.clock,
            day: RamadanCalendar.day(date, window: window, calendar: calendar),
            length: RamadanCalendar.monthLength(date, window: window, calendar: calendar),
            times: times,
            occasionLine: times.ended
                ? day.occasionLine("eid-al-fitr", from: date)
                    ?? NSLocalizedString("occasion.eid-al-fitr", comment: "")
                : ramadan.flatMap { day.clock.occasionLine($0, from: date) },
            daysToRamadan: ramadan.flatMap {
                ImportantDaysDataService.daysUntil($0.dateISO, from: date, calendar: calendar)
            }
        )
    }
}

// MARK: - Views

@available(iOS 16.0, *)
struct RamadanWidgetView: View {
    let entry: RamadanEntry
    @Environment(\.widgetFamily) private var family

    var body: some View {
        WidgetFace { ink in
            if entry.day == nil {
                offSeason(ink)
            } else if entry.target == nil && !entry.times.ended {
                WidgetUnavailableNotice(ink: ink, footer: [entry.dayOf].compactMap { $0 })
            } else if family == .systemMedium && !entry.times.ended {
                WidgetSplit(ratio: 0.75, spacing: 16) {
                    lead(ink)
                } trailing: {
                    today(ink).frame(maxHeight: .infinity)
                }
            } else {
                lead(ink)
            }
        }
        .widgetURL(URL(string: "\(AppLink.scheme):///"))
    }

    /// The time left to Iftar while fasting, else to the end of Suhoor.
    private func countdown(_ ink: WidgetInk) -> some View {
        let target = entry.target ?? entry.date
        return VStack(alignment: .leading, spacing: 0) {
            HStack(spacing: 8) {
                WidgetGlyph(name: entry.fasting ? .maghrib : .fajr).foregroundStyle(ink.accent)
                Text(LocalizedStringKey(entry.fasting ? "iftar" : "suhoor"))
                    .font(WidgetType.session)
                    .foregroundStyle(ink.ink)
            }
            WidgetTimerText(start: entry.date, end: target, down: true)
                .font(WidgetType.figure)
                .foregroundStyle(ink.accentText)
                .minimumScaleFactor(0.5)
                .padding(.top, 8)
            Text(LocalizedStringKey(entry.fasting ? "widget_until_iftar" : "widget_until_imsak"))
                .font(WidgetType.detail)
                .foregroundStyle(ink.inkMutedOnSky)
            Spacer(minLength: 0)
            footer(target, ink)
        }
        .lineLimit(1)
    }

    /// The target's time, and the day on Small where Medium shows it apart.
    private func footer(_ target: Date, _ ink: WidgetInk) -> some View {
        let time = entry.clock.text(target)
        let parts = family == .systemMedium ? [time] : [time, entry.dayOf ?? ""]
        return WidgetFooter(parts: parts.filter { !$0.isEmpty }, ink: ink)
    }

    /// Suhoor and Iftar, the one counted to lit; after Iftar, Suhoor is
    /// tomorrow's. Then the day of the month.
    private func today(_ ink: WidgetInk) -> some View {
        VStack(alignment: .leading, spacing: 1) {
            row("widget_suhoor_ends", entry.fasting ? entry.imsak : entry.target, ink)
            row("iftar", entry.iftar, ink)
            if let dayOf = entry.dayOf, let day = entry.day {
                Text(dayOf)
                    .font(WidgetType.caption)
                    .foregroundStyle(ink.inkMutedOnSky)
                    .padding(.horizontal, 8)
                    .padding(.top, 6)
                WidgetBar(value: Double(day) / Double(entry.length), ink: ink)
                    .padding(.horizontal, 8)
            }
        }
    }

    @ViewBuilder
    private func row(_ label: String, _ time: Date?, _ ink: WidgetInk) -> some View {
        if let time {
            let state: RowState = time <= entry.date ? .past : (time == entry.target ? .lit : .ahead)
            WidgetDetailRow(label: Text(LocalizedStringKey(label)), state: state, ink: ink, labelScale: 0.9) {
                WidgetTimeText(date: time, clock: entry.clock, font: WidgetType.rowTime, smallFont: WidgetType.caption)
            }
        }
    }

    @ViewBuilder
    private func lead(_ ink: WidgetInk) -> some View {
        if entry.times.ended { ended(ink) } else { countdown(ink) }
    }

    /// After the month's last Iftar: Eid ahead, and the month done. Medium
    /// keeps the day in its trailing column.
    private func ended(_ ink: WidgetInk) -> some View {
        VStack(alignment: .leading, spacing: 0) {
            heading(.moon, entry.occasionLine ?? "", ink)
            Spacer(minLength: 0)
            if let dayOf = entry.dayOf {
                Text(dayOf)
                    .font(WidgetType.detail)
                    .foregroundStyle(ink.inkMutedOnSky)
                WidgetBar(value: 1, ink: ink).padding(.top, 6)
            }
        }
    }

    private func heading(_ glyph: WidgetGlyphName, _ text: String, _ ink: WidgetInk) -> some View {
        HStack(spacing: 8) {
            WidgetGlyph(name: glyph).foregroundStyle(ink.accent)
            Text(text)
                .font(WidgetType.session)
                .foregroundStyle(ink.ink)
                .lineLimit(2)
                .minimumScaleFactor(0.8)
        }
    }

    /// Outside Ramadan: how far it is, and what the widget will show. Medium
    /// draws the days through WidgetFigureView, as Qada draws its days.
    @ViewBuilder
    private func offSeason(_ ink: WidgetInk) -> some View {
        if family == .systemMedium, let days = entry.daysToRamadan, days > 0 {
            WidgetSplit(ratio: 1.05, spacing: 16) {
                VStack(alignment: .leading, spacing: 0) {
                    WidgetFigureView(count: entry.clock.figure("widget_ramadan_days_until", days), ink: ink)
                    Spacer(minLength: 0)
                }
                .frame(maxWidth: .infinity, alignment: .leading)
            } trailing: {
                VStack(alignment: .leading, spacing: 8) {
                    WidgetGlyph(name: .moon).foregroundStyle(ink.accent)
                    offSeasonBody(ink)
                }
                .frame(maxHeight: .infinity, alignment: .center)
            }
        } else {
            VStack(alignment: .leading, spacing: 0) {
                heading(.moon, entry.occasionLine ?? NSLocalizedString("ramadan", comment: ""), ink)
                Spacer(minLength: 0)
                offSeasonBody(ink)
            }
        }
    }

    private func offSeasonBody(_ ink: WidgetInk) -> some View {
        Text(LocalizedStringKey("widget_ramadan_off_body"))
            .font(WidgetType.noticeBody)
            .foregroundStyle(ink.inkMutedOnSky)
            .fixedSize(horizontal: false, vertical: true)
    }
}
