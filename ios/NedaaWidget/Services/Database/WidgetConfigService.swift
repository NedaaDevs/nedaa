import Foundation
import SQLite3

/// The settings the app writes to `widget_config` in the shared `nedaa.db`.
struct WidgetConfig {
    /// The city of the stored times, in the app's language; empty when unknown.
    var city = ""
    /// Days added to the Umm al-Qura date, as set in the app.
    var hijriDaysOffset = 0
    /// Western digits, the app's default; false keeps the locale's own.
    var useWesternNumerals = true
}

/// Reads `widget_config`. A database an older app wrote has no `city` column
/// until the app syncs again; the narrower query still yields the rest.
enum WidgetConfigService {
    private static let appGroupId = "group.dev.nedaa.app"
    private static let dbPath = "nedaa.db"

    static func read() -> WidgetConfig {
        var config = WidgetConfig()
        guard let dir = FileManager.default.containerURL(
            forSecurityApplicationGroupIdentifier: appGroupId
        ) else { return config }
        var db: OpaquePointer?
        let path = dir.appendingPathComponent(dbPath).path
        guard sqlite3_open_v2(path, &db, SQLITE_OPEN_READONLY, nil) == SQLITE_OK else {
            sqlite3_close(db)
            return config
        }
        defer { sqlite3_close(db) }
        sqlite3_busy_timeout(db, 2000)

        let queries = [
            "SELECT useWesternNumerals, hijriDaysOffset, city FROM widget_config WHERE id = 1",
            "SELECT useWesternNumerals, hijriDaysOffset FROM widget_config WHERE id = 1",
        ]
        for query in queries {
            var statement: OpaquePointer?
            defer { sqlite3_finalize(statement) }
            guard sqlite3_prepare_v2(db, query, -1, &statement, nil) == SQLITE_OK else { continue }
            guard sqlite3_step(statement) == SQLITE_ROW else { return config }
            config.useWesternNumerals = sqlite3_column_int(statement, 0) != 0
            config.hijriDaysOffset = Int(sqlite3_column_int(statement, 1))
            if sqlite3_column_count(statement) > 2, let text = sqlite3_column_text(statement, 2) {
                config.city = String(cString: text)
            }
            return config
        }
        return config
    }
}
