import Foundation
import SQLite3

/// A day the widget recorded: its ledger row, the batch it came off, and when.
struct QadaRecordedDay: Codable, Equatable {
    let completionId: Int64
    let batchId: Int64
    let at: Date
}

/// Records and undoes one Qada day with the app's rule and SQL (`qada-db.ts`).
/// Each write is one immediate transaction: the app sees all of it or none.
enum QadaRecordRule {
    static let undoWindow: TimeInterval = 10 * 60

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

    /// Whether a record would write: an open batch with a day, and totals.
    static func canRecord(_ db: OpaquePointer) throws -> Bool {
        guard let batch = try oldestOpenBatch(db), batch.count >= 1 else { return false }
        return try totals(db) != nil
    }

    /// Whether the day is still the newest, the only one Undo may reverse.
    static func isNewest(_ db: OpaquePointer, _ day: QadaRecordedDay) throws -> Bool {
        try newestCompletionId(db) == day.completionId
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

    /// Returns the day to its batch while it is the newest; false if not.
    static func undo(_ db: OpaquePointer, _ day: QadaRecordedDay, now: Date) throws -> Bool {
        try immediateIf(db) {
            guard try newestCompletionId(db) == day.completionId,
                  let days = try int(db, "SELECT count FROM \(history) WHERE id = ? AND type = ?;",
                                     [.int(day.completionId), .text(completed)]),
                  let sums = try totals(db) else { return false }
            let stamp = iso(now)
            try run(db, "DELETE FROM \(history) WHERE id = ? AND type = ?;",
                    [.int(day.completionId), .text(completed)])
            guard sqlite3_changes(db) == 1 else { throw Failure.sqlite("the day was not removed") }
            try returnDays(db, days, to: day.batchId, stamp: stamp)
            try setTotals(db, missed: sums.missed + days, completed: max(0, sums.completed - days), stamp: stamp)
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

    private static func newestCompletionId(_ db: OpaquePointer) throws -> Int64? {
        try int(db, "SELECT id FROM \(history) WHERE type = ? ORDER BY id DESC LIMIT 1;", [.text(completed)])
    }

    private static func setTotals(_ db: OpaquePointer, missed: Int64, completed: Int64, stamp: String) throws {
        try run(db, "UPDATE \(fasts) SET total_missed = ?, total_completed = ?, updated_at = ? WHERE id = 1;",
                [.int(missed), .int(completed), .text(stamp)])
    }

    /// Its batch if kept, else the oldest open, else the last finished, else new.
    private static func returnDays(_ db: OpaquePointer, _ days: Int64, to batchId: Int64, stamp: String) throws {
        let named = try row(db, "SELECT id, count, status FROM \(history) WHERE id = ? AND type = ? AND status != ?;",
                            [.int(batchId), .text(added), .text(deleted)]) {
            (sqlite3_column_int64($0, 0), sqlite3_column_int64($0, 1), String(cString: sqlite3_column_text($0, 2)))
        }
        if let named {
            let count = named.2 == pending ? named.1 + days : days
            try run(db, "UPDATE \(history) SET count = ?, status = ?, updated_at = ? WHERE id = ?;",
                    [.int(count), .text(pending), .text(stamp), .int(named.0)])
            return
        }
        if let open = try oldestOpenBatch(db) {
            try run(db, "UPDATE \(history) SET count = ?, updated_at = ? WHERE id = ?;",
                    [.int(open.count + days), .text(stamp), .int(open.id)])
            return
        }
        if let finished = try int(db, "SELECT id FROM \(history) WHERE type = ? AND status = ? ORDER BY updated_at DESC, id DESC LIMIT 1;",
                                  [.text(added), .text(completed)]) {
            try run(db, "UPDATE \(history) SET count = ?, status = ?, updated_at = ? WHERE id = ?;",
                    [.int(days), .text(pending), .text(stamp), .int(finished)])
            return
        }
        try run(db, "INSERT INTO \(history) (count, type, status, notes, created_at, updated_at) VALUES (?, ?, ?, NULL, ?, ?);",
                [.int(days), .text(added), .text(pending), .text(stamp), .text(stamp)])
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
