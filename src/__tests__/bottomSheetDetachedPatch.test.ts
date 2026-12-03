import { readFileSync } from "node:fs";
import { join } from "node:path";

import { z } from "zod";

import { REPO_ROOT } from "@/test-helpers/routeTree";

// Android hides gorhom's body at index -1 while a dialog is still on screen.
// The patch spares a detached body in every copy a bundler can resolve.

const PACKAGE = join(REPO_ROOT, "node_modules", "@gorhom", "bottom-sheet");
const SHEET_DIR = join("components", "bottomSheet");

const Manifest = z.object({
  main: z.string(),
  module: z.string(),
  "react-native": z.string(),
});

/** The folder each entry point loads from, with its files' extension. */
const BUILDS = [
  { entry: "main", dir: "lib/commonjs", ext: "js" },
  { entry: "module", dir: "lib/module", ext: "js" },
  { entry: "react-native", dir: "src", ext: "tsx" },
] as const;

const read = (dir: string, file: string) =>
  readFileSync(join(PACKAGE, dir, SHEET_DIR, file), "utf8");

// The body's opacity expression, as each build spells it.
const OPACITY = /opacity:\s*([^,]+?\?\s*\d\s*:\s*\d)\s*,/;
// The sheet tells the body whether it is detached.
const PASSES_DETACHED = /BottomSheetBody[^]{0,80}?detached[:=]\s*\{?detached/;

describe("the detached bottom sheet patch", () => {
  const manifest = Manifest.parse(JSON.parse(readFileSync(join(PACKAGE, "package.json"), "utf8")));

  it.each(BUILDS)("resolves $entry from $dir", ({ entry, dir }) => {
    expect(manifest[entry].startsWith(dir)).toBe(true);
  });

  // Runs the build's own expression, so a swapped branch fails too.
  const opacityIn = (dir: string, ext: string) => {
    const expression = read(dir, `BottomSheetBody.${ext}`).match(OPACITY)?.[1];
    if (!expression) throw new Error(`no opacity in ${dir}`);
    const run = new Function(
      "Platform",
      "_reactNative",
      "detached",
      "animatedIndex",
      `return (${expression});`
    );
    return (os: string, detached: boolean, index: number) => {
      const Platform = { OS: os };
      return run(Platform, { Platform }, detached, { get: () => index });
    };
  };

  it.each(BUILDS)("hides only an attached Android body at -1 in $dir", ({ dir, ext }) => {
    const opacity = opacityIn(dir, ext);
    expect(opacity("android", false, -1)).toBe(0);
    expect(opacity("android", true, -1)).toBe(1);
    expect(opacity("android", false, 0)).toBe(1);
    expect(opacity("ios", false, -1)).toBe(1);
  });

  it.each(BUILDS)("passes detached to the body in $dir", ({ dir, ext }) => {
    expect(read(dir, `BottomSheet.${ext}`)).toMatch(PASSES_DETACHED);
  });
});
