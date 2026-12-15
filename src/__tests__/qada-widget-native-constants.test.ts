import { readFileSync } from "node:fs";
import { join } from "node:path";

import { appGroupId } from "@/constants/App";
import { REPO_ROOT } from "@/test-helpers/routeTree";

test("the Qada widget saves Undo in the same App Group and key the app clears", () => {
  const moduleSource = readFileSync(
    join(REPO_ROOT, "modules/expo-widget/ios/ExpoWidgetModule.swift"),
    "utf8"
  );
  const widgetSource = readFileSync(
    join(REPO_ROOT, "ios/NedaaWidget/Services/Database/QadaRecordService.swift"),
    "utf8"
  );
  const [, moduleGroup, moduleKey] =
    moduleSource.match(
      /Function\("reloadQadaWidgets"\)\s*\{\s*UserDefaults\(suiteName:\s*"([^"]+)"\)\?\.removeObject\(forKey:\s*"([^"]+)"\)/
    ) ?? [];
  const widgetGroup = widgetSource.match(/private static let appGroupId\s*=\s*"([^"]+)"/)?.[1];
  const widgetKey = widgetSource.match(/private static let recordedKey\s*=\s*"([^"]+)"/)?.[1];

  expect(moduleGroup).toBe(appGroupId);
  expect(widgetGroup).toBe(appGroupId);
  expect(moduleKey).toBe(widgetKey);
  expect(widgetKey).toMatchInlineSnapshot(`"qadaWidgetRecordedDay"`);
});
