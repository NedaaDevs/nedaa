import SQLite3
import Foundation
import UIKit

class AlarmDatabase {
    static let shared = AlarmDatabase()
    private let appGroupId = "group.dev.nedaa.app"
    private let dbPath = "alarm_state.db"
    private let queue = DispatchQueue(label: "dev.nedaa.app.alarmdb", qos: .userInitiated)

    private init() {
        createTablesIfNeeded()
    }

    // MARK: - DB Lifecycle

    private func getDBPath() -> String? {
        guard let directory = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: appGroupId) else {
            return nil
        }
        return directory.appendingPathComponent(dbPath).path
    }

    /// Opens a connection attached to `time` before its first statement, so
    /// the PRAGMA waits on another connection's lock as every statement does.
    private func openDB(
        attachingTo time: AppGroupBackgroundTime,
        lockWait: AppGroupBackgroundTime.LockWait
    ) -> OpaquePointer? {
        guard let path = getDBPath() else { return nil }
        var db: OpaquePointer?
        guard sqlite3_open(path, &db) == SQLITE_OK, let db else {
            sqlite3_close(db)
            return nil
        }
        time.attach(db, lockWait: lockWait)
        sqlite3_exec(db, "PRAGMA journal_mode=WAL", nil, nil, nil)
        return db
    }

    private func createTablesIfNeeded() {
        // Runs once per process: a schema refused for want of time would fail
        // every later write in it.
        withConnection((), use: .schema) { db in

            let alarmsSql = """
                CREATE TABLE IF NOT EXISTS alarms (
                    id TEXT PRIMARY KEY,
                    alarm_type TEXT NOT NULL,
                    title TEXT NOT NULL,
                    trigger_time REAL NOT NULL,
                    completed INTEGER DEFAULT 0,
                    is_backup INTEGER DEFAULT 0,
                    created_at REAL NOT NULL
                )
            """
            var errMsg: UnsafeMutablePointer<CChar>?

            if sqlite3_exec(db, alarmsSql, nil, nil, &errMsg) != SQLITE_OK, let err = errMsg {
                PersistentLog.shared.alarm("DB table 'alarms' creation failed: \(String(cString: err))")
                sqlite3_free(err)
            }

            let pendingSql = """
                CREATE TABLE IF NOT EXISTS pending_challenge (
                    id INTEGER PRIMARY KEY CHECK (id = 1),
                    alarm_id TEXT NOT NULL,
                    alarm_type TEXT NOT NULL,
                    title TEXT NOT NULL,
                    timestamp REAL NOT NULL
                )
            """
            if sqlite3_exec(db, pendingSql, nil, nil, &errMsg) != SQLITE_OK, let err = errMsg {
                PersistentLog.shared.alarm("DB table 'pending_challenge' creation failed: \(String(cString: err))")
                sqlite3_free(err)
            }

            let bypassSql = """
                CREATE TABLE IF NOT EXISTS bypass_state (
                    id INTEGER PRIMARY KEY CHECK (id = 1),
                    alarm_id TEXT NOT NULL,
                    alarm_type TEXT NOT NULL,
                    title TEXT NOT NULL,
                    activated_at REAL NOT NULL
                )
            """
            if sqlite3_exec(db, bypassSql, nil, nil, &errMsg) != SQLITE_OK, let err = errMsg {
                PersistentLog.shared.alarm("DB table 'bypass_state' creation failed: \(String(cString: err))")
                sqlite3_free(err)
            }

        }
    }

    // MARK: - Query Helpers

    /// What a connection does, which decides how it waits on a lock and
    /// whether it runs without background time.
    private enum ConnectionUse {
        /// Waits the whole 5 s and runs without background time: a read
        /// that returns no rows reads as "no alarm" or "not completed".
        case read
        /// Gives up its lock wait as time expires, and does not run without
        /// background time: its caller sees what a failed write returns.
        case write
        /// A write that runs without background time all the same.
        case schema
    }

    /// Runs `body` on `queue` with its own connection, under background time,
    /// so the app is not suspended mid-statement with the file locked.
    /// Returns `fallback` when the database cannot be opened, or for a write
    /// while iOS grants no background time.
    private func withConnection<T>(
        _ fallback: T,
        use: ConnectionUse,
        _ body: (OpaquePointer) -> T
    ) -> T {
        queue.sync {
            let time = AppGroupBackgroundTime.shared
            time.acquire()
            defer { time.release() }
            if use == .write, !time.hasTime {
                PersistentLog.shared.alarm("DB write skipped: no background time")
                return fallback
            }
            let lockWait: AppGroupBackgroundTime.LockWait = use == .read ? .full : .cutOnExpiry
            guard let db = openDB(attachingTo: time, lockWait: lockWait) else { return fallback }
            defer { time.close(db) }
            return body(db)
        }
    }

    private let SQLITE_TRANSIENT = unsafeBitCast(-1, to: sqlite3_destructor_type.self)

    @discardableResult
    private func execute(_ sql: String, bind: ((OpaquePointer) -> Void)? = nil) -> Bool {
        withConnection(false, use: .write) { db in
            var stmt: OpaquePointer?
            guard sqlite3_prepare_v2(db, sql, -1, &stmt, nil) == SQLITE_OK else { return false }
            defer { sqlite3_finalize(stmt) }
            bind?(stmt!)
            let result = sqlite3_step(stmt)
            if result != SQLITE_DONE && result != SQLITE_ROW {
                let errMsg = String(cString: sqlite3_errmsg(db))
                PersistentLog.shared.alarm("DB execute error (\(result)): \(errMsg)")
                return false
            }
            return true
        }
    }

    private func query<T>(_ sql: String, bind: ((OpaquePointer) -> Void)? = nil, extract: (OpaquePointer) -> T) -> [T] {
        withConnection([], use: .read) { db in
            var stmt: OpaquePointer?
            guard sqlite3_prepare_v2(db, sql, -1, &stmt, nil) == SQLITE_OK else { return [] }
            defer { sqlite3_finalize(stmt) }
            bind?(stmt!)
            var results: [T] = []
            while sqlite3_step(stmt) == SQLITE_ROW {
                results.append(extract(stmt!))
            }
            return results
        }
    }

    private func querySingle<T>(_ sql: String, bind: ((OpaquePointer) -> Void)? = nil, extract: (OpaquePointer) -> T) -> T? {
        withConnection(nil, use: .read) { db in
            var stmt: OpaquePointer?
            guard sqlite3_prepare_v2(db, sql, -1, &stmt, nil) == SQLITE_OK else { return nil }
            defer { sqlite3_finalize(stmt) }
            bind?(stmt!)
            if sqlite3_step(stmt) == SQLITE_ROW {
                return extract(stmt!)
            }
            return nil
        }
    }

    @discardableResult
    private func execRaw(_ sql: String) -> Bool {
        withConnection(false, use: .write) { db in
            let rc = sqlite3_exec(db, sql, nil, nil, nil)
            if rc != SQLITE_OK {
                let message = String(cString: sqlite3_errmsg(db))
                PersistentLog.shared.alarm("DB exec error (\(rc)): \(message)")
            }
            return rc == SQLITE_OK
        }
    }

    // MARK: - Alarms

    @discardableResult
    func saveAlarm(id: String, alarmType: String, title: String, triggerTime: Double, isBackup: Bool = false) -> Bool {
        let sql = """
            INSERT OR REPLACE INTO alarms
            (id, alarm_type, title, trigger_time, completed, is_backup, created_at)
            VALUES (?, ?, ?, ?, 0, ?, ?)
        """
        let saved = execute(sql) { [SQLITE_TRANSIENT] stmt in
            sqlite3_bind_text(stmt, 1, id, -1, SQLITE_TRANSIENT)
            sqlite3_bind_text(stmt, 2, alarmType, -1, SQLITE_TRANSIENT)
            sqlite3_bind_text(stmt, 3, title, -1, SQLITE_TRANSIENT)
            sqlite3_bind_double(stmt, 4, triggerTime)
            sqlite3_bind_int(stmt, 5, isBackup ? 1 : 0)
            sqlite3_bind_double(stmt, 6, Date().timeIntervalSince1970 * 1000)
        }
        PersistentLog.shared.alarm(saved
            ? "DB: Saved alarm \(id.prefix(8)) isBackup=\(isBackup)"
            : "DB: saving alarm \(id.prefix(8)) failed")
        return saved
    }

    func getAlarm(id: String) -> (alarmType: String, title: String, triggerTime: Double, completed: Bool)? {
        querySingle(
            "SELECT alarm_type, title, trigger_time, completed FROM alarms WHERE id = ?",
            bind: { [SQLITE_TRANSIENT] stmt in
                sqlite3_bind_text(stmt, 1, id, -1, SQLITE_TRANSIENT)
            },
            extract: { stmt in
                (
                    String(cString: sqlite3_column_text(stmt, 0)),
                    String(cString: sqlite3_column_text(stmt, 1)),
                    sqlite3_column_double(stmt, 2),
                    sqlite3_column_int(stmt, 3) == 1
                )
            }
        )
    }

    func getAllAlarmIds() -> [String] {
        query("SELECT id FROM alarms WHERE is_backup = 0") { stmt in
            String(cString: sqlite3_column_text(stmt, 0))
        }
    }

    func getBackupAlarmIds() -> [String] {
        query("SELECT id FROM alarms WHERE is_backup = 1") { stmt in
            String(cString: sqlite3_column_text(stmt, 0))
        }
    }

    @discardableResult
    func markCompleted(id: String) -> Bool {
        let marked = execute("UPDATE alarms SET completed = 1 WHERE id = ?") { [SQLITE_TRANSIENT] stmt in
            sqlite3_bind_text(stmt, 1, id, -1, SQLITE_TRANSIENT)
        }
        PersistentLog.shared.alarm(marked
            ? "DB: Marked completed \(id.prefix(8))"
            : "DB: marking \(id.prefix(8)) completed failed")
        return marked
    }

    func isCompleted(id: String) -> Bool {
        guard let alarm = getAlarm(id: id) else { return false }
        return alarm.completed
    }

    func getCompletedAlarmIds() -> [String] {
        query("SELECT id FROM alarms WHERE completed = 1 AND is_backup = 0") { stmt in
            String(cString: sqlite3_column_text(stmt, 0))
        }
    }

    func clearCompleted(id: String) {
        execute("UPDATE alarms SET completed = 0 WHERE id = ?") { [SQLITE_TRANSIENT] stmt in
            sqlite3_bind_text(stmt, 1, id, -1, SQLITE_TRANSIENT)
        }
    }

    /// Deletes the pending challenge naming `id` when it is stale. Run before
    /// that alarm's row goes: with the row gone, the challenge reads open.
    static let deleteStaleChallengeSql = """
        DELETE FROM pending_challenge WHERE alarm_id = ? AND NOT EXISTS (\(openPendingChallengeSql))
        """

    /// Deletes an alarm row, and a stale challenge naming it, at once. An open
    /// challenge stays: it still guards its alarm's ring.
    @discardableResult
    func deleteAlarm(id: String) -> Bool {
        let deleted = inTransaction("deleting alarm") { db in
            step(db, Self.deleteStaleChallengeSql, id)
                && step(db, "DELETE FROM alarms WHERE id = ?", id)
        }
        if deleted { PersistentLog.shared.alarm("DB: Deleted alarm \(id.prefix(8))") }
        return deleted
    }

    /// Runs one statement that takes `id`, or NULL, as its only parameter.
    private func step(_ db: OpaquePointer, _ sql: String, _ id: String?) -> Bool {
        var stmt: OpaquePointer?
        defer { sqlite3_finalize(stmt) }
        guard sqlite3_prepare_v2(db, sql, -1, &stmt, nil) == SQLITE_OK else { return false }
        if let id {
            sqlite3_bind_text(stmt, 1, id, -1, SQLITE_TRANSIENT)
        } else {
            sqlite3_bind_null(stmt, 1)
        }
        return sqlite3_step(stmt) == SQLITE_DONE
    }

    /// Runs `body` in one write transaction; rolls back when it fails.
    private func inTransaction(_ what: String, _ body: (OpaquePointer) -> Bool) -> Bool {
        withConnection(false, use: .write) { db in
            guard sqlite3_exec(db, "BEGIN IMMEDIATE", nil, nil, nil) == SQLITE_OK else {
                let message = String(cString: sqlite3_errmsg(db))
                PersistentLog.shared.alarm("DB: \(what) failed: \(message)")
                return false
            }
            guard body(db), sqlite3_exec(db, "COMMIT", nil, nil, nil) == SQLITE_OK else {
                let message = String(cString: sqlite3_errmsg(db))
                // Fails harmlessly when SQLite already rolled back.
                sqlite3_exec(db, "ROLLBACK", nil, nil, nil)
                PersistentLog.shared.alarm("DB: \(what) failed: \(message)")
                return false
            }
            return true
        }
    }

    func deleteAllBackups() {
        if execRaw("DELETE FROM alarms WHERE is_backup = 1") {
            PersistentLog.shared.alarm("DB: Deleted all backup alarms")
        }
    }

    /// Every alarm row and the pending challenge. Together, so a challenge is
    /// never left naming an alarm that is gone.
    static let deleteAllAlarmsSql = """
        DELETE FROM pending_challenge; DELETE FROM alarms
        """

    func deleteAllAlarms() {
        let deleted = inTransaction("deleting all alarms") { db in
            sqlite3_exec(db, Self.deleteAllAlarmsSql, nil, nil, nil) == SQLITE_OK
        }
        if deleted { PersistentLog.shared.alarm("DB: Deleted all alarms") }
    }

    // MARK: - Pending Challenge

    @discardableResult
    func setPendingChallenge(alarmId: String, alarmType: String, title: String) -> Bool {
        // Fire time, so the JS stale check sees the alarm's real age.
        let now = Date().timeIntervalSince1970
        let firedAt = getAlarm(id: alarmId).map { min($0.triggerTime / 1000, now) } ?? now
        let sql = """
            INSERT OR REPLACE INTO pending_challenge (id, alarm_id, alarm_type, title, timestamp)
            VALUES (1, ?, ?, ?, ?)
        """
        let set = execute(sql) { [SQLITE_TRANSIENT] stmt in
            sqlite3_bind_text(stmt, 1, alarmId, -1, SQLITE_TRANSIENT)
            sqlite3_bind_text(stmt, 2, alarmType, -1, SQLITE_TRANSIENT)
            sqlite3_bind_text(stmt, 3, title, -1, SQLITE_TRANSIENT)
            sqlite3_bind_double(stmt, 4, firedAt)
        }
        if set {
            PersistentLog.shared.alarm("DB: Set pending challenge \(alarmId.prefix(8))")
        } else {
            PersistentLog.shared.alarm("DB: setting pending challenge \(alarmId.prefix(8)) failed")
        }
        return set
    }

    /// The pending challenge every reader sees. A row whose alarm is completed
    /// is stale and blocks nothing: a failed clear can leave one behind, and
    /// the ring sites record a new challenge only when this reads none.
    static let openPendingChallengeSql = """
        SELECT p.alarm_id, p.alarm_type, p.title, p.timestamp FROM pending_challenge p
        WHERE p.id = 1 AND NOT EXISTS (
            SELECT 1 FROM alarms a WHERE a.id = p.alarm_id AND a.completed = 1
        )
        """

    func getPendingChallenge() -> [String: Any]? {
        querySingle(
            Self.openPendingChallengeSql,
            extract: { stmt in
                [
                    "alarmId": String(cString: sqlite3_column_text(stmt, 0)),
                    "alarmType": String(cString: sqlite3_column_text(stmt, 1)),
                    "title": String(cString: sqlite3_column_text(stmt, 2)),
                    "timestamp": sqlite3_column_double(stmt, 3)
                ] as [String: Any]
            }
        )
    }

    /// The challenge row a clear acts on: any row when the owner is NULL,
    /// else only the owner's. Another alarm's row, recorded once the owner
    /// read completed, stays with its alarm untouched.
    static let completePendingAlarmSql = """
        UPDATE alarms SET completed = 1 WHERE id = (
            SELECT alarm_id FROM pending_challenge WHERE id = 1 AND (?1 IS NULL OR alarm_id = ?1)
        )
        """
    static let deletePendingChallengeSql = """
        DELETE FROM pending_challenge WHERE id = 1 AND (?1 IS NULL OR alarm_id = ?1)
        """

    /// Marks the challenge's alarm completed and clears the challenge in one
    /// transaction: one statement can fail alone (busy, I/O), so without
    /// it the clear could land while the mark did not.
    @discardableResult
    func clearPendingChallenge(ownerId: String? = nil) -> Bool {
        var deleted: Int32 = 0
        let cleared = inTransaction("clearing pending challenge") { db in
            guard step(db, Self.completePendingAlarmSql, ownerId),
                  step(db, Self.deletePendingChallengeSql, ownerId) else { return false }
            deleted = sqlite3_changes(db)
            return true
        }
        let owner = ownerId.map { " for \($0.prefix(8))" } ?? ""
        if cleared, deleted > 0 {
            PersistentLog.shared.alarm("DB: Cleared pending challenge\(owner)")
        } else if cleared {
            PersistentLog.shared.alarm("DB: No pending challenge to clear\(owner)")
        }
        return cleared
    }

    // MARK: - Scheduling

    func getNextAlarmTime() -> Date? {
        querySingle(
            "SELECT MIN(trigger_time) FROM alarms WHERE completed = 0 AND is_backup = 0",
            extract: { stmt in
                guard sqlite3_column_type(stmt, 0) != SQLITE_NULL else { return nil }
                let timestamp = sqlite3_column_double(stmt, 0)
                return Date(timeIntervalSince1970: timestamp / 1000.0)
            }
        ) ?? nil
    }

    func hasAlarms() -> Bool {
        return !getAllAlarmIds().isEmpty
    }

    // MARK: - Completed

    @discardableResult
    func clearAllCompleted() -> Bool {
        let now = Date().timeIntervalSince1970 * 1000
        let cleared = execute("UPDATE alarms SET completed = 0 WHERE trigger_time > ? AND is_backup = 0") { stmt in
            sqlite3_bind_double(stmt, 1, now)
        }
        if cleared {
            PersistentLog.shared.alarm("DB: Cleared completed statuses for future non-backup alarms")
        } else {
            PersistentLog.shared.alarm("DB: clearing completed statuses failed")
        }
        return cleared
    }

    func getCompletedCount() -> Int {
        querySingle("SELECT COUNT(*) FROM alarms WHERE completed = 1") { stmt in
            Int(sqlite3_column_int(stmt, 0))
        } ?? 0
    }

    // MARK: - Bypass State

    /// Re-arming the same alarm keeps its first activation time, so the
    /// 30-minute staleness rule counts from the first dismissal.
    @discardableResult
    func setBypassState(alarmId: String, alarmType: String, title: String) -> Bool {
        let sql = """
            INSERT INTO bypass_state (id, alarm_id, alarm_type, title, activated_at)
            VALUES (1, ?, ?, ?, ?)
            ON CONFLICT(id) DO UPDATE SET
                activated_at = CASE WHEN bypass_state.alarm_id = excluded.alarm_id
                    THEN bypass_state.activated_at ELSE excluded.activated_at END,
                alarm_id = excluded.alarm_id,
                alarm_type = excluded.alarm_type,
                title = excluded.title
        """
        let set = execute(sql) { [SQLITE_TRANSIENT] stmt in
            sqlite3_bind_text(stmt, 1, alarmId, -1, SQLITE_TRANSIENT)
            sqlite3_bind_text(stmt, 2, alarmType, -1, SQLITE_TRANSIENT)
            sqlite3_bind_text(stmt, 3, title, -1, SQLITE_TRANSIENT)
            sqlite3_bind_double(stmt, 4, Date().timeIntervalSince1970)
        }
        if set {
            PersistentLog.shared.alarm("DB: Set bypass state \(alarmId.prefix(8))")
        } else {
            PersistentLog.shared.alarm("DB: setting bypass state \(alarmId.prefix(8)) failed")
        }
        return set
    }

    func getBypassState() -> (alarmId: String, alarmType: String, title: String, activatedAt: Double)? {
        querySingle(
            "SELECT alarm_id, alarm_type, title, activated_at FROM bypass_state WHERE id = 1",
            extract: { stmt in
                (
                    String(cString: sqlite3_column_text(stmt, 0)),
                    String(cString: sqlite3_column_text(stmt, 1)),
                    String(cString: sqlite3_column_text(stmt, 2)),
                    sqlite3_column_double(stmt, 3)
                )
            }
        )
    }

    @discardableResult
    func clearBypassState() -> Bool {
        let cleared = execRaw("DELETE FROM bypass_state")
        if cleared {
            PersistentLog.shared.alarm("DB: Cleared bypass state")
        } else {
            PersistentLog.shared.alarm("DB: clearing bypass state failed")
        }
        return cleared
    }

    // MARK: - Debug lock hold

    private let debugHoldQueue = DispatchQueue(label: "dev.nedaa.app.alarmdb.debughold", qos: .utility)
    /// Same bound as the JS side; a huge finite value traps in DispatchTime.
    private static let debugHoldMaxSeconds: Double = 600

    private struct DebugHold {
        let db: OpaquePointer
        let time: AppGroupBackgroundTime
        let generation: Int
        let completion: (_ error: String?, _ cutShort: Bool) -> Void
    }

    /// Read and written on `debugHoldQueue` only.
    private var debugHold: DebugHold?
    private var debugHoldGeneration = 0

    /// Holds a write lock on its own connection for `seconds`, then rolls back.
    /// Runs off `queue`; other alarm DB writes fail once the busy timeout ends.
    /// When background time runs out first, or iOS grants none, it rolls back
    /// early (`cutShort`), so the app is never suspended with the lock held.
    func debugHoldWriteLock(
        seconds: Double,
        completion: @escaping (_ error: String?, _ cutShort: Bool) -> Void
    ) {
        let maxSeconds = Self.debugHoldMaxSeconds
        guard seconds.isFinite, seconds > 0, seconds <= maxSeconds else {
            completion("seconds must be above 0 and at most \(Int(maxSeconds))", false)
            return
        }
        debugHoldQueue.async { [self] in
            // A second BEGIN would wait out the busy timeout on this queue,
            // which delays the first hold's ROLLBACK.
            guard debugHold == nil else {
                completion("a lock hold is already running", false)
                return
            }
            let generation = debugHoldGeneration + 1
            debugHoldGeneration = generation
            let time = AppGroupBackgroundTime(name: "AlarmDatabase.debugHold") { [self] in
                // Expiry waits on main; the release runs on this queue.
                debugHoldQueue.async { [self] in
                    releaseDebugHold(generation: generation, cutShort: true)
                }
            }
            // A new instance is never expiring, so this acquire is not refused.
            time.acquire(waited: true)
            guard let db = openDB(attachingTo: time, lockWait: .cutOnExpiry) else {
                time.release(waited: true)
                completion("could not open \(dbPath)", false)
                return
            }
            // Without background time the lock is never taken.
            guard time.hasTime else {
                time.close(db)
                time.release(waited: true)
                completion(nil, true)
                return
            }
            let begin = sqlite3_exec(db, "BEGIN IMMEDIATE", nil, nil, nil)
            guard begin == SQLITE_OK else {
                let message = String(cString: sqlite3_errmsg(db))
                time.close(db)
                time.release(waited: true)
                completion("BEGIN IMMEDIATE failed (\(begin)): \(message)", false)
                return
            }
            debugHold = DebugHold(db: db, time: time, generation: generation, completion: completion)
            // Time may have run out while BEGIN waited.
            guard time.hasTime else {
                releaseDebugHold(generation: generation, cutShort: true)
                return
            }
            // asyncAfter parks no thread while the lock is held.
            debugHoldQueue.asyncAfter(deadline: .now() + seconds) { [self] in
                releaseDebugHold(generation: generation, cutShort: false)
            }
        }
    }

    /// Rolls hold `generation` back, if it still runs, and reports it.
    /// Runs on `debugHoldQueue`.
    private func releaseDebugHold(generation: Int, cutShort: Bool) {
        guard let hold = debugHold, hold.generation == generation else { return }
        debugHold = nil
        let rollback = sqlite3_exec(hold.db, "ROLLBACK", nil, nil, nil)
        if rollback != SQLITE_OK {
            PersistentLog.shared.alarm("DB: debug hold ROLLBACK failed (\(rollback))")
        }
        hold.time.close(hold.db)
        hold.time.release(waited: true)
        hold.completion(nil, cutShort)
    }
}

/// Background time while an App Group database is in use. iOS kills an app
/// suspended while it holds a lock on a file in the App Group (0xdead10cc).
/// One task covers every user: it begins with the first and ends with the
/// last. As time runs out, `onExpire` asks waited users (JS, the debug hold)
/// to stop, and expiry waits up to a second for every user, then ends the
/// task. Native statements are not interrupted: an interrupted read returns
/// what an empty table does, and the alarm path would act on that as "no
/// alarm". Only a write's wait on another connection's lock is cut short,
/// as the 5 s wait already ends one; reads wait the whole 5 s.
// `@unchecked Sendable`: every mutable field is guarded by `condition`.
final class AppGroupBackgroundTime: @unchecked Sendable {
    static let shared = AppGroupBackgroundTime(name: "AppGroupDatabase")

    /// Runs as time runs out while a waited user holds the task.
    private var onExpire: (() -> Void)?

    private let name: String
    private let condition = NSCondition()
    private var users = 0
    private var waitedUsers = 0
    private var taskId = UIBackgroundTaskIdentifier.invalid
    private var beginning = false
    /// Names the current task; an expiry of an older one does nothing.
    private var task = 0
    /// True from the expiry until its task ends. A waited user joining then
    /// would miss `onExpire`, so `acquire` refuses it; others are waited for.
    private var expiring = false
    private var connections = Set<OpaquePointer>()

    /// How a connection waits on another connection's lock: up to
    /// `busyRetries` sleeps of `busySleepMs`, 5 s in all.
    enum LockWait {
        /// Gives up at once while time is expiring: the statement fails with
        /// SQLITE_BUSY rather than hold its locks past the end of the task.
        case cutOnExpiry
        /// Waits the whole 5 s, for a read whose caller acts on no rows.
        case full
    }

    private static let busyRetries: Int32 = 500
    private static let busySleepMs: Int32 = 10

    init(name: String, onExpire: (() -> Void)? = nil) {
        self.name = name
        self.onExpire = onExpire
    }

    func setOnExpire(_ handler: @escaping () -> Void) {
        condition.lock()
        onExpire = handler
        condition.unlock()
    }

    /// False while iOS grants no background time. A user's `acquire` returns
    /// only once any begin it joined has settled.
    var hasTime: Bool {
        condition.lock()
        defer { condition.unlock() }
        return taskId != .invalid
    }

    /// `waited`: expiry calls `onExpire` and waits for this user's release.
    /// False, with nothing held, for a waited user while the task expires.
    @discardableResult
    func acquire(waited: Bool = false) -> Bool {
        condition.lock()
        guard !(waited && expiring) else {
            condition.unlock()
            return false
        }
        users += 1
        if waited { waitedUsers += 1 }
        let start = taskId == .invalid && !beginning
        if start {
            beginning = true
            task += 1
        }
        let current = task
        guard start else {
            // A begin in progress decides whether this user has time too.
            while beginning, task == current { condition.wait() }
            condition.unlock()
            return true
        }
        condition.unlock()
        // Not under the lock: iOS may run the handler before begin returns.
        let id = UIApplication.shared.beginBackgroundTask(withName: name) { [weak self] in
            self?.expire(current)
        }
        condition.lock()
        beginning = false
        // An expiry or the last release since begin moved `task` on.
        let keep = task == current && users > 0
        if keep { taskId = id }
        condition.broadcast()
        condition.unlock()
        if !keep, id != .invalid { UIApplication.shared.endBackgroundTask(id) }
        return true
    }

    func release(waited: Bool = false) {
        condition.lock()
        users -= 1
        if waited { waitedUsers -= 1 }
        var id = UIBackgroundTaskIdentifier.invalid
        if users == 0 {
            id = taskId
            taskId = .invalid
            task += 1
            expiring = false
        }
        condition.broadcast()
        condition.unlock()
        if id != .invalid { UIApplication.shared.endBackgroundTask(id) }
    }

    private var isExpiring: Bool {
        condition.lock()
        defer { condition.unlock() }
        return expiring
    }

    /// Tracks `db` until `close` and sets how it waits on another
    /// connection's lock, in place of a busy timeout.
    func attach(_ db: OpaquePointer, lockWait: LockWait) {
        condition.lock()
        connections.insert(db)
        condition.unlock()
        switch lockWait {
        case .full:
            sqlite3_busy_handler(db, { _, count in
                guard count < AppGroupBackgroundTime.busyRetries else { return 0 }
                sqlite3_sleep(AppGroupBackgroundTime.busySleepMs)
                return 1
            }, nil)
        case .cutOnExpiry:
            // Unretained: a statement runs only while its user holds `self`.
            let context = Unmanaged.passUnretained(self).toOpaque()
            sqlite3_busy_handler(db, { context, count in
                guard let context else { return 0 }
                let time = Unmanaged<AppGroupBackgroundTime>.fromOpaque(context)
                    .takeUnretainedValue()
                guard count < AppGroupBackgroundTime.busyRetries, !time.isExpiring else {
                    return 0
                }
                sqlite3_sleep(AppGroupBackgroundTime.busySleepMs)
                return 1
            }, context)
        }
    }

    /// Closes `db` and wakes an expiry waiting for it. A connection whose
    /// close fails is not waited for: nothing would close it later. The close
    /// runs outside `condition`, which the busy handler takes.
    func close(_ db: OpaquePointer) {
        condition.lock()
        connections.remove(db)
        condition.unlock()
        let result = sqlite3_close(db)
        condition.lock()
        condition.broadcast()
        condition.unlock()
        if result != SQLITE_OK {
            PersistentLog.shared.alarm("DB close failed (\(result)), connection left open")
        }
    }

    private func expire(_ ending: Int) {
        condition.lock()
        guard task == ending else {
            condition.unlock()
            return
        }
        expiring = true
        let open = (connections.count, waitedUsers)
        let handler = waitedUsers > 0 ? onExpire : nil
        condition.unlock()
        PersistentLog.shared.alarm(
            "\(name): time expiring with \(open.0) connection(s), \(open.1) waited user(s)"
        )
        handler?()

        condition.lock()
        // No task to end: iOS ran this during `begin`, whose own user waits
        // for it to return, so a wait would only stall it. `acquire` ends the
        // id, as `task` moved on.
        guard taskId != .invalid else {
            if task == ending {
                task += 1
                expiring = false
            }
            condition.broadcast()
            condition.unlock()
            return
        }
        // Every user, also one opening a connection it has not attached yet.
        let deadline = Date().addingTimeInterval(1)
        while task == ending, users > 0, condition.wait(until: deadline) {}
        var id = UIBackgroundTaskIdentifier.invalid
        let late = task == ending ? (users, connections.count, waitedUsers) : (0, 0, 0)
        if task == ending {
            id = taskId
            taskId = .invalid
            task += 1
            expiring = false
        }
        condition.unlock()
        if late.0 > 0 {
            PersistentLog.shared.alarm(
                "\(name): time ran out with \(late.0) user(s), "
                    + "\(late.1) connection(s), \(late.2) waited user(s)"
            )
        }
        if id != .invalid { UIApplication.shared.endBackgroundTask(id) }
    }
}

/// Background time that JS begins and ends by id around its App Group work.
/// JS users are waited users of the shared task.
enum BackgroundWorkRegistry {
    private static let lock = NSLock()
    // Read and written under `lock` only.
    nonisolated(unsafe) private static var nextId = 0
    nonisolated(unsafe) private static var ids = Set<Int>()

    /// The id `begin` returns while the shared task is expiring. JS reads it
    /// as `BACKGROUND_WORK_REFUSED`; ids start at 1.
    static let refused = 0

    static func begin(name: String) -> Int {
        guard AppGroupBackgroundTime.shared.acquire(waited: true) else {
            PersistentLog.shared.alarm("\(name): refused, background time is expiring")
            return refused
        }
        lock.lock()
        defer { lock.unlock() }
        nextId += 1
        ids.insert(nextId)
        return nextId
    }

    static func end(id: Int) {
        lock.lock()
        let known = ids.remove(id) != nil
        lock.unlock()
        if known { AppGroupBackgroundTime.shared.release(waited: true) }
    }

    /// Ends every id; a JS reload drops the ids it began.
    static func endAll() {
        lock.lock()
        let count = ids.count
        ids.removeAll()
        lock.unlock()
        for _ in 0..<count { AppGroupBackgroundTime.shared.release(waited: true) }
    }
}
