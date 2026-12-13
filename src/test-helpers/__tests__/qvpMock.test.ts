import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";

import { ENGINE_LONG_PRESS_MS } from "@/constants/QuranEngine";
import { DECORATION, LAYER } from "@/test-helpers/qvpMock";

// The package's files, read as text: importing it pulls in its native view.
const packageRoot = dirname(require.resolve("@quran.ws/qvp-react-native/package.json"));
const packageFile = (path: string) => readFileSync(join(packageRoot, path), "utf8");

const source = packageFile("src/index.tsx");
// The iOS view's own long-press; the sheet's press must end before it.
const iosView = packageFile("ios/vendor/QvpKit/QvpPageView.swift");

// The first group of a pattern in a package file, or a failure naming both.
const match = (text: string, pattern: RegExp, file: string): string => {
  const found = pattern.exec(text)?.[1];
  if (found === undefined) throw new Error(`${pattern} no longer matches the engine's ${file}`);
  return found;
};

// The numbers of one `export const NAME = { ... } as const` in the source.
const engineConst = (name: string): Record<string, number> => {
  const body = match(
    source,
    new RegExp(`export const ${name} = \\{([^}]*)\\} as const`),
    "src/index.tsx"
  );
  return Object.fromEntries(
    body.split(",").map((pair) => {
      const [key, value] = pair.split(":").map((part) => part.trim());
      return [key, Number(value)];
    })
  );
};

describe("qvpMock", () => {
  it("keeps the engine's layers", () => {
    expect(LAYER).toEqual(engineConst("LAYER"));
  });

  it("keeps each decoration it names at the engine's number", () => {
    const engine = engineConst("DECORATION");
    for (const [key, value] of Object.entries(DECORATION)) {
      expect([key, engine[key]]).toEqual([key, value]);
    }
  });

  it("keeps the engine's own long-press duration", () => {
    const seconds = match(
      iosView,
      /public var longPressDuration: Double = ([\d.]+)/,
      "QvpPageView.swift"
    );
    expect(Number(seconds) * 1000).toBe(ENGINE_LONG_PRESS_MS);
  });
});
