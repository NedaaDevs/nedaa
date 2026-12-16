import SwiftUI
import WidgetKit
import ActivityKit
import AppIntents

private func alarmURL(_ attributes: AlarmActivityAttributes) -> URL {
    URL(string: "\(AppLink.scheme)://alarm?alarmId=\(attributes.alarmId)&alarmType=\(attributes.alarmType)")!
}

// MARK: - App Intent to Open Alarm Screen

@available(iOS 16.0, *)
struct DismissAlarmIntent: AppIntent {
    static var title: LocalizedStringResource = "Dismiss Alarm"
    static var description = IntentDescription("Opens Nedaa to dismiss the alarm")
    static var openAppWhenRun: Bool = true

    @Parameter(title: "Alarm ID")
    var alarmId: String

    @Parameter(title: "Alarm Type")
    var alarmType: String

    init() {
        self.alarmId = ""
        self.alarmType = ""
    }

    init(alarmId: String, alarmType: String) {
        self.alarmId = alarmId
        self.alarmType = alarmType
    }

    func perform() async throws -> some IntentResult {
        return .result()
    }
}

// MARK: - Live Activity Widget

@available(iOS 16.2, *)
struct AlarmLiveActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: AlarmActivityAttributes.self) { context in
            LockScreenView(context: context)
                .widgetURL(alarmURL(context.attributes))
        } dynamicIsland: { context in
            let phase = AlarmActivityPhase.from(state: context.state.state, isStale: context.isStale)
            let colors = AlarmSurfaceColors.island
            let glyph = phase.glyph(alarmType: context.attributes.alarmType)
            let title = context.attributes.title
            let status = AlarmStatusText.resolve(phase, ringTime: context.attributes.triggerTime)

            return DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    AlarmGlyphTile(systemName: glyph, colors: colors, side: 44)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    if phase.showsCountdown {
                        AlarmCountdownText(triggerTime: context.attributes.triggerTime, size: 28)
                            .foregroundStyle(colors.accent)
                            .frame(maxWidth: 110, alignment: .trailing)
                    }
                }
                DynamicIslandExpandedRegion(.center) {
                    AlarmTitleBlock(
                        title: context.attributes.title,
                        phase: phase,
                        triggerTime: context.attributes.triggerTime,
                        colors: colors)
                }
                DynamicIslandExpandedRegion(.bottom) {
                    if let action = phase.action {
                        Link(destination: alarmURL(context.attributes)) {
                            AlarmActionLabel(action: action, colors: colors, height: 44)
                        }
                        .padding(.top, 4)
                    }
                }
            } compactLeading: {
                AlarmIslandGlyph(systemName: glyph, title: title, status: status, colors: colors)
            } compactTrailing: {
                if phase.showsCountdown {
                    AlarmCountdownText(triggerTime: context.attributes.triggerTime, size: 15)
                        .foregroundStyle(colors.accent)
                        .frame(width: 50)
                } else {
                    Image(systemName: "bell.fill")
                        .foregroundStyle(colors.accent)
                        .accessibilityHidden(true)
                }
            } minimal: {
                AlarmIslandGlyph(systemName: glyph, title: title, status: status, colors: colors)
            }
            .keylineTint(colors.accent)
            .widgetURL(alarmURL(context.attributes))
        }
    }
}

// MARK: - Parts

/// A countdown the system ticks without waking the extension.
@available(iOS 16.2, *)
struct AlarmCountdownText: View {
    let triggerTime: Date
    let size: CGFloat

    var body: some View {
        Text(triggerTime, style: .timer)
            .font(AlarmSurfaceFont.countdown(size, relativeTo: size > 20 ? .title : .body))
            .multilineTextAlignment(.trailing)
            .lineLimit(1)
            .minimumScaleFactor(0.7)
    }
}

/// The alarm's name over one line of status.
@available(iOS 16.2, *)
struct AlarmTitleBlock: View {
    let title: String
    let phase: AlarmActivityPhase
    let triggerTime: Date
    let colors: AlarmSurfaceColors

    var body: some View {
        VStack(alignment: .leading, spacing: 2) {
            Text(title)
                .font(AlarmSurfaceFont.name(title, size: 17, relativeTo: .headline))
                .foregroundStyle(colors.fg)
                .lineLimit(1)
            Text(verbatim: AlarmStatusText.resolve(phase, ringTime: triggerTime))
                .font(AlarmSurfaceFont.ui(15, .regular, relativeTo: .subheadline))
                .foregroundStyle(colors.muted)
                .lineLimit(1)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

// MARK: - Lock Screen View

@available(iOS 16.2, *)
struct LockScreenView: View {
    let context: ActivityViewContext<AlarmActivityAttributes>
    @Environment(\.colorScheme) private var colorScheme

    var body: some View {
        let phase = AlarmActivityPhase.from(state: context.state.state, isStale: context.isStale)
        let colors = AlarmSurfaceColors.forScheme(colorScheme)

        VStack(spacing: 12) {
            HStack(spacing: 12) {
                AlarmGlyphTile(
                    systemName: phase.glyph(alarmType: context.attributes.alarmType),
                    colors: colors,
                    side: 44)

                AlarmTitleBlock(
                    title: context.attributes.title,
                    phase: phase,
                    triggerTime: context.attributes.triggerTime,
                    colors: colors)

                if phase.showsCountdown {
                    AlarmCountdownText(triggerTime: context.attributes.triggerTime, size: 28)
                        .foregroundStyle(colors.fg)
                        .frame(maxWidth: 110, alignment: .trailing)
                }
            }

            if let action = phase.action {
                Link(destination: alarmURL(context.attributes)) {
                    AlarmActionLabel(action: action, colors: colors, height: 48)
                }
            }
        }
        .padding(16)
        .activityBackgroundTint(colors.surface)
        .activitySystemActionForegroundColor(colors.fg)
    }
}
