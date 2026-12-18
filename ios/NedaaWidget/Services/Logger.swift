import Dispatch
import Foundation
import os.log

/// A logging utility for consistent logging across the application
enum LogLevel: String {
    case debug = "DEBUG"
    case info = "INFO"
    case warning = "WARNING"
    case error = "ERROR"
    case critical = "CRITICAL"
}

class Logger {
    private static let subsystem = "dev.nedaa.app"
    
    private static let fileName = "widget-diagnostics.log"
    private static let maxBytes = 16 * 1024
    private static let queue = DispatchQueue(label: "dev.nedaa.widget.diagnostics", qos: .utility)
    private static let pending = DispatchSemaphore(value: 64)
    private static let masks = [
        (#"[a-zA-Z][a-zA-Z0-9+.-]*://.*$"#, "<url>"),
        (#"(^|[\s(=:,\[>"'])(?:[a-zA-Z]:[\\/]|\\\\|\.\./|[~.]?/).*$"#, "$1<path>"),
        (#"\p{Nd}+(?:[.,\u066B]\p{Nd}+)*"#, "<num>")
    ]

    private static func clean(_ message: String) -> String {
        let input = String(message.prefix(1000))
            .replacingOccurrences(of: #"\s+"#, with: " ", options: .regularExpression)
            .trimmingCharacters(in: .whitespacesAndNewlines)
        let masked = masks.reduce(input) { text, mask in
            text.replacingOccurrences(of: mask.0, with: mask.1, options: .regularExpression)
        }
        return String(masked.replacingOccurrences(of: "\"", with: "'").prefix(200))
    }

    private static func enqueue(_ message: String, level: LogLevel, event: String) {
        // Bound the backlog when the extension produces rows faster than disk.
        guard pending.wait(timeout: .now()) == .success else { return }
        let millis = Int64(Date().timeIntervalSince1970 * 1000)
        queue.async {
            defer { pending.signal() }
            let levelName = level == .warning ? "WARN" : level.rawValue
            let line = Data("\(millis) [\(levelName)] \(event) message=\"\(clean(message))\"\n".utf8)
            try? append(line)
        }
    }

    private static func append(_ line: Data) throws {
        guard line.count <= maxBytes,
              let directory = FileManager.default.containerURL(forSecurityApplicationGroupIdentifier: AppGroup.id)
        else { return }
        let url = directory.appendingPathComponent(fileName)
        var rows = Data()
        do {
            let handle = try FileHandle(forReadingFrom: url)
            defer { try? handle.close() }
            let size = try handle.seekToEnd()
            let offset = size - min(size, UInt64(maxBytes))
            try handle.seek(toOffset: offset)
            rows = try handle.read(upToCount: maxBytes) ?? Data()
            if offset > 0 {
                rows = rows.firstIndex(of: 0x0A).map { Data(rows[rows.index(after: $0)...]) } ?? Data()
            }
        } catch let error as CocoaError
            where error.code == .fileReadNoSuchFile || error.code == .fileNoSuchFile {
            // The first row creates the file.
        }
        if rows.count + line.count > maxBytes {
            let overflow = rows.count + line.count - maxBytes
            let start = rows.index(rows.startIndex, offsetBy: overflow - 1)
            let newline = rows[start...].firstIndex(of: 0x0A)
            rows = newline.map { Data(rows[rows.index(after: $0)...]) } ?? Data()
        }
        rows.append(line)
        // Atomic replacement keeps readers on a complete generation.
        try rows.write(to: url, options: [.atomic, .completeFileProtectionUntilFirstUserAuthentication])
    }

    // OSLog categories
    private static let databaseLogger = OSLog(subsystem: subsystem, category: "Database")
    private static let prayerTimesLogger = OSLog(subsystem: subsystem, category: "PrayerTimes")
    private static let widgetLogger = OSLog(subsystem: subsystem, category: "Widget")
    
    /// Log a message with the specified level and category
    static func log(_ message: String, level: LogLevel, category: OSLog) {
        let logMessage = "[\(level.rawValue)] \(message)"
        
        switch level {
        case .debug:
            os_log("%{public}@", log: category, type: .debug, logMessage)
        case .info:
            os_log("%{public}@", log: category, type: .info, logMessage)
        case .warning:
            os_log("%{public}@", log: category, type: .default, logMessage)
        case .error:
            os_log("%{public}@", log: category, type: .error, logMessage)
        case .critical:
            os_log("%{public}@", log: category, type: .fault, logMessage)
        }
    }
    
    /// Log a database-related message
    static func database(_ message: String, level: LogLevel = .info) {
        log(message, level: level, category: databaseLogger)
        enqueue(message, level: level, event: "widgets.database")
    }
    
    /// Log a prayer times-related message
    static func prayerTimes(_ message: String, level: LogLevel = .info) {
        log(message, level: level, category: prayerTimesLogger)
        enqueue(message, level: level, event: "widgets.prayer_times")
    }
    
    /// Log a widget-related message
    static func widget(_ message: String, level: LogLevel = .info) {
        log(message, level: level, category: widgetLogger)
        enqueue(message, level: level, event: "widgets.timeline")
    }
}
