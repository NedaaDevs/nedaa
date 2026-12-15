import Foundation
import SQLite3

/// What the Qada widget may offer now: a record, an Undo, or neither.
struct QadaRecordOffer: Equatable {
    var canRecord = false
    /// The day the widget recorded, while Undo may still reverse it.
    var undoable: QadaRecordedDay?
}

/// The Qada widget's writes to the app's database in the App Group.
enum QadaRecordService {
    private static let appGroupId = "group.dev.nedaa.app"
    private static let dbName = "nedaa.db"
    private static let recordedKey = "qadaWidgetRecordedDay"

    private static var defaults: UserDefaults? { UserDefaults(suiteName: appGroupId) }

    /// Records one day; false when nothing was written. A tap within the settle
    /// time of the widget's last record is the same tap, and writes nothing.
    static func record(now: Date = Date()) -> Bool {
        guard QadaRecordRule.settled(saved(), at: now) else { return false }
        let day = withDatabase { try QadaRecordRule.record($0, now: now) } ?? nil
        guard let day else { return false }
        save(day)
        return true
    }

    /// Undoes the widget's last day while on offer; false if nothing was written.
    /// A tap within the settle time of the record is the record's second tap.
    static func undo(now: Date = Date()) -> Bool {
        guard let day = saved(), QadaRecordRule.undoOffered(day, at: now) else {
            clear()
            return false
        }
        guard QadaRecordRule.settled(day, at: now) else { return false }
        let undone = withDatabase { try QadaRecordRule.undo($0, day, now: now) } ?? false
        // Undone or overtaken ends the offer; a failed write keeps it.
        if undone || withDatabase({ try QadaRecordRule.canUndo($0, day) }) == false { clear() }
        return undone
    }

    /// The offer for a timeline built at `now`; a failed read offers nothing.
    static func offer(now: Date = Date()) -> QadaRecordOffer {
        withDatabase { db in
            var offer = QadaRecordOffer(canRecord: try QadaRecordRule.canRecord(db))
            if let day = saved(), try QadaRecordRule.canUndo(db, day) {
                offer.undoable = QadaRecordRule.undoOffered(day, at: now) ? day : nil
            } else {
                clear()
            }
            return offer
        } ?? QadaRecordOffer()
    }

    // MARK: - The recorded day

    private static func save(_ day: QadaRecordedDay) {
        defaults?.set(try? JSONEncoder().encode(day), forKey: recordedKey)
    }

    private static func saved() -> QadaRecordedDay? {
        defaults?.data(forKey: recordedKey).flatMap { try? JSONDecoder().decode(QadaRecordedDay.self, from: $0) }
    }

    private static func clear() {
        defaults?.removeObject(forKey: recordedKey)
    }

    // MARK: - The database

    /// Opens the app's database for one task and closes it before returning, so no
    /// lock is held into the extension's suspension. Nil when it fails.
    private static func withDatabase<T>(_ task: (OpaquePointer) throws -> T) -> T? {
        guard let url = FileManager.default
            .containerURL(forSecurityApplicationGroupIdentifier: appGroupId)?
            .appendingPathComponent(dbName),
            FileManager.default.fileExists(atPath: url.path) else {
            Logger.database("Qada record: no database", level: .error)
            return nil
        }
        var handle: OpaquePointer?
        defer { sqlite3_close(handle) }
        guard sqlite3_open_v2(url.path, &handle, SQLITE_OPEN_READWRITE, nil) == SQLITE_OK, let db = handle else {
            Logger.database("Qada record: open failed", level: .error)
            return nil
        }
        // The app may hold the write lock for a moment; wait rather than fail.
        sqlite3_busy_timeout(db, 2000)
        do {
            return try task(db)
        } catch {
            Logger.database("Qada record: \(error)", level: .error)
            return nil
        }
    }
}
