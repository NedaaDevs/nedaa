import { parseSessions, pruneByAge, pruneGlobalBySize } from "@/utils/logBundle";

// A log file as an update leaves it: a session whose lines hold only a time and whose
// marker has no OS, followed by a session whose lines hold their date.
const OLD =
  `=== session 2026-12-10 09:00 · v2.9.0 (400) ===\n` +
  `09:00:01.000 [INFO] Old: started\n` +
  `09:00:02.000 [ERROR] Old: failed\n`;
const NEW =
  `=== session 2026-12-16 09:00 · v3.0.0 (512) · iOS 26.1 ===\n` +
  `2026-12-16 09:00:01.000 [INFO] New: started\n` +
  `2026-12-16 09:00:02.000 [ERROR] New: failed\n`;
const MIXED = OLD + NEW;
const NOW = new Date("2026-12-17T10:00:00Z");
const bytes = (text: string) => new TextEncoder().encode(text).length;

describe("reading a file that holds both line shapes", () => {
  it("finds the marker that names an OS and the one that does not", () => {
    const spans = parseSessions(MIXED);

    expect(spans.map((span) => span.date.toISOString().slice(0, 10))).toEqual([
      "2026-12-10",
      "2026-12-16",
    ]);
    expect(spans.map((span) => span.markerStart)).toEqual([0, OLD.length]);
  });

  it("drops a stale session and keeps a recent one, whichever shape each is", () => {
    expect(pruneByAge(MIXED, NOW, 5)).toBe(NEW);
    expect(pruneByAge(OLD + NEW + OLD, NOW, 5)).toBe(NEW + OLD);
  });

  it("keeps the most recent session when every one is stale", () => {
    expect(pruneByAge(MIXED, new Date("2027-06-01T00:00:00Z"), 30)).toBe(NEW);
  });

  it("leaves the file alone while nothing is stale", () => {
    expect(pruneByAge(MIXED, NOW, 30)).toBe(MIXED);
  });

  it("drops sessions by size, oldest first, whichever shape each is", () => {
    const files = [
      { domain: "old", text: OLD },
      { domain: "new", text: NEW },
    ];

    // A cap too small for either session alone: both must be found before both can go.
    const out = pruneGlobalBySize(files, bytes(OLD) + 10);

    expect(out).toEqual([
      { domain: "old", text: "" },
      { domain: "new", text: "" },
    ]);
  });
});
