import SwiftUI
import WidgetKit

#if canImport(AlarmKit)
import AlarmKit

// MARK: - AlarmKit Widget for Live Activities
// The system draws AlarmKit alarms through this widget while they count down
// (a preview, or the backup after a dismissed alarm) and while they alert.

@available(iOS 26.0, *)
private enum AlarmKitPhase {
    case countdown(fireDate: Date)
    case paused
    case alerting

    init(_ mode: AlarmPresentationState.Mode) {
        switch mode {
        case .countdown(let countdown): self = .countdown(fireDate: countdown.fireDate)
        case .paused: self = .paused
        case .alert: self = .alerting
        @unknown default: self = .alerting
        }
    }

    var glyph: String {
        switch self {
        case .countdown, .paused: return "bell.fill"
        case .alerting: return "bell.and.waves.left.and.right.fill"
        }
    }

    var fireDate: Date? {
        if case .countdown(let date) = self { return date }
        return nil
    }

    var status: String {
        switch self {
        case .countdown(let fireDate):
            return AlarmStatusText.resolve(.upcoming, ringTime: fireDate)
        case .paused:
            return AlarmStatusText.resolve(AlarmKitStatusKey.paused, ringTime: nil)
        case .alerting:
            return AlarmStatusText.resolve(.ringing, ringTime: .now)
        }
    }
}

@available(iOS 26.0, *)
private func countdownTitle(_ attributes: AlarmAttributes<NedaaAlarmMetadata>, _ phase: AlarmKitPhase) -> LocalizedStringResource {
    switch phase {
    case .countdown: return attributes.presentation.countdown?.title ?? attributes.presentation.alert.title
    case .paused: return attributes.presentation.paused?.title ?? attributes.presentation.alert.title
    case .alerting: return attributes.presentation.alert.title
    }
}

@available(iOS 26.0, *)
struct AlarmKitCountdownWidget: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: AlarmAttributes<NedaaAlarmMetadata>.self) { context in
            AlarmKitLockScreenView(context: context)
        } dynamicIsland: { context in
            let phase = AlarmKitPhase(context.state.mode)
            let colors = AlarmSurfaceColors.island
            let title = String(localized: countdownTitle(context.attributes, phase))

            return DynamicIsland {
                DynamicIslandExpandedRegion(.leading) {
                    AlarmGlyphTile(systemName: phase.glyph, colors: colors, side: 44)
                }
                DynamicIslandExpandedRegion(.trailing) {
                    if let fireDate = phase.fireDate {
                        AlarmKitTimer(fireDate: fireDate, size: 28)
                            .foregroundStyle(colors.accent)
                            .frame(maxWidth: 110, alignment: .trailing)
                    }
                }
                DynamicIslandExpandedRegion(.center) {
                    AlarmKitTitleBlock(
                        title: countdownTitle(context.attributes, phase), phase: phase, colors: colors)
                }
            } compactLeading: {
                AlarmIslandGlyph(
                    systemName: phase.glyph, title: title, status: phase.status, colors: colors)
            } compactTrailing: {
                if let fireDate = phase.fireDate {
                    AlarmKitTimer(fireDate: fireDate, size: 15)
                        .foregroundStyle(colors.accent)
                        .frame(width: 50)
                }
            } minimal: {
                AlarmIslandGlyph(
                    systemName: phase.glyph, title: title, status: phase.status, colors: colors)
            }
            .keylineTint(colors.accent)
        }
    }
}

// MARK: - Parts

@available(iOS 26.0, *)
private struct AlarmKitTimer: View {
    let fireDate: Date
    let size: CGFloat

    var body: some View {
        Text(timerInterval: Date.now...max(fireDate, .now), countsDown: true)
            .font(AlarmSurfaceFont.countdown(size, relativeTo: size > 20 ? .title : .body))
            .multilineTextAlignment(.trailing)
            .lineLimit(1)
            .minimumScaleFactor(0.7)
    }
}

@available(iOS 26.0, *)
private struct AlarmKitTitleBlock: View {
    let title: LocalizedStringResource
    let phase: AlarmKitPhase
    let colors: AlarmSurfaceColors

    var body: some View {
        let name = String(localized: title)
        VStack(alignment: .leading, spacing: 2) {
            Text(name)
                .font(AlarmSurfaceFont.name(name, size: 17, relativeTo: .headline))
                .foregroundStyle(colors.fg)
                .lineLimit(1)
            Text(verbatim: phase.status)
                .font(AlarmSurfaceFont.ui(15, .regular, relativeTo: .subheadline))
                .foregroundStyle(colors.muted)
                .lineLimit(1)
        }
        .frame(maxWidth: .infinity, alignment: .leading)
    }
}

// MARK: - Lock Screen View for AlarmKit

@available(iOS 26.0, *)
struct AlarmKitLockScreenView: View {
    let context: ActivityViewContext<AlarmAttributes<NedaaAlarmMetadata>>
    @Environment(\.colorScheme) private var colorScheme

    var body: some View {
        let phase = AlarmKitPhase(context.state.mode)
        let colors = AlarmSurfaceColors.forScheme(colorScheme)

        HStack(spacing: 12) {
            AlarmGlyphTile(systemName: phase.glyph, colors: colors, side: 44)
            AlarmKitTitleBlock(
                title: countdownTitle(context.attributes, phase), phase: phase, colors: colors)
            if let fireDate = phase.fireDate {
                AlarmKitTimer(fireDate: fireDate, size: 28)
                    .foregroundStyle(colors.fg)
                    .frame(maxWidth: 110, alignment: .trailing)
            }
        }
        .padding(16)
        .activityBackgroundTint(colors.surface)
        .activitySystemActionForegroundColor(colors.fg)
    }
}

// MARK: - Metadata for AlarmKit
// This must match NedaaAlarmMetadata in ExpoAlarmModule.swift

@available(iOS 26.0, *)
public struct NedaaAlarmMetadata: AlarmMetadata {
    public init() {}
}

#endif
