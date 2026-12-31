import Foundation

// Masks what a system message can carry about a person: addresses, file paths and numbers.
// The same rules as `cleanMessage` in src/utils/logEvent.ts.
enum MessageCleaner {
  private static let maxInput = 1000
  private static let maxOutput = 200

  // An address or a path masks the rest of the line, because file names can hold spaces.
  private static let masks: [(NSRegularExpression, String)] = [
    (#"(?i)[a-z][a-z0-9+.-]*://.*$"#, "<url>"),
    (#"(^|[\s(=:,\['"`>])[~.]?/.*$"#, "$1<path>"),
    (#"\p{Nd}+([.,\u066B]\p{Nd}+)*"#, "<num>"),
  ].compactMap { pattern, mask in
    (try? NSRegularExpression(pattern: pattern)).map { ($0, mask) }
  }

  static func clean(_ message: String) -> String {
    var out = message.prefix(maxInput).split(whereSeparator: \.isWhitespace).joined(separator: " ")
    for (regex, mask) in masks {
      out = regex.stringByReplacingMatches(
        in: out, range: NSRange(out.startIndex..., in: out), withTemplate: mask)
    }
    return String(out.replacingOccurrences(of: "\"", with: "'").prefix(maxOutput))
  }
}
