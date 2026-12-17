import { readFileSync } from "node:fs";
import { join } from "node:path";

import { REPO_ROOT } from "@/test-helpers/routeTree";

// The logger appends on every flush. A failed iOS append must reach JS as an error:
// the legacy FileHandle calls raise an Objective-C exception that JS cannot catch.

const SWIFT = join(REPO_ROOT, "node_modules", "expo-file-system", "ios", "FileSystemFile.swift");

const appendBody = () => {
  const swift = readFileSync(SWIFT, "utf8");
  const start = swift.indexOf("func writeAppending(");
  return start < 0 ? "" : swift.slice(start, swift.indexOf("func text()", start));
};

describe("the expo-file-system append patch", () => {
  it("seeks and writes with the throwing calls", () => {
    const body = appendBody();
    expect(body).toMatch(/try fileHandle\.seekToEnd\(\)/);
    expect(body).toMatch(/try fileHandle\.write\(contentsOf: data\)/);
  });

  it("closes the handle without the raising call", () => {
    expect(appendBody()).toMatch(/defer \{\s*try\? fileHandle\.close\(\)\s*\}/);
  });

  it.each([/seekToEndOfFile\(\)/, /fileHandle\.write\(data\)/, /closeFile\(\)/])(
    "does not call %s",
    (legacy) => {
      const body = appendBody();
      expect(body).not.toBe("");
      expect(body).not.toMatch(legacy);
    }
  );
});
