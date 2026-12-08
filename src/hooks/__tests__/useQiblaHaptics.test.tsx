import { Platform } from "react-native";
import { act, renderHook } from "@testing-library/react-native";
import * as Haptics from "expo-haptics";
import { PlatformType, type PlatformTypeValue } from "@/enums/app";
import { QiblaHapticEventKind, QiblaTickLevel } from "@/enums/compass";
import { playQiblaHaptic, useQiblaHaptics } from "@/hooks/useQiblaHaptics";
import { usePreferencesStore } from "@/stores/preferences";

jest.mock("expo-haptics", () => ({
  ...jest.requireActual("expo-haptics"),
  selectionAsync: jest.fn(() => Promise.resolve()),
  impactAsync: jest.fn(() => Promise.resolve()),
  notificationAsync: jest.fn(() => Promise.resolve()),
  performAndroidHapticsAsync: jest.fn(() => Promise.resolve()),
}));

const haptics = jest.mocked(Haptics);
const onPlatform = (os: PlatformTypeValue, version: number | string = 17) => {
  jest.replaceProperty(Platform, "OS", os);
  jest.spyOn(Platform, "Version", "get").mockReturnValue(version);
};

const LOCK = { kind: QiblaHapticEventKind.LOCK } as const;
const tick = (level: (typeof QiblaTickLevel)[keyof typeof QiblaTickLevel]) =>
  ({ kind: QiblaHapticEventKind.TICK, level }) as const;

beforeEach(() => {
  jest.clearAllMocks();
  usePreferencesStore.setState({ hapticsEnabled: true });
});

afterEach(() => jest.restoreAllMocks());

describe("playQiblaHaptic", () => {
  it("grows firmer toward the Qibla on iOS and plays a success pulse on lock", async () => {
    onPlatform(PlatformType.IOS);
    await playQiblaHaptic(tick(QiblaTickLevel.FAR));
    await playQiblaHaptic(tick(QiblaTickLevel.NEAR));
    await playQiblaHaptic(tick(QiblaTickLevel.CLOSE));
    await playQiblaHaptic(LOCK);

    expect(haptics.selectionAsync).toHaveBeenCalledTimes(1);
    expect(haptics.impactAsync.mock.calls).toEqual([
      [Haptics.ImpactFeedbackStyle.Light],
      [Haptics.ImpactFeedbackStyle.Rigid],
    ]);
    expect(haptics.notificationAsync).toHaveBeenCalledWith(
      Haptics.NotificationFeedbackType.Success
    );
  });

  it("uses the segment ticks and confirm on Android 14", async () => {
    onPlatform(PlatformType.ANDROID, 34);
    await playQiblaHaptic(tick(QiblaTickLevel.FAR));
    await playQiblaHaptic(tick(QiblaTickLevel.NEAR));
    await playQiblaHaptic(tick(QiblaTickLevel.CLOSE));
    await playQiblaHaptic(LOCK);

    expect(haptics.performAndroidHapticsAsync.mock.calls).toEqual([
      [Haptics.AndroidHaptics.Segment_Frequent_Tick],
      [Haptics.AndroidHaptics.Segment_Tick],
      [Haptics.AndroidHaptics.Clock_Tick],
      [Haptics.AndroidHaptics.Confirm],
    ]);
  });

  it("falls back to the clock tick and a long press on older Android", async () => {
    onPlatform(PlatformType.ANDROID, 29);
    await playQiblaHaptic(tick(QiblaTickLevel.FAR));
    await playQiblaHaptic(LOCK);

    expect(haptics.performAndroidHapticsAsync.mock.calls).toEqual([
      [Haptics.AndroidHaptics.Clock_Tick],
      [Haptics.AndroidHaptics.Long_Press],
    ]);
  });

  it("plays an impact when the phone rejects the primitive", async () => {
    onPlatform(PlatformType.ANDROID, 34);
    haptics.performAndroidHapticsAsync.mockRejectedValueOnce(new Error("unsupported"));
    await playQiblaHaptic(LOCK);

    expect(haptics.impactAsync).toHaveBeenCalledWith(Haptics.ImpactFeedbackStyle.Heavy);
  });
});

describe("useQiblaHaptics", () => {
  const props = { heading: 234, target: 244, graded: true, active: true };

  it("plays the lock when the heading enters the band", async () => {
    onPlatform(PlatformType.IOS);
    const { rerender } = await renderHook((p: typeof props) => useQiblaHaptics(p), {
      initialProps: props,
    });
    await rerender({ ...props, heading: 241 });

    expect(haptics.notificationAsync).toHaveBeenCalledTimes(1);
  });

  it("does not replay the lock when an overlay shows and clears", async () => {
    onPlatform(PlatformType.IOS);
    const { rerender } = await renderHook((p: typeof props) => useQiblaHaptics(p), {
      initialProps: props,
    });
    await rerender({ ...props, heading: 241 });
    await rerender({ ...props, heading: 241, active: false });
    await rerender({ ...props, heading: 241 });

    expect(haptics.notificationAsync).toHaveBeenCalledTimes(1);
  });

  it("stays silent while inactive or with haptics turned off", async () => {
    onPlatform(PlatformType.IOS);
    const { rerender } = await renderHook((p: typeof props) => useQiblaHaptics(p), {
      initialProps: { ...props, active: false },
    });
    await rerender({ ...props, heading: 241, active: false });
    await act(() => usePreferencesStore.setState({ hapticsEnabled: false }));
    await rerender({ ...props, heading: 236 });
    await rerender({ ...props, heading: 242 });

    expect(haptics.notificationAsync).not.toHaveBeenCalled();
    expect(haptics.impactAsync).not.toHaveBeenCalled();
  });
});
