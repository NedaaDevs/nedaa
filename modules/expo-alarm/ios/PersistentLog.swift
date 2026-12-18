import Foundation

class PersistentLog {
    static let shared = PersistentLog()
    private let appGroupId = "group.dev.nedaa.app"
    private let fileName = "alarm_debug.log"
    private let maxLines = 500
    private let queue = DispatchQueue(label: "dev.nedaa.app.persistentlog")
    // Read back by a report in place of the file when the shared folder is missing.
    static let missingFolderLine = "[shared folder missing: no native alarm log kept]"
    // Read and set on `queue` only.
    private var hasReportedMissingFolder = false

    // Western digits and the Gregorian calendar whatever the phone's settings, so
    // every line carries one dated shape, year included, for a reader to sort.
    private static let timestampFormatter: DateFormatter = {
        let formatter = DateFormatter()
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.calendar = Calendar(identifier: .gregorian)
        formatter.dateFormat = "yyyy-MM-dd HH:mm:ss.SSS"
        return formatter
    }()

    private func getLogPath() -> URL? {
        guard let directory = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: appGroupId) else {
            return nil
        }
        return directory.appendingPathComponent(fileName)
    }

    /// The log's path; a missing shared folder goes to the system log once per process,
    /// since this file cannot hold it. Runs on `queue`.
    private func logPathReportingMissingFolder() -> URL? {
        if let path = getLogPath() { return path }
        if !hasReportedMissingFolder {
            hasReportedMissingFolder = true
            if #available(iOS 14.0, *) {
                NativeLogger.shared.alarmError("Shared folder missing: native alarm log not kept")
            }
        }
        return nil
    }

    /// `domain=<d> code=<n>` of an error, for a log line. Its localized description
    /// is left out: that is system text which can hold paths, file names and numbers.
    static func errorCode(_ error: Error) -> String {
        let nsError = error as NSError
        return "domain=\(nsError.domain) code=\(nsError.code)"
    }

    func write(_ category: String, _ message: String) {
        let timestamp = Self.timestampFormatter.string(from: Date())
        let line = "[\(timestamp)][\(category)] \(message)\n"

        queue.async { [self] in
            guard let path = logPathReportingMissingFolder() else { return }

            if FileManager.default.fileExists(atPath: path.path) {
                // The throwing API: the legacy write raises an uncatchable
                // exception on a full disk, which would abort the alarm path.
                if let handle = try? FileHandle(forWritingTo: path) {
                    defer { try? handle.close() }
                    if let data = line.data(using: .utf8) {
                        _ = try? handle.seekToEnd()
                        try? handle.write(contentsOf: data)
                    }
                }
            } else {
                try? line.write(to: path, atomically: true, encoding: .utf8)
            }

            trimIfNeeded()
        }
    }

    private func trimIfNeeded() {
        guard let path = getLogPath(),
              let content = try? String(contentsOf: path, encoding: .utf8) else { return }

        let lines = content.components(separatedBy: "\n")
        if lines.count > maxLines {
            let trimmed = lines.suffix(maxLines / 2).joined(separator: "\n")
            try? trimmed.write(to: path, atomically: true, encoding: .utf8)
        }
    }

    func read() -> String {
        return queue.sync {
            guard let path = getLogPath() else { return Self.missingFolderLine }
            return (try? String(contentsOf: path, encoding: .utf8)) ?? ""
        }
    }

    func clear() {
        queue.async { [self] in
            guard let path = getLogPath() else { return }
            try? FileManager.default.removeItem(at: path)
        }
    }

    func observer(_ msg: String) { write("OBS", msg) }
    func intent(_ msg: String) { write("INT", msg) }
    func audio(_ msg: String) { write("AUD", msg) }
    func alarm(_ msg: String) { write("ALM", msg) }
}
