import Foundation
import SQLite3

// The shared Qada record table on real SQLite: qada-record <table.json>.

var failures = 0
func fail(_ message: String) {
    failures += 1
    print("FAIL \(message)")
}

// The table's step and result words, as the JS test names them.
enum Step: String {
    case record, recordElsewhere, undo, undoElsewhere, deleteBatch, editBatch, addDays, loseBatch, loseTotals
}
enum Outcome: String { case recorded, none, undone, stale, deleted, edited, added, lost }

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

/// The app's own write, from the table's state after it: the app's rule runs in
/// JS against the same table, so this program only takes on its result.
func applyAppWrite(_ db: OpaquePointer, _ step: [String: Any], stamp: String) {
    if let fasts = step["fasts"] as? [Int] {
        exec(db, "UPDATE qada_fasts SET total_missed = \(fasts[0]), total_completed = \(fasts[1]), updated_at = '\(stamp)' WHERE id = 1;")
    }
    for row in step["rows"] as? [[Any]] ?? [] {
        let id = row[0] as? Int ?? -1, count = row[1] as? Int ?? -1
        let type = row[2] as? String ?? "", status = row[3] as? String ?? ""
        if query(db, "SELECT id FROM qada_history WHERE id = \(id);").isEmpty {
            exec(db, "INSERT INTO qada_history (id, count, type, status, created_at, updated_at) VALUES (\(id), \(count), '\(type)', '\(status)', '\(stamp)', '\(stamp)');")
        } else {
            exec(db, "UPDATE qada_history SET updated_at = '\(stamp)' WHERE id = \(id) AND (count != \(count) OR status != '\(status)');")
            exec(db, "UPDATE qada_history SET count = \(count), status = '\(status)' WHERE id = \(id);")
        }
    }
}

/// Stamps are the seed's or a step's, exactly; seeded notes and years stay.
func checkStamps(_ db: OpaquePointer, _ name: String, seeds: [[Any]], stamps: [String]) {
    for row in query(db, "SELECT id, created_at, updated_at, IFNULL(notes, 'null'), IFNULL(ramadan_year, 'null') FROM qada_history;") {
        let seed = seeds.first { "\($0[0])" == row[0] }
        let allowed = Set(stamps + [seed.flatMap { $0[4] as? String }].compactMap { $0 })
        if !allowed.contains(row[1]) || !allowed.contains(row[2]) { fail("\(name): row \(row[0]) stamped \(row[1]) \(row[2])") }
        let kept = [seed.map { describe($0.count > 5 ? $0[5] : nil) } ?? "null", seed.map { describe($0.count > 6 ? $0[6] : nil) } ?? "null"]
        if [row[3], row[4]] != kept { fail("\(name): row \(row[0]) notes \(row[3]) year \(row[4])") }
    }
}

// One widget step on an existing database file, opened as the widget opens it:
// qada-record --step <db> record | undo <completionId> <batchId>. Prints the outcome.
if CommandLine.arguments.count > 3, CommandLine.arguments[1] == "--step" {
    let args = Array(CommandLine.arguments.dropFirst(2))
    var handle: OpaquePointer?
    guard sqlite3_open_v2(args[0], &handle, SQLITE_OPEN_READWRITE, nil) == SQLITE_OK, let db = handle else {
        print("failed open")
        exit(2)
    }
    sqlite3_busy_timeout(db, 2000)
    var said = "failed step"
    do {
        switch args[1] {
        case "record":
            said = try QadaRecordRule.record(db, now: Date()).map { "recorded \($0.completionId) \($0.batchId)" } ?? "none"
        case "undo" where args.count > 3:
            let day = QadaRecordedDay(completionId: Int64(args[2]) ?? -1, batchId: Int64(args[3]) ?? -1, at: Date())
            said = try QadaRecordRule.undo(db, day, now: Date()) ? "undone" : "stale"
        default:
            break
        }
    } catch {
        said = "failed \(error)"
    }
    sqlite3_close(db)
    print(said)
    exit(0)
}

let path = CommandLine.arguments.dropFirst().first ?? ""
guard let data = FileManager.default.contents(atPath: path),
      let table = try? JSONSerialization.jsonObject(with: data) as? [String: Any],
      let cases = table["cases"] as? [[String: Any]] else {
    print("FAIL: cannot read \(path)")
    exit(1)
}

let stamps = table["stamps"] as? [String] ?? []
let reader = ISO8601DateFormatter()
reader.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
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
    let seeds = testCase["rows"] as? [[Any]] ?? []
    for row in seeds {
        let notes = row.count > 5 ? "'\(row[5])'" : "NULL", year = row.count > 6 ? "\(row[6])" : "NULL"
        exec(db, "INSERT INTO qada_history (id, count, type, status, notes, ramadan_year, created_at, updated_at) VALUES (\(row[0]), \(row[1]), '\(row[2])', '\(row[3])', \(notes), \(year), '\(row[4])', '\(row[4])');")
    }

    var last: QadaRecordedDay?
    for (index, step) in (testCase["steps"] as? [[String: Any]] ?? []).enumerated() {
        guard let kind = Step(rawValue: step["do"] as? String ?? "") else { fail("\(name): unknown step"); break }
        guard index < stamps.count, let now = reader.date(from: stamps[index]) else { fail("\(name): no stamp"); break }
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
                let could = try QadaRecordRule.canUndo(db, last)
                let undone = try QadaRecordRule.undo(db, last, now: now)
                if could != undone { fail("\(name): canUndo said \(could)") }
                outcome = undone ? .undone : .stale
            case .deleteBatch, .editBatch, .addDays:
                applyAppWrite(db, step, stamp: stamps[index])
                outcome = Outcome(rawValue: step["result"] as? String ?? "") ?? .none
            case .loseBatch:
                exec(db, "DELETE FROM qada_history WHERE id = \(step["id"] as? Int ?? -1);")
                outcome = .lost
            case .loseTotals:
                exec(db, "DELETE FROM qada_fasts;")
                outcome = .lost
            }
        } catch {
            fail("\(name): \(kind) threw \(error)")
            continue
        }
        if outcome.rawValue != step["result"] as? String { fail("\(name): \(kind) gave \(outcome)") }
        if state(db) != expected(step) { fail("\(name): after \(kind)\n  got  \(state(db))\n  want \(expected(step))") }
        if sqlite3_get_autocommit(db) == 0 { fail("\(name): a transaction was left open") }
        checkStamps(db, name, seeds: seeds, stamps: Array(stamps.prefix(index + 1)))
    }
}
print("ran \(cases.count) cases")
try? FileManager.default.removeItem(atPath: file)

if let window = table["undoWindow"] as? [String: Any], let rows = window["cases"] as? [[String: Any]] {
    if QadaRecordRule.undoWindow != Double(window["minutes"] as? Int ?? 0) * 60 { fail("undo window length") }
    let now = Date(timeIntervalSince1970: 1_797_000_000)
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

if let settle = table["settle"] as? [String: Any], let rows = settle["cases"] as? [[String: Any]] {
    if QadaRecordRule.settleTime != settle["seconds"] as? Double { fail("settle time length") }
    let now = Date(timeIntervalSince1970: 1_797_000_000)
    for row in rows {
        let after = row["afterSeconds"] as? Double
        let day = after.map { QadaRecordedDay(completionId: 1, batchId: 1, at: now.addingTimeInterval(-$0)) }
        if QadaRecordRule.settled(day, at: now) != (row["counts"] as? Bool) { fail("settle at \(String(describing: after))") }
    }
} else {
    fail("no settle table")
}

print(failures == 0 ? "all passed" : "\(failures) failed")
exit(failures == 0 ? 0 : 1)
