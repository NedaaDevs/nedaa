import AppIntents
import WidgetKit

/// The Qada widget's "Record a day" button; runs in the widget extension.
@available(iOS 17.0, *)
struct RecordQadaDayIntent: AppIntent {
    static let title: LocalizedStringResource = "widget_qada_record"
    static let isDiscoverable = false

    func perform() async throws -> some IntentResult {
        // WidgetKit reloads the widget after the intent, so the face shows the result.
        _ = QadaRecordService.record()
        return .result()
    }
}

/// The Qada widget's Undo for the day it recorded.
@available(iOS 17.0, *)
struct UndoQadaDayIntent: AppIntent {
    static let title: LocalizedStringResource = "widget_qada_undo"
    static let isDiscoverable = false

    func perform() async throws -> some IntentResult {
        _ = QadaRecordService.undo()
        return .result()
    }
}
