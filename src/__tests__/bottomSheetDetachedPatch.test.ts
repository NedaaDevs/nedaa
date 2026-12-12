import { BUILDS, readBuild, readManifest } from "@/test-helpers/bottomSheetBuilds";

// Android hides gorhom's body at index -1 while a dialog is still on screen.
// The patch spares a detached body in every copy a bundler can resolve.

const read = (dir: string, file: string) => readBuild(dir, `bottomSheet/${file}`);

// The body's opacity expression, as each build spells it.
const OPACITY = /opacity:\s*([^,]+?\?\s*\d\s*:\s*\d)\s*,/;
// The sheet tells the body whether it is detached.
const PASSES_DETACHED = /BottomSheetBody[^]{0,80}?detached[:=]\s*\{?detached/;

describe("the detached bottom sheet patch", () => {
  const manifest = readManifest();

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
