// The Controls' custom symbols, outlined from the glyphs they copy.
// Run on macOS: xcrun swift scripts/widget-control-symbols.swift

import AppKit
import CoreGraphics
import Foundation

/// One symbol: its asset name and the file its glyph is drawn from.
struct Source {
    let name: String
    let file: String
}

let sources = [
    Source(name: "control.qibla", file: "node_modules/lucide-react-native/dist/cjs/icons/compass.js"),
    Source(name: "control.athkar", file: "ios/NedaaWidget/Assets.xcassets/glyph.book.imageset/glyph.book.svg"),
    Source(name: "control.prayer-times", file: "ios/NedaaWidget/Assets.xcassets/glyph.asr.imageset/glyph.asr.svg"),
]

/// The glyph family's stroke on its 24 box.
let familyStroke: CGFloat = 1.7
/// Template units per glyph unit; the 24 box spans about the cap height.
let scale: CGFloat = 3.9
/// The Regular-M baseline and cap line of the symbol template.
let baselineM: CGFloat = 1126
let caplineM: CGFloat = 1055.54
let leftM: CGFloat = 1300

/// One drawn part: path data or a circle, and its own stroke width.
struct Part {
    var kind: String
    var data: String
    var strokeWidth: CGFloat?
    /// A translucent part is a second tone, which a one-layer symbol leaves out.
    var translucent = false

    /// The part as the jest drift check reads it.
    var key: String {
        let width = strokeWidth.map { " @\(format($0))" } ?? ""
        let tone = translucent ? " translucent" : ""
        return "\(kind) \(data)\(width)\(tone)"
    }
}

func format(_ value: CGFloat) -> String {
    let rounded = (value * 1000).rounded() / 1000
    return rounded == rounded.rounded() ? String(Int(rounded)) : String(Double(rounded))
}

func attribute(_ name: String, in tag: String) -> String? {
    let pattern = "\\b\(name)=\"([^\"]*)\""
    guard let range = tag.range(of: pattern, options: .regularExpression) else { return nil }
    return String(tag[range]).components(separatedBy: "\"")[1]
}

/// The parts of an SVG file or of a lucide icon module.
func parts(of text: String, file: String) -> [Part] {
    var result: [Part] = []
    if file.hasSuffix(".svg") {
        let tags = text.components(separatedBy: "<").dropFirst().map { "<" + $0 }
        for tag in tags {
            let width = attribute("stroke-width", in: tag).flatMap { Double($0) }.map { CGFloat($0) }
            let translucent = attribute("stroke-opacity", in: tag).map { $0 != "1" } ?? false
            if tag.hasPrefix("<path"), let d = attribute("d", in: tag) {
                result.append(Part(kind: "path", data: d, strokeWidth: width, translucent: translucent))
            } else if tag.hasPrefix("<circle"), let cx = attribute("cx", in: tag),
                      let cy = attribute("cy", in: tag), let r = attribute("r", in: tag) {
                result.append(Part(kind: "circle", data: "\(cx) \(cy) \(r)", strokeWidth: width, translucent: translucent))
            }
        }
    } else {
        let entry = try! NSRegularExpression(pattern: "\"(circle|path)\",\\s*\\{[^}]*\\}")
        let matches = entry.matches(in: text, range: NSRange(text.startIndex..., in: text))
        for match in matches {
            let entry = String(text[Range(match.range, in: text)!].dropFirst())
            func value(_ key: String) -> String? {
                guard let range = entry.range(of: "\(key): \"[^\"]*\"", options: .regularExpression) else { return nil }
                return String(entry[range]).components(separatedBy: "\"")[1]
            }
            if entry.hasPrefix("path"), let d = value("d") {
                result.append(Part(kind: "path", data: d))
            } else if entry.hasPrefix("circle"), let cx = value("cx"), let cy = value("cy"), let r = value("r") {
                result.append(Part(kind: "circle", data: "\(cx) \(cy) \(r)"))
            }
        }
    }
    return result
}

/// SVG path data as a CGPath: M L H V C A Z, absolute and relative.
func path(_ d: String) -> CGMutablePath {
    var tokens: [String] = []
    var number = ""
    func flush() { if !number.isEmpty { tokens.append(number); number = "" } }
    for ch in d {
        if ch.isLetter && ch != "e" {
            flush(); tokens.append(String(ch))
        } else if ch == "-" && !(number.last == "e") {
            flush(); number = "-"
        } else if ch == "." && number.contains(".") {
            flush(); number = "."
        } else if ch == " " || ch == "," {
            flush()
        } else {
            number.append(ch)
        }
    }
    flush()

    let p = CGMutablePath()
    var i = 0
    var command = ""
    var current = CGPoint.zero
    var start = CGPoint.zero
    func next() -> CGFloat { defer { i += 1 }; return CGFloat(Double(tokens[i])!) }
    while i < tokens.count {
        if Double(tokens[i]) == nil { command = tokens[i]; i += 1 }
        let relative = command == command.lowercased()
        let base = relative ? current : .zero
        switch command.uppercased() {
        case "M":
            current = CGPoint(x: base.x + next(), y: base.y + next())
            start = current
            p.move(to: current)
            command = relative ? "l" : "L"
        case "L":
            current = CGPoint(x: base.x + next(), y: base.y + next())
            p.addLine(to: current)
        case "H":
            current = CGPoint(x: (relative ? current.x : 0) + next(), y: current.y)
            p.addLine(to: current)
        case "V":
            current = CGPoint(x: current.x, y: (relative ? current.y : 0) + next())
            p.addLine(to: current)
        case "C":
            let c1 = CGPoint(x: base.x + next(), y: base.y + next())
            let c2 = CGPoint(x: base.x + next(), y: base.y + next())
            current = CGPoint(x: base.x + next(), y: base.y + next())
            p.addCurve(to: current, control1: c1, control2: c2)
        case "A":
            let r = next(); _ = next(); _ = next()
            let large = next() != 0
            let sweep = next() != 0
            let end = CGPoint(x: base.x + next(), y: base.y + next())
            addArc(p, from: current, to: end, radius: r, large: large, sweep: sweep)
            current = end
        case "Z":
            p.closeSubpath()
            current = start
        default:
            fatalError("unsupported path command \(command)")
        }
    }
    return p
}

/// A circular SVG arc, from its end points to its centre (SVG 1.1, F.6.5).
func addArc(_ p: CGMutablePath, from a: CGPoint, to b: CGPoint, radius: CGFloat, large: Bool, sweep: Bool) {
    let mid = CGPoint(x: (a.x - b.x) / 2, y: (a.y - b.y) / 2)
    var r = radius
    let half = mid.x * mid.x + mid.y * mid.y
    if half > r * r { r = sqrt(half) }
    let factor = sqrt(max(0, (r * r - half) / half)) * (large == sweep ? -1 : 1)
    let centre = CGPoint(x: factor * mid.y + (a.x + b.x) / 2, y: -factor * mid.x + (a.y + b.y) / 2)
    let startAngle = atan2(a.y - centre.y, a.x - centre.x)
    var delta = atan2(b.y - centre.y, b.x - centre.x) - startAngle
    if sweep && delta < 0 { delta += 2 * .pi }
    if !sweep && delta > 0 { delta -= 2 * .pi }
    p.addRelativeArc(center: centre, radius: r, startAngle: startAngle, delta: delta)
}

/// The glyph's strokes as one filled outline on the template's Regular-M row.
func outline(_ parts: [Part]) -> CGPath {
    var shape = CGMutablePath() as CGPath
    for part in parts where !part.translucent {
        let stroke: CGPath
        if part.kind == "circle" {
            let v = part.data.split(separator: " ").map { CGFloat(Double($0)!) }
            stroke = CGPath(ellipseIn: CGRect(x: v[0] - v[2], y: v[1] - v[2], width: 2 * v[2], height: 2 * v[2]), transform: nil)
        } else {
            stroke = path(part.data)
        }
        let width = part.strokeWidth ?? familyStroke
        let filled = stroke.copy(strokingWithWidth: width, lineCap: .round, lineJoin: .round, miterLimit: 10)
        shape = shape.isEmpty ? filled.normalized() : shape.union(filled)
    }
    let top = (baselineM + caplineM) / 2 - 12 * scale
    var place = CGAffineTransform(translationX: leftM, y: top).scaledBy(x: scale, y: scale)
    return shape.copy(using: &place)!
}

func svgData(_ shape: CGPath) -> String {
    var d: [String] = []
    func pt(_ p: CGPoint) -> String { "\(format(p.x)) \(format(p.y))" }
    shape.applyWithBlock { element in
        let e = element.pointee
        switch e.type {
        case .moveToPoint: d.append("M\(pt(e.points[0]))")
        case .addLineToPoint: d.append("L\(pt(e.points[0]))")
        case .addQuadCurveToPoint: d.append("Q\(pt(e.points[0])) \(pt(e.points[1]))")
        case .addCurveToPoint: d.append("C\(pt(e.points[0])) \(pt(e.points[1])) \(pt(e.points[2]))")
        case .closeSubpath: d.append("Z")
        @unknown default: break
        }
    }
    return d.joined(separator: " ")
}

func template(_ source: Source, parts: [Part], shape: CGPath) -> String {
    let guide = "style=\"fill:none;stroke:#27AAE1;opacity:1;stroke-width:0.5;\""
    let line = { (id: String, y: CGFloat) in
        "<line id=\"\(id)\" \(guide) x1=\"263\" x2=\"3036\" y1=\"\(format(y))\" y2=\"\(format(y))\"/>"
    }
    let margin = { (id: String, x: CGFloat) in
        "<line id=\"\(id)\" \(guide) x1=\"\(format(x))\" x2=\"\(format(x))\" y1=\"1030.79\" y2=\"1150.12\"/>"
    }
    let keys = parts.map(\.key).joined(separator: " | ")
        .replacingOccurrences(of: "&", with: "&amp;").replacingOccurrences(of: "<", with: "&lt;")
    return """
    <?xml version="1.0" encoding="UTF-8"?>
    <!-- Written by scripts/widget-control-symbols.swift; edit the source glyph, then run it again. -->
    <svg version="1.1" xmlns="http://www.w3.org/2000/svg" width="3300" height="2200">
     <g id="Notes">
      <text id="template-version" x="3036" y="1933">Template v.3.0</text>
      <text id="source" x="263" y="1973">\(source.file)</text>
      <text id="source-parts" x="263" y="2013">\(keys)</text>
     </g>
     <g id="Guides">
      \(line("Baseline-S", 696))
      \(line("Capline-S", 625.541))
      \(line("Baseline-M", baselineM))
      \(line("Capline-M", caplineM))
      \(line("Baseline-L", 1556))
      \(line("Capline-L", 1485.54))
      \(margin("left-margin-Regular-M", leftM))
      \(margin("right-margin-Regular-M", leftM + 24 * scale))
     </g>
     <g id="Symbols">
      <g id="Regular-M">
       <path d="\(svgData(shape))"/>
      </g>
     </g>
    </svg>

    """
}

let root = FileManager.default.currentDirectoryPath
let catalog = "\(root)/ios/NedaaWidget/Assets.xcassets"
for source in sources {
    let text = try String(contentsOfFile: "\(root)/\(source.file)", encoding: .utf8)
    let glyphParts = parts(of: text, file: source.file)
    precondition(!glyphParts.isEmpty, "no parts in \(source.file)")
    let folder = "\(catalog)/\(source.name).symbolset"
    try FileManager.default.createDirectory(atPath: folder, withIntermediateDirectories: true)
    try template(source, parts: glyphParts, shape: outline(glyphParts))
        .write(toFile: "\(folder)/\(source.name).svg", atomically: true, encoding: .utf8)
    let contents = """
    {
      "info": {
        "author": "xcode",
        "version": 1
      },
      "symbols": [
        {
          "filename": "\(source.name).svg",
          "idiom": "universal"
        }
      ]
    }

    """
    try contents.write(toFile: "\(folder)/Contents.json", atomically: true, encoding: .utf8)
    print("wrote \(source.name).symbolset from \(source.file)")
}

/// Pixels the symbol inks at 48 pt, at the given weight and scale.
func ink(_ image: NSImage, weight: NSFont.Weight, scale: NSImage.SymbolScale) -> Int {
    let config = NSImage.SymbolConfiguration(pointSize: 24, weight: weight, scale: scale)
    let sized = image.withSymbolConfiguration(config) ?? image
    let rep = NSBitmapImageRep(
        bitmapDataPlanes: nil, pixelsWide: 64, pixelsHigh: 64, bitsPerSample: 8,
        samplesPerPixel: 4, hasAlpha: true, isPlanar: false, colorSpaceName: .deviceRGB,
        bytesPerRow: 0, bitsPerPixel: 0)!
    NSGraphicsContext.saveGraphicsState()
    NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
    sized.draw(in: NSRect(x: 8, y: 8, width: 48, height: 48))
    NSGraphicsContext.restoreGraphicsState()
    var count = 0
    for x in 0..<64 { for y in 0..<64 where (rep.colorAt(x: x, y: y)?.alphaComponent ?? 0) > 0.1 {
        count += 1
    } }
    return count
}

/// Runs a tool and fails the script when it fails.
func run(_ arguments: [String]) {
    let process = Process()
    process.executableURL = URL(fileURLWithPath: "/usr/bin/xcrun")
    process.arguments = arguments
    process.standardOutput = FileHandle.nullDevice
    try! process.run()
    process.waitUntilExit()
    precondition(process.terminationStatus == 0, "failed: \(arguments.joined(separator: " "))")
}

// Compiles the written sets with actool and checks each draws as a symbol.
let scratch = FileManager.default.temporaryDirectory
    .appendingPathComponent("widget-control-symbols-\(UUID().uuidString)")
let checkCatalog = scratch.appendingPathComponent("Check.xcassets").path
let resources = scratch.appendingPathComponent("Check.bundle/Contents/Resources").path
try FileManager.default.createDirectory(atPath: checkCatalog, withIntermediateDirectories: true)
try FileManager.default.createDirectory(atPath: resources, withIntermediateDirectories: true)
for source in sources {
    try FileManager.default.copyItem(
        atPath: "\(catalog)/\(source.name).symbolset",
        toPath: "\(checkCatalog)/\(source.name).symbolset")
}
run(["actool", checkCatalog, "--compile", resources, "--platform", "macosx",
     "--minimum-deployment-target", "14.0",
     "--output-partial-info-plist", scratch.appendingPathComponent("partial.plist").path])
let plist: [String: String] = ["CFBundleIdentifier": "check.symbols", "CFBundlePackageType": "BNDL"]
(plist as NSDictionary).write(
    to: scratch.appendingPathComponent("Check.bundle/Contents/Info.plist"), atomically: true)
let bundle = Bundle(path: scratch.appendingPathComponent("Check.bundle").path)!
for source in sources {
    guard let image = NSImage(symbolName: source.name, bundle: bundle, variableValue: 1) else {
        fatalError("\(source.name) does not load as a symbol")
    }
    for weight in [NSFont.Weight.regular, .semibold] {
        for scale in [NSImage.SymbolScale.small, .medium, .large] {
            let drawn = ink(image, weight: weight, scale: scale)
            precondition(drawn > 200, "\(source.name) draws \(drawn) px at \(weight) \(scale)")
        }
    }
    print("checked \(source.name) draws as a symbol")
}
try? FileManager.default.removeItem(at: scratch)
