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

// The body stays visible when detached, and the sheet tells it so.
const SPARES_DETACHED =
  /Platform\.OS === 'android'\s*&&\s*!detached\s*&&\s*animatedIndex\.get\(\) === -1/;
const PASSES_DETACHED = /BottomSheetBody[^]{0,80}?detached[:=]\s*\{?detached/;

describe("the detached bottom sheet patch", () => {
  const manifest = Manifest.parse(JSON.parse(readFileSync(join(PACKAGE, "package.json"), "utf8")));

  it.each(BUILDS)("resolves $entry from $dir", ({ entry, dir }) => {
    expect(manifest[entry].startsWith(dir)).toBe(true);
  });

  it.each(BUILDS)("spares a detached body in $dir", ({ dir, ext }) => {
    expect(read(dir, `BottomSheetBody.${ext}`)).toMatch(SPARES_DETACHED);
  });

  it.each(BUILDS)("passes detached to the body in $dir", ({ dir, ext }) => {
    expect(read(dir, `BottomSheet.${ext}`)).toMatch(PASSES_DETACHED);
  });
});
