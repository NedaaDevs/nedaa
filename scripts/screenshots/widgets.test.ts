import { describe, expect, test } from "bun:test";
import { IOS_HOME_WIDGETS, pickWidgets, widgetFile, widgetShots } from "./widgets.ts";

describe("iOS home-screen widget shots", () => {
  test("follow the gallery: one page per widget and size", () => {
    const shots = widgetShots(IOS_HOME_WIDGETS);
    expect(shots).toHaveLength(14);
    expect(shots[0]).toEqual({
      id: "prayer-times-small",
      page: 0,
      title: "Prayer Times",
      size: "Small",
    });
    expect(shots[9]).toMatchObject({ id: "prayer-athkar-large", page: 9 });
    expect(shots.at(-1)).toMatchObject({ id: "islamic-occasions-medium", page: 13 });
  });

  test("keep each id once", () => {
    const ids = widgetShots(IOS_HOME_WIDGETS).map((shot) => shot.id);
    expect(new Set(ids).size).toBe(ids.length);
  });

  test("file under the raw folder beside the app's shots", () => {
    const [shot] = widgetShots(IOS_HOME_WIDGETS);
    expect(widgetFile(shot, { locale: "en", theme: "light", device: "iphone-6.9" })).toBe(
      "ios/en/light/iphone-6.9/widget-prayer-times-small.png"
    );
  });
});

describe("pickWidgets", () => {
  const shots = widgetShots(IOS_HOME_WIDGETS);

  test("takes every shot when none is named", () => {
    expect(pickWidgets(shots, [])).toEqual(shots);
  });

  test("takes a widget's sizes by its id, or one size by its shot id", () => {
    const ids = pickWidgets(shots, ["qada-tracker", "prayer-times-large"]).map((s) => s.id);
    expect(ids).toEqual([
      "prayer-times-large",
      "qada-tracker-small",
      "qada-tracker-medium",
      "qada-tracker-large",
    ]);
  });

  test("names the ids it does not know", () => {
    expect(() => pickWidgets(shots, ["clock"])).toThrow(/clock/);
  });
});
