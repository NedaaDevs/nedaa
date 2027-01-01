import SwiftUI
import WidgetKit

// MARK: - Circular: the wait as an arc

@available(iOS 17.0, *)
/// An open ring with its gap at the bottom, drawn to `share` of its sweep.
struct LockGaugeArc: View {
    let share: Double

    private static let sweep = 0.8

    var body: some View {
        Circle()
            .trim(from: 0, to: Self.sweep * share)
            .stroke(style: StrokeStyle(lineWidth: 5, lineCap: .round))
            .rotationEffect(.degrees(90 + (1 - Self.sweep) * 180))
            .padding(2.5)
            .flipsForRightToLeftLayoutDirection(true)
    }
}

@available(iOS 17.0, *)
/// The wait left to the next prayer as an arc, the prayer and its count inside.
struct LockCircularView: View {
    let entry: PrayerHomeScreenEntry

    var body: some View {
        ZStack {
            AccessoryWidgetBackground()
            LockGaugeArc(share: 1).opacity(0.25)
            if let left = remaining {
                LockGaugeArc(share: left).widgetAccentable()
            }
            if let hero = PrayerHero.of(entry) {
                VStack(spacing: 0) {
                    Text(LocalizedStringKey(entry.displayName(hero.prayer)))
                        .font(WidgetType.font(11, .semibold, relativeTo: .caption2))
                        .opacity(0.85)
                    LockFigure(hero: hero, entry: entry, size: 17)
                }
                .lineLimit(1)
                .minimumScaleFactor(0.6)
                .padding(.horizontal, 9)
            } else {
                Text(verbatim: "–:––")
                    .font(WidgetType.font(17, .bold, relativeTo: .headline))
                    .environment(\.layoutDirection, .leftToRight)
            }
        }
        .accessibilityElement(children: .combine)
    }

    private var remaining: Double? {
        guard !entry.isUnavailable else { return nil }
        return PrayerTimelineUtils.remainingShare(
            at: entry.date, previous: entry.previousPrayer?.date, next: entry.nextPrayer?.date
        )
    }
}

@available(iOS 17.0, *)
/// The count in ticking digits, or the prayer's time when nothing counts.
struct LockFigure: View {
    let hero: PrayerHero
    let entry: PrayerHomeScreenEntry
    let size: CGFloat

    var body: some View {
        let font = WidgetType.font(size, .bold, relativeTo: .headline).monospacedDigit()
        switch hero {
        case .at(let prayer):
            WidgetTimeText(
                date: prayer.date, clock: entry.clock, font: font,
                smallFont: WidgetType.font(size * 0.65, .semibold, relativeTo: .caption2)
            )
        case .until, .since:
            WidgetCountdown(hero: hero, now: entry.date, clock: entry.clock, font: font)
        }
    }
}

// MARK: - Rectangle: the next prayer

@available(iOS 17.0, *)
/// The prayer and its time, the count when one runs, and the prayer after it.
struct LockNextPrayerView: View {
    let entry: PrayerHomeScreenEntry
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize

    var body: some View {
        Group {
            if let hero = PrayerHero.of(entry) {
                VStack(alignment: .leading, spacing: 1) {
                    LockPrayerLine(prayer: hero.prayer, entry: entry)
                        .font(WidgetType.font(15, .bold, relativeTo: .headline))
                    if let caption = hero.caption, let count = hero.count(now: entry.date) {
                        LockCountLine(count: count, caption: caption, locale: entry.clock.locale)
                            .opacity(0.85)
                    }
                    // Past Large the prayer after it hides, so two lines fit 72 pt.
                    if dynamicTypeSize <= .large, let after = entry.prayer(after: hero.prayer) {
                        LockPrayerLine(prayer: after, entry: entry)
                            .font(WidgetType.font(13, .medium, relativeTo: .footnote))
                            .opacity(0.6)
                    }
                }
                .lineLimit(1)
                .minimumScaleFactor(0.7)
                // Past AX1 the text stops growing; measured in 72 pt.
                .dynamicTypeSize(...DynamicTypeSize.accessibility1)
                .frame(maxWidth: .infinity, alignment: .leading)
            } else {
                LockUnavailableView()
            }
        }
        .accessibilityElement(children: .combine)
    }
}

@available(iOS 17.0, *)
/// "12:37 until the athan" as one Text: a timer has no fixed ideal width, so
/// `.fixedSize()` on it pushes the whole widget out of its frame.
struct LockCountLine: View {
    let count: (range: ClosedRange<Date>, down: Bool)
    let caption: String
    let locale: Locale

    var body: some View {
        let timer = Text(timerInterval: count.range, countsDown: count.down)
            .font(WidgetType.font(13, .bold, relativeTo: .headline))
            .monospacedDigit()
        Text("\(timer) \(Text(verbatim: NSLocalizedString(caption, comment: "")))")
            .font(WidgetType.font(13, .medium, relativeTo: .footnote))
            .environment(\.locale, locale)
    }
}

@available(iOS 17.0, *)
/// "Asr 2:54 PM" on one line.
struct LockPrayerLine: View {
    let prayer: PrayerData
    let entry: PrayerHomeScreenEntry

    var body: some View {
        Text("\(Text(LocalizedStringKey(entry.displayName(prayer)))) \(entry.clock.text(prayer.date))")
            .accessibilityLabel(entry.spokenNameAndTime(prayer))
    }
}

// MARK: - Rectangle: rows of prayers

@available(iOS 17.0, *)
/// Prayers as rows, the one the hero names in bold; every lock list draws here.
struct LockPrayerRows: View {
    let entry: PrayerHomeScreenEntry
    let prayers: [PrayerData]

    // Past Large the stacked time hides; past AX1 the text stops growing.
    // Measured in 72 pt: larger, three rows clip.
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize

    var body: some View {
        let shown = PrayerTimelineUtils.shownPhase(
            at: entry.date, previousPrayer: entry.previousPrayer, nextPrayer: entry.nextPrayer,
            timerEnabled: entry.showTimer, imsak: entry.imsak
        )
        Group {
            if entry.isUnavailable || prayers.isEmpty {
                LockUnavailableView()
            } else {
                VStack(spacing: 0) {
                    ForEach(prayers, id: \.id) { prayer in
                        row(prayer, lit: PrayerTimelineUtils.isLit(prayer, shown: shown),
                            clock: PrayerTimelineUtils.rowClock(for: prayer, shown: shown))
                    }
                }
                .lineLimit(1)
                .minimumScaleFactor(0.7)
            }
        }
        .dynamicTypeSize(...DynamicTypeSize.accessibility1)
        .accessibilityElement(children: .combine)
    }

    private func row(_ prayer: PrayerData, lit: Bool, clock: PrayerTimelineUtils.RowClock) -> some View {
        HStack(spacing: 6) {
            Text(LocalizedStringKey(entry.displayName(prayer)))
            Spacer(minLength: 4)
            trailing(prayer, clock: clock)
        }
        .font(WidgetType.font(13, lit ? .bold : .medium, relativeTo: .footnote))
        .opacity(lit ? 1 : 0.62)
        .widgetAccentable(lit)
        .accessibilityElement(children: .ignore)
        .accessibilityLabel(spoken(prayer, lit: lit, clock: clock))
    }

    // A running count already says its direction; a lit time says it is next.
    private func spoken(_ prayer: PrayerData, lit: Bool, clock: PrayerTimelineUtils.RowClock) -> Text {
        if lit, case .time = clock, PrayerTimelineUtils.speaksAsNext(prayer, at: entry.date) {
            return Text(verbatim: entry.spokenLit(prayer, now: false))
        }
        return entry.spoken(PrayerHero.of(prayer, clock: clock))
    }

    @ViewBuilder
    private func trailing(_ prayer: PrayerData, clock: PrayerTimelineUtils.RowClock) -> some View {
        let time = Text(entry.clock.text(prayer.date)).monospacedDigit()
        switch clock {
        case .time:
            time
        case .countdown, .countUp:
            let count = PrayerHero.of(prayer, clock: clock).count(now: entry.date)
            VStack(alignment: .trailing, spacing: 0) {
                if let count {
                    Text(timerInterval: count.range, countsDown: count.down)
                        .monospacedDigit()
                        .environment(\.locale, entry.clock.locale)
                }
                if dynamicTypeSize <= .large {
                    time.font(WidgetType.font(11, .regular, relativeTo: .caption2)).opacity(0.7)
                }
            }
        }
    }
}

@available(iOS 17.0, *)
/// The prayer before, the next one, and the one after.
struct LockTodayPrayersView: View {
    let entry: PrayerHomeScreenEntry

    var body: some View {
        LockPrayerRows(entry: entry, prayers: rows)
    }

    private var rows: [PrayerData] {
        PrayerTimelineUtils.aroundRows(
            previous: entry.previousPrayer, next: entry.nextPrayer,
            today: entry.allPrayers, nextDay: entry.nextDay, showSunrise: entry.showSunrise
        )
    }
}

@available(iOS 17.0, *)
/// Morning, Evening and All Prayers: three rows of the listed day.
struct LockHalfView: View {
    let entry: PrayerHomeScreenEntry
    let half: LockHalf

    var body: some View {
        LockPrayerRows(entry: entry, prayers: entry.listedHalf(half))
    }
}

// MARK: - Unavailable

@available(iOS 17.0, *)
/// No times: what is missing and what to do, never a time.
struct LockUnavailableView: View {
    var body: some View {
        VStack(alignment: .leading, spacing: 1) {
            Text(LocalizedStringKey("widget_unavailable_title"))
                .font(WidgetType.font(13, .semibold, relativeTo: .footnote))
            Text(LocalizedStringKey("widget_unavailable_body"))
                .font(WidgetType.font(12, .medium, relativeTo: .caption))
                .opacity(0.85)
        }
        .lineLimit(2)
        .minimumScaleFactor(0.8)
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

@available(iOS 17.0, *)
extension PrayerHomeScreenEntry {
    /// The next listed time after `prayer`, tomorrow's included.
    func prayer(after prayer: PrayerData) -> PrayerData? {
        PrayerTimelineUtils.prayer(after: prayer, today: allPrayers, nextDay: nextDay, showSunrise: showSunrise)
    }

    /// Three of the listed day's prayers; tomorrow's once today's last has passed.
    func listedHalf(_ half: LockHalf) -> [PrayerData] {
        PrayerTimelineUtils.listedHalf(
            half, today: allPrayers, nextDay: nextDay, at: date,
            previousPrayer: previousPrayer, nextPrayer: nextPrayer, timerEnabled: showTimer, showSunrise: showSunrise
        )
    }
}
