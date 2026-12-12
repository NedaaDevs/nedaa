import { readFileSync } from "node:fs";
import { join } from "node:path";

import { REPO_ROOT } from "@/test-helpers/routeTree";

const read = (...path: string[]) => readFileSync(join(REPO_ROOT, ...path), "utf8");

// The receivers ExpoWidgetsModule pins, keyed by widget type.
const nativeTypes = () => {
  const source = read(
    "modules/expo-widgets/android/src/main/java/expo/modules/widgets/ExpoWidgetsModule.kt"
  );
  const map = source.match(/widgetReceiverMap = mapOf\(([\s\S]*?)\n\s*\)/);
  if (!map) throw new Error("widgetReceiverMap not found");
  return [...map[1].matchAll(/"(\w+)" to /g)].map((m) => m[1]);
};

const listedTypes = () =>
  [...read("src/app/settings/widgets.tsx").matchAll(/type: "(\w+)"/g)].map((m) => m[1]);

describe("the widgets settings list", () => {
  test("offers each widget the picker shows, once, and nothing else", () => {
    const native = nativeTypes();
    expect(native.length).toBeGreaterThan(0);
    expect(listedTypes()).toEqual(native);
  });
});
