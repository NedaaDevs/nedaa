import AppIntents
import SwiftUI

/// A prayer a person can ask Siri about, by its stored name. The raw values and
/// the intent names below are kept in people's saved shortcuts: only add to them.
enum DailyPrayer: String, AppEnum {
    case fajr, dhuhr, asr, maghrib, isha

    static let typeDisplayRepresentation: TypeDisplayRepresentation = "Prayer"
    static let caseDisplayRepresentations: [DailyPrayer: DisplayRepresentation] = [
        .fajr: "fajr",
        .dhuhr: "dhuhr",
        .asr: "asr",
        .maghrib: "maghrib",
        .isha: "isha",
    ]
}

/// A screen a person can ask Siri to open.
enum SiriScreen: String, AppEnum {
    case prayerTimes, qibla, athkar

    static let typeDisplayRepresentation: TypeDisplayRepresentation = "Screen"
    static let caseDisplayRepresentations: [SiriScreen: DisplayRepresentation] = [
        .prayerTimes: "Prayer times",
        .qibla: "Qibla",
        .athkar: "Athkar",
    ]

    var screen: NedaaScreen {
        switch self {
        case .prayerTimes: return .prayerTimes
        case .qibla: return .qibla
        case .athkar: return .athkar
        }
    }
}

/// Says the next prayer and its time.
struct NextPrayerIntent: ForegroundContinuableIntent {
    static let title: LocalizedStringResource = "next_prayer"

    func perform() async throws -> some IntentResult & ProvidesDialog & ShowsSnippetView {
        let store = SiriPrayerStore()
        let clock = store.clock(for: systemContext)
        guard let answer = store.next() else { throw offerToOpen(clock) }
        return .result(
            dialog: IntentDialog(stringLiteral: clock.nextPrayerSentence(answer)),
            view: SiriPrayerSnippet(answer: answer, clock: clock, city: store.city))
    }
}

/// Says how long is left until the next prayer.
struct TimeToNextPrayerIntent: ForegroundContinuableIntent {
    static let title: LocalizedStringResource = "Time to next prayer"

    func perform() async throws -> some IntentResult & ProvidesDialog & ShowsSnippetView {
        let store = SiriPrayerStore()
        let clock = store.clock(for: systemContext)
        let now = Date()
        guard let answer = store.next(at: now) else { throw offerToOpen(clock) }
        return .result(
            dialog: IntentDialog(stringLiteral: clock.timeLeftSentence(answer, at: now)),
            view: SiriPrayerSnippet(answer: answer, clock: clock, city: store.city))
    }
}

/// Says today's time of one prayer.
struct PrayerTimeIntent: ForegroundContinuableIntent {
    static let title: LocalizedStringResource = "Prayer time today"

    @Parameter(title: "Prayer", requestValueDialog: "Which prayer?")
    var prayer: DailyPrayer

    func perform() async throws -> some IntentResult & ProvidesDialog & ShowsSnippetView {
        let store = SiriPrayerStore()
        let clock = store.clock(for: systemContext)
        guard let answer = store.today(prayer) else { throw offerToOpen(clock) }
        return .result(
            dialog: IntentDialog(stringLiteral: clock.todaySentence(answer)),
            view: SiriPrayerSnippet(answer: answer, clock: clock, city: store.city))
    }
}

private extension ForegroundContinuableIntent {
    /// Says there is no time to give, and asks to open the app on the prayer times.
    func offerToOpen(_ clock: WidgetClock) -> Error {
        needsToContinueInForegroundError(
            IntentDialog(stringLiteral: clock.unavailableSentence),
            continuation: { NedaaRouteOpener.open(.prayerTimes) })
    }
}

/// Opens one of the app's screens. Controls have their own hidden intent, whose
/// free-text route Siri cannot match to a phrase.
struct OpenSiriScreenIntent: AppIntent {
    static let title: LocalizedStringResource = "Open Nedaa screen"
    static let openAppWhenRun = true

    @Parameter(title: "Screen", requestValueDialog: "Which screen?")
    var target: SiriScreen

    @MainActor
    func perform() async throws -> some IntentResult {
        NedaaRouteOpener.open(target.screen)
        return .result()
    }
}

/// The prayer and its time, with the city they are for.
struct SiriPrayerSnippet: View {
    let answer: SiriPrayerAnswer
    let clock: WidgetClock
    let city: String

    var body: some View {
        VStack(alignment: .leading, spacing: 4) {
            ViewThatFits(in: .horizontal) {
                HStack(alignment: .firstTextBaseline) {
                    name
                    Spacer(minLength: 16)
                    time
                }
                VStack(alignment: .leading) {
                    name
                    time
                }
            }
            .font(.title2)
            if !city.isEmpty {
                Text(verbatim: city)
                    .font(.subheadline)
                    .foregroundStyle(.secondary)
            }
        }
        .frame(maxWidth: .infinity, alignment: .leading)
        .padding()
        .accessibilityElement(children: .combine)
        .environment(\.layoutDirection, isRightToLeft ? .rightToLeft : .leftToRight)
    }

    private var name: some View {
        Text(verbatim: clock.language.text(answer.prayer.name)).fontWeight(.semibold)
    }

    private var time: some View {
        Text(verbatim: clock.text(answer.prayer.date))
            .monospacedDigit()
            .accessibilityLabel(clock.spoken(answer.prayer.date, sunset: answer.sunset))
    }

    private var isRightToLeft: Bool {
        Locale.Language(identifier: clock.language.code).characterDirection == .rightToLeft
    }
}
