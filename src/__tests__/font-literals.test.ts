import { readFileSync } from "node:fs";
import { relative, sep } from "node:path";

import { REPO_ROOT, walkFiles } from "@/test-helpers/routeTree";

/**
 * A face name written into a component picks a script, not a weight, so Arabic
 * text under a Latin face falls to an OS substitute with no error.
 * `useFontFamily(weight)` resolves the face from the locale instead.
 */
const FACE_LITERAL = /["'](IBMPlexSans(?:Arabic)?-(?:Regular|Medium|SemiBold|Bold))["']/g;

/** The one file that names the faces. */
const ALLOWED = ["src/constants/Fonts.ts"];

/** Outside `src`, and it names faces for the theme. */
const THEME_CONFIG = "tamagui.config.ts";

const offenders = () =>
  [...walkFiles(`${REPO_ROOT}${sep}src`), `${REPO_ROOT}${sep}${THEME_CONFIG}`]
    .filter((path) => /\.tsx?$/.test(path) && !path.split(sep).includes("__tests__"))
    .map((path) => ({
      file: relative(REPO_ROOT, path).split(sep).join("/"),
      source: readFileSync(path, "utf8"),
    }))
    .filter(({ file }) => !ALLOWED.includes(file))
    .flatMap(({ file, source }) =>
      [...source.matchAll(FACE_LITERAL)].map((m) => `${file}: ${m[1]}`)
    );

describe("font face literals", () => {
  it("scans the tree", () => {
    const scanned = walkFiles(`${REPO_ROOT}${sep}src`).filter((p) => /\.tsx?$/.test(p));

    expect(scanned.length).toBeGreaterThan(200);
  });

  it("names a face only where the fonts are wired", () => {
    expect(offenders()).toEqual([]);
  });
});
