import Foundation
import SQLite3

/// A day the widget recorded: its ledger row, the batch it came off, and when.
struct QadaRecordedDay: Codable, Equatable {
    let completionId: Int64
    let batchId: Int64
    let at: Date
}

/// Records and undoes one Qada day by the app's rule (`qada-db.ts`).
/// Each write reads and writes inside one immediate transaction,
/// so the app sees all of it or none.
enum QadaRecordRule {
    static let undoWindow: TimeInterval = 10 * 60
    /// A second tap this soon after a record is taken for the same tap.
    static let settleTime: TimeInterval = 2

    enum Failure: Error, Equatable {
        case sqlite(String)
    }

    // The app's table and value names (qada-db.ts, constants/Qada.ts).
    private static let fasts = "qada_fasts"
    private static let history = "qada_history"
    private static let added = "added"
    private static let completed = "completed"
    private static let pending = "pending"
    private static let deleted = "deleted"

    /// Undo stays on offer from the write until ten minutes after it.
    static func undoOffered(_ day: QadaRecordedDay, at now: Date) -> Bool {
        let elapsed = now.timeIntervalSince(day.at)
        return elapsed >= 0 && elapsed < undoWindow
    }

    /// Whether a tap counts: not within `settleTime` of the last record.
    static func settled(_ day: QadaRecordedDay?, at now: Date) -> Bool {
        guard let day else { return true }
        let elapsed = now.timeIntervalSince(day.at)
        return elapsed < 0 || elapsed >= settleTime
    }

    /// Whether a record would write: an open batch with a day, and totals.
    static func canRecord(_ db: OpaquePointer) throws -> Bool {
        guard let batch = try oldestOpenBatch(db), batch.count >= 1 else { return false }
        return try totals(db) != nil
    }

    /// Whether Undo would write: nothing changed the counts or batch since.
    static func canUndo(_ db: OpaquePointer, _ day: QadaRecordedDay) throws -> Bool {
        try heldDays(db, day) != nil
    }

    /// Takes one day off the oldest open batch; nil when there is none to take.
    static func record(_ db: OpaquePointer, now: Date) throws -> QadaRecordedDay? {
        try immediate(db) {
            guard let batch = try oldestOpenBatch(db), batch.count >= 1,
                  let sums = try totals(db) else { return nil }
            let stamp = iso(now)
            if batch.count > 1 {
                try run(db, "UPDATE \(history) SET count = ?, updated_at = ? WHERE id = ?;",
                        [.int(batch.count - 1), .text(stamp), .int(batch.id)])
            } else {
                try run(db, "UPDATE \(history) SET status = ?, updated_at = ? WHERE id = ?;",
                        [.text(completed), .text(stamp), .int(batch.id)])
            }
            try setTotals(db, missed: sums.missed - 1, completed: sums.completed + 1, stamp: stamp)
            try run(db, "INSERT INTO \(history) (count, type, status, notes, created_at, updated_at) VALUES (?, ?, ?, NULL, ?, ?);",
                    [.int(1), .text(completed), .text(completed), .text(stamp), .text(stamp)])
            return QadaRecordedDay(completionId: sqlite3_last_insert_rowid(db), batchId: batch.id, at: now)
        }
    }

    /// Returns the day to its own batch while nothing changed since; false if not.
    static func undo(_ db: OpaquePointer, _ day: QadaRecordedDay, now: Date) throws -> Bool {
        try immediateIf(db) {
            guard let days = try heldDays(db, day), let sums = try totals(db) else { return false }
            let stamp = iso(now)
            try run(db, "DELETE FROM \(history) WHERE id = ? AND type = ?;",
                    [.int(day.completionId), .text(completed)])
            guard sqlite3_changes(db) == 1 else { throw Failure.sqlite("the day was not removed") }
            try run(db, "UPDATE \(history) SET count = CASE WHEN status = ? THEN count + ? ELSE ? END, status = ?, updated_at = ? WHERE id = ?;",
                    [.text(pending), .int(days), .int(days), .text(pending), .text(stamp), .int(day.batchId)])
            guard sqlite3_changes(db) == 1 else { throw Failure.sqlite("the batch was not updated") }
            try setTotals(db, missed: sums.missed + days, completed: sums.completed - days, stamp: stamp)
            return true
        }
    }

    // MARK: - The app's steps

    private static func oldestOpenBatch(_ db: OpaquePointer) throws -> (id: Int64, count: Int64)? {
        try row(db, "SELECT id, count FROM \(history) WHERE type = ? AND status = ? ORDER BY created_at ASC, id ASC LIMIT 1;",
                [.text(added), .text(pending)]) { (sqlite3_column_int64($0, 0), sqlite3_column_int64($0, 1)) }
    }

    private static func totals(_ db: OpaquePointer) throws -> (missed: Int64, completed: Int64)? {
        try row(db, "SELECT total_missed, total_completed FROM \(fasts) WHERE id = 1;", []) {
            (sqlite3_column_int64($0, 0), sqlite3_column_int64($0, 1))
        }
    }

    /// The day's count while it holds: its record stamped the totals and the
    /// batch, and no write has stamped either since. Any write to the counts
    /// or the batch, the app's or another record's, ends it.
    private static func heldDays(_ db: OpaquePointer, _ day: QadaRecordedDay) throws -> Int64? {
        try int(db, """
            SELECT h.count FROM \(history) h WHERE h.id = ? AND h.type = ?
              AND EXISTS (SELECT 1 FROM \(fasts) f WHERE f.id = 1 AND f.updated_at = h.created_at)
              AND EXISTS (SELECT 1 FROM \(history) b WHERE b.id = ? AND b.type = ? AND b.status != ?
                          AND b.updated_at = h.created_at);
            """, [.int(day.completionId), .text(completed), .int(day.batchId), .text(added), .text(deleted)])
    }

    /// Neither total is stored below zero, as in the app.
    private static func setTotals(_ db: OpaquePointer, missed: Int64, completed: Int64, stamp: String) throws {
        try run(db, "UPDATE \(fasts) SET total_missed = MAX(0, ?), total_completed = MAX(0, ?), updated_at = ? WHERE id = 1;",
                [.int(missed), .int(completed), .text(stamp)])
    }

    // MARK: - SQLite

    private enum Value {
        case int(Int64)
        case text(String)
    }

    // Matches `toISOString()`: the ledger is counted by comparing text.
    private static func iso(_ date: Date) -> String {
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        return formatter.string(from: date)
    }

    /// One write transaction; a throw or a nil result rolls it back.
    private static func immediate<T>(_ db: OpaquePointer, _ body: () throws -> T?) throws -> T? {
        try exec(db, "BEGIN IMMEDIATE;")
        do {
            guard let result = try body() else {
                try exec(db, "ROLLBACK;")
                return nil
            }
            try exec(db, "COMMIT;")
            return result
        } catch {
            sqlite3_exec(db, "ROLLBACK;", nil, nil, nil)
            throw error
        }
    }

    private static func immediateIf(_ db: OpaquePointer, _ body: () throws -> Bool) throws -> Bool {
        try immediate(db) { try body() ? true : nil } ?? false
    }

    private static func exec(_ db: OpaquePointer, _ sql: String) throws {
        guard sqlite3_exec(db, sql, nil, nil, nil) == SQLITE_OK else { throw failure(db) }
    }

    private static func failure(_ db: OpaquePointer) -> Failure {
        .sqlite(String(cString: sqlite3_errmsg(db)))
    }

    private static func prepared<T>(_ db: OpaquePointer, _ sql: String, _ values: [Value],
                                     _ use: (OpaquePointer) throws -> T) throws -> T {
        var statement: OpaquePointer?
        guard sqlite3_prepare_v2(db, sql, -1, &statement, nil) == SQLITE_OK, let statement else {
            throw failure(db)
        }
        defer { sqlite3_finalize(statement) }
        let transient = unsafeBitCast(-1, to: sqlite3_destructor_type.self)
        for (index, value) in values.enumerated() {
            let position = Int32(index + 1)
            switch value {
            case let .int(number): sqlite3_bind_int64(statement, position, number)
            case let .text(text): sqlite3_bind_text(statement, position, text, -1, transient)
            }
        }
        return try use(statement)
    }

    private static func run(_ db: OpaquePointer, _ sql: String, _ values: [Value]) throws {
        try prepared(db, sql, values) { statement in
            guard sqlite3_step(statement) == SQLITE_DONE else { throw failure(db) }
        }
    }

    private static func row<T>(_ db: OpaquePointer, _ sql: String, _ values: [Value],
                               _ read: (OpaquePointer) -> T) throws -> T? {
        try prepared(db, sql, values) { statement in
            switch sqlite3_step(statement) {
            case SQLITE_ROW: return read(statement)
            case SQLITE_DONE: return nil
            default: throw failure(db)
            }
        }
    }

    private static func int(_ db: OpaquePointer, _ sql: String, _ values: [Value]) throws -> Int64? {
        try row(db, sql, values) { sqlite3_column_int64($0, 0) }
    }
}
