import Foundation
import SQLite3

// The shared Qada record table on real SQLite: qada-record <table.json>.

var failures = 0
func fail(_ message: String) {
    failures += 1
    print("FAIL \(message)")
}

// The table's step and result words, as the JS test names them.
enum Step: String { case record, recordElsewhere, undo, undoElsewhere, deleteBatch }
enum Outcome: String { case recorded, none, undone, stale, deleted }

// The app's schema (src/services/qada-db.ts initializeDB).
let schema = """
CREATE TABLE qada_fasts (id INTEGER PRIMARY KEY AUTOINCREMENT, total_missed INTEGER NOT NULL DEFAULT 0,
  total_completed INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
CREATE TABLE qada_history (id INTEGER PRIMARY KEY AUTOINCREMENT, count INTEGER NOT NULL,
  type TEXT NOT NULL CHECK(type IN ('completed', 'added', 'removed')),
  status TEXT NOT NULL DEFAULT 'pending' CHECK(status IN ('pending', 'completed', 'deleted')),
  notes TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, ramadan_year INTEGER);
"""

func exec(_ db: OpaquePointer, _ sql: String) {
    if sqlite3_exec(db, sql, nil, nil, nil) != SQLITE_OK {
        fail("sql: \(String(cString: sqlite3_errmsg(db))) in \(sql)")
    }
}

func query(_ db: OpaquePointer, _ sql: String) -> [[String]] {
    var statement: OpaquePointer?
    sqlite3_prepare_v2(db, sql, -1, &statement, nil)
    defer { sqlite3_finalize(statement) }
    var rows: [[String]] = []
    while sqlite3_step(statement) == SQLITE_ROW {
        rows.append((0..<sqlite3_column_count(statement)).map { String(cString: sqlite3_column_text(statement, $0)) })
    }
    return rows
}

func describe(_ value: Any?) -> String {
    guard let value, !(value is NSNull) else { return "null" }
    if let list = value as? [Any] { return "[" + list.map { describe($0) }.joined(separator: ",") + "]" }
    return "\(value)"
}

func state(_ db: OpaquePointer) -> String {
    let fasts = query(db, "SELECT total_missed, total_completed FROM qada_fasts WHERE id = 1;").first
    let rows = query(db, "SELECT id, count, type, status FROM qada_history ORDER BY id;")
    return "fasts=\(fasts.map { "[\($0.joined(separator: ","))]" } ?? "null") rows=\(rows.map { "[\($0.joined(separator: ","))]" }.joined(separator: ","))"
}

func expected(_ step: [String: Any]) -> String {
    let rows = (step["rows"] as? [[Any]] ?? []).map { "[\($0.map { describe($0) }.joined(separator: ","))]" }
    return "fasts=\(describe(step["fasts"])) rows=\(rows.joined(separator: ","))"
}

/// The app's delete of an open batch (`QadaDB.deleteEntryWithUndo`).
func deleteBatch(_ db: OpaquePointer, _ id: Int) -> Outcome {
    guard let count = query(db, "SELECT count FROM qada_history WHERE id = \(id) AND type = 'added' AND status = 'pending';").first?.first else { return .none }
    exec(db, "UPDATE qada_history SET status = 'deleted' WHERE id = \(id);")
    exec(db, "UPDATE qada_fasts SET total_missed = MAX(0, total_missed - \(count)) WHERE id = 1;")
    return .deleted
}

let path = CommandLine.arguments.dropFirst().first ?? ""
guard let data = FileManager.default.contents(atPath: path),
      let table = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
      let cases = table["cases"] as? [[String: Any]] else {
    print("FAIL: cannot read \(path)")
    exit(1)
}

let now = Date(timeIntervalSince1970: 1_797_000_000)
let file = FileManager.default.temporaryDirectory.appendingPathComponent("qada-record-\(getpid()).db").path

for testCase in cases {
    let name = testCase["name"] as? String ?? "?"
    try? FileManager.default.removeItem(atPath: file)
    var handle: OpaquePointer?
    guard sqlite3_open(file, &handle) == SQLITE_OK, let db = handle else { fail("\(name): open"); continue }
    defer { sqlite3_close(db) }
    exec(db, "PRAGMA journal_mode = WAL;")
    exec(db, schema)
    if let fasts = testCase["fasts"] as? [Int] {
        exec(db, "INSERT INTO qada_fasts VALUES (1, \(fasts[0]), \(fasts[1]), 'x', 'x');")
    }
    for row in testCase["rows"] as? [[Any]] ?? [] {
        exec(db, "INSERT INTO qada_history (id, count, type, status, created_at, updated_at) VALUES (\(row[0]), \(row[1]), '\(row[2])', '\(row[3])', '\(row[4])', '\(row[4])');")
    }

    var last: QadaRecordedDay?
    for step in testCase["steps"] as? [[String: Any]] ?? [] {
        guard let kind = Step(rawValue: step["do"] as? String ?? "") else { fail("\(name): unknown step"); break }
        let outcome: Outcome
        do {
            switch kind {
            case .record:
                let could = try QadaRecordRule.canRecord(db)
                let day = try QadaRecordRule.record(db, now: now)
                if let day { last = day }
                if could != (day != nil) { fail("\(name): canRecord said \(could)") }
                outcome = day == nil ? .none : .recorded
            case .recordElsewhere:
                outcome = try QadaRecordRule.record(db, now: now) == nil ? .none : .recorded
            case .undo, .undoElsewhere:
                guard let last else { fail("\(name): undo before a record"); continue }
                outcome = try QadaRecordRule.undo(db, last, now: now) ? .undone : .stale
            case .deleteBatch:
                outcome = deleteBatch(db, step["id"] as? Int ?? -1)
            }
        } catch {
            fail("\(name): \(kind) threw \(error)")
            continue
        }
        if outcome.rawValue != step["result"] as? String { fail("\(name): \(kind) gave \(outcome)") }
        if state(db) != expected(step) { fail("\(name): after \(kind)\n  got  \(state(db))\n  want \(expected(step))") }
        if sqlite3_get_autocommit(db) == 0 { fail("\(name): a transaction was left open") }
    }
}
try? FileManager.default.removeItem(atPath: file)

if let window = table["undoWindow"] as? [String: Any], let rows = window["cases"] as? [[String: Any]] {
    if QadaRecordRule.undoWindow != Double(window["minutes"] as? Int ?? 0) * 60 { fail("undo window length") }
    let day = QadaRecordedDay(completionId: 1, batchId: 1, at: now)
    for row in rows {
        let after = row["afterSeconds"] as? Double ?? 0
        if QadaRecordRule.undoOffered(day, at: now.addingTimeInterval(after)) != (row["offered"] as? Bool) {
            fail("undo window at \(after) s")
        }
    }
} else {
    fail("no undo window table")
}

print(failures == 0 ? "all passed" : "\(failures) failed")
exit(failures == 0 ? 0 : 1)
