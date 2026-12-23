import AppIntents

/// The phrases Siri knows without setup, also listed in Shortcuts and Spotlight.
/// Apple requires the app's name in each. AppShortcuts.strings translates them one
/// for one: Xcode takes a string catalog here only when the app starts at iOS 17.
struct NedaaShortcuts: AppShortcutsProvider {
    static var appShortcuts: [AppShortcut] {
        AppShortcut(
            intent: NextPrayerIntent(),
            phrases: [
                "When is the next prayer in \(.applicationName)",
                "What is the next prayer in \(.applicationName)",
                "Next prayer in \(.applicationName)",
                "What prayer is next in \(.applicationName)",
                "Which prayer is next in \(.applicationName)",
                "When is the prayer in \(.applicationName)",
            ],
            shortTitle: "next_prayer",
            systemImageName: "clock")
        AppShortcut(
            intent: TimeToNextPrayerIntent(),
            phrases: [
                "How long until the next prayer in \(.applicationName)",
                "How long until the prayer in \(.applicationName)",
                "How much time until the next prayer in \(.applicationName)",
                "Time left until the next prayer in \(.applicationName)",
            ],
            shortTitle: "Time to next prayer",
            systemImageName: "hourglass")
        AppShortcut(
            intent: PrayerTimeIntent(),
            phrases: [
                "When is \(\.$prayer) in \(.applicationName)",
                "What time is \(\.$prayer) in \(.applicationName)",
                "Ask \(.applicationName) for a prayer time",
                "When is the athan for \(\.$prayer) in \(.applicationName)",
            ],
            shortTitle: "Prayer time today",
            systemImageName: "calendar")
        AppShortcut(
            intent: OpenSiriScreenIntent(),
            phrases: [
                "Open \(\.$target) in \(.applicationName)",
                "Show \(\.$target) in \(.applicationName)",
            ],
            shortTitle: "Open Nedaa screen",
            systemImageName: "arrow.up.forward.app")
    }
}
