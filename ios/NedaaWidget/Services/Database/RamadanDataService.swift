import Foundation
import SQLite3

/// Reads the Ramadan window the app writes into `widget_hijri_today` in the shared `nedaa.db`.
enum RamadanDataService {
    private static let appGroupId = "group.dev.nedaa.app"
    private static let dbPath = "nedaa.db"

    /// The app's Ramadan window, or nil when the app has not written one yet. Read from the
    /// file on every call, so the reload the app asks for after a write sees the new window.
    static func current() -> RamadanWindow? {
        guard let directory = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: appGroupId)
        else { return nil }
        return window(atPath: directory.appendingPathComponent(dbPath).path)
    }

    static func window(atPath file: String) -> RamadanWindow? {
        guard FileManager.default.fileExists(atPath: file) else { return nil }
        var db: OpaquePointer?
        guard sqlite3_open(file, &db) == SQLITE_OK else {
            sqlite3_close(db)
            return nil
        }
        defer { sqlite3_close(db) }
        // The app holds a brief write lock when it asks the widgets to reload.
        sqlite3_busy_timeout(db, 2000)
        return window(in: db)
    }

    /// Nil when the table, the columns or the row are missing, or the values are empty:
    /// a database the app has not migrated yet reads the same as one with no data.
    static func window(in db: OpaquePointer?) -> RamadanWindow? {
        var statement: OpaquePointer?
        defer { sqlite3_finalize(statement) }
        let query = "SELECT ramadanStartISO, ramadanLength FROM widget_hijri_today WHERE id = 1"
        guard sqlite3_prepare_v2(db, query, -1, &statement, nil) == SQLITE_OK,
              sqlite3_step(statement) == SQLITE_ROW,
              sqlite3_column_type(statement, 0) != SQLITE_NULL,
              sqlite3_column_type(statement, 1) != SQLITE_NULL,
              let start = sqlite3_column_text(statement, 0)
        else { return nil }
        return RamadanWindow(startISO: String(cString: start), length: Int(sqlite3_column_int(statement, 1)))
    }
}
