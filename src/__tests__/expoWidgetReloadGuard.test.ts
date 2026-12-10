// Runs the widget module against a native object from an older binary.
const mockNative: Record<string, jest.Mock | undefined> = {};

jest.mock("react-native", () => ({ Platform: { OS: "ios" } }));
jest.mock("expo-modules-core", () => ({ requireNativeModule: () => mockNative }));

// A fresh copy each test, after resetModules, so the error handler starts unset.
const load = () =>
  jest.requireActual<typeof import("../../modules/expo-widget/src")>(
    "../../modules/expo-widget/src"
  );

describe("expo-widget reloads", () => {
  beforeEach(() => {
    jest.resetModules();
    for (const key of Object.keys(mockNative)) delete mockNative[key];
  });

  it("does nothing when the native module lacks a reload method", () => {
    const widget = load();
    expect(() => widget.reloadQadaWidgets()).not.toThrow();
    expect(() => widget.reloadAthkarWidgets()).not.toThrow();
    expect(() => widget.reloadPrayerWidgets()).not.toThrow();
    expect(() => widget.reloadAllWidgets()).not.toThrow();
    expect(widget.getWidgetLastRenderedAt()).toBe(0);
  });

  it("calls the native method when it exists", () => {
    mockNative.reloadQadaWidgets = jest.fn();
    load().reloadQadaWidgets();
    expect(mockNative.reloadQadaWidgets).toHaveBeenCalledTimes(1);
  });

  it("swallows a native reload that throws", () => {
    mockNative.reloadAthkarWidgets = jest.fn(() => {
      throw new Error("native failure");
    });
    expect(() => load().reloadAthkarWidgets()).not.toThrow();
  });

  it("hands a native reload failure to the app's handler", () => {
    const failure = new Error("native failure");
    mockNative.reloadPrayerWidgets = jest.fn(() => {
      throw failure;
    });
    const handler = jest.fn();
    const widget = load();
    widget.setWidgetReloadErrorHandler(handler);
    widget.reloadPrayerWidgets();
    expect(handler).toHaveBeenCalledWith("reloadPrayerWidgets", failure);
  });

  it("reports a missing reload method to the app's handler once", () => {
    const handler = jest.fn();
    const widget = load();
    widget.setWidgetReloadErrorHandler(handler);
    widget.reloadQadaWidgets();
    widget.reloadQadaWidgets();
    expect(handler).toHaveBeenCalledTimes(1);
    expect(handler).toHaveBeenCalledWith("reloadQadaWidgets", expect.any(Error));
  });

  it("counts no placed widgets when the method is missing", async () => {
    await expect(load().getPlacedWidgetCount()).resolves.toBe(0);
  });
});
