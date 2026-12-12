import { act, screen, userEvent, within } from "@testing-library/react-native";
import * as ExpoAlarm from "expo-alarm";

import SoundPicker from "@/components/alarm/SoundPicker";
import { ALARM_SOUND_KEYS, IOS_ALARM_SOUND_PREFIX, SOUND_ASSETS } from "@/constants/sounds";
import i18n from "@/localization/i18n";
import { useCustomSoundsStore } from "@/stores/customSounds";
import { renderWithTheme } from "@/test-helpers/theme";
import { NATIVE_PREVIEW_CAP_MS, soundPreviewManager } from "@/utils/sound";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("@/hooks/useHaptic", () => ({ useHaptic: () => jest.fn() }));
let mockPlaybackFinished: (() => void) | null = null;
jest.mock("expo-alarm", () => ({
  ...jest.requireActual("expo-alarm"),
  getSystemAlarmSounds: jest.fn(),
  startAlarmSound: jest.fn(() => Promise.resolve(true)),
  stopAlarmSound: jest.fn(() => Promise.resolve(true)),
  isAlarmSoundPlaying: jest.fn(() => false),
  addListener: (_event: string, listener: () => void) => {
    mockPlaybackFinished = listener;
    return { remove: () => {} };
  },
}));
const mockPlay = jest.fn((_source: string | number) => Promise.resolve());
const mockStop = jest.fn(() => Promise.resolve());
jest.mock("@/services/audio/previewPlayer", () => ({
  playPreview: (source: string | number) => mockPlay(source),
  stopPreview: () => mockStop(),
  addPreviewListener: () => () => {},
}));

const t = i18n.t.bind(i18n);
const LABEL = t("prayerDetail.alarm.sound");
const [BUNDLED, OTHER] = ALARM_SOUND_KEYS;
const DEVICE = { id: "content://media/internal/audio/media/7", name: "Daybreak", isSystem: true };
const DEVICE_IOS = { id: `${IOS_ALARM_SOUND_PREFIX}Radar`, name: "Radar", isSystem: true };
const OTHER_OWNER = "elsewhere";

const trigger = () => screen.getByRole("button", { name: new RegExp(`^${LABEL}, `) });
const list = () => within(screen.getByLabelText(LABEL));

const renderPicker = async (value: string, onChange = jest.fn()) => {
  await renderWithTheme(<SoundPicker value={value} onChange={onChange} />);
  // The device's sounds load after the first draw.
  await act(async () => {});
};

describe("the alarm's SoundPicker", () => {
  beforeEach(() => {
    jest.mocked(ExpoAlarm.getSystemAlarmSounds).mockResolvedValue([DEVICE, DEVICE_IOS]);
    useCustomSoundsStore.setState({ customSounds: [] });
  });

  it("names the chosen sound on its trigger", async () => {
    await renderPicker(BUNDLED);

    expect(trigger()).toHaveProp(
      "accessibilityLabel",
      `${LABEL}, ${t(SOUND_ASSETS[BUNDLED].label)}`
    );
  });

  it("lists the app's sounds, then the device's", async () => {
    await renderPicker(BUNDLED);

    await userEvent.press(trigger());

    const names = list()
      .getAllByRole("radio")
      .map((radio) => radio.props.accessibilityLabel);
    expect(names).toEqual([
      ...ALARM_SOUND_KEYS.map((key) => t(SOUND_ASSETS[key].label)),
      DEVICE.name,
      DEVICE_IOS.name,
    ]);
  });

  it("writes the sound picked, as the store holds it", async () => {
    const onChange = jest.fn();
    await renderPicker(BUNDLED, onChange);

    await userEvent.press(trigger());
    await userEvent.press(list().getByRole("radio", { name: DEVICE.name }));

    expect(onChange).toHaveBeenCalledWith(DEVICE.id);
  });

  it("writes an app sound by its key", async () => {
    const onChange = jest.fn();
    await renderPicker(BUNDLED, onChange);

    await userEvent.press(trigger());
    await userEvent.press(list().getByRole("radio", { name: t(SOUND_ASSETS[OTHER].label) }));

    expect(onChange).toHaveBeenCalledWith(OTHER);
  });

  it("names a saved device sound once the device's sounds load", async () => {
    await renderPicker(DEVICE.id);

    expect(trigger()).toHaveProp("accessibilityLabel", `${LABEL}, ${DEVICE.name}`);
  });
});

describe("the alarm's SoundPicker preview", () => {
  const play = (name: string) =>
    screen.getByRole("button", { name: t("a11y.prayerDetail.soundPicker.preview", { name }) });
  const stopControl = (name: string) =>
    screen.queryByRole("button", { name: t("a11y.prayerDetail.soundPicker.stop", { name }) });
  const user = () => userEvent.setup({ advanceTimers: jest.advanceTimersByTime });

  beforeEach(async () => {
    jest.useFakeTimers();
    jest.mocked(ExpoAlarm.getSystemAlarmSounds).mockResolvedValue([DEVICE, DEVICE_IOS]);
    jest.mocked(ExpoAlarm.isAlarmSoundPlaying).mockReturnValue(false);
    useCustomSoundsStore.setState({ customSounds: [] });
    await soundPreviewManager.stopPreview();
    jest.mocked(ExpoAlarm.startAlarmSound).mockClear();
    jest.mocked(ExpoAlarm.stopAlarmSound).mockClear();
    mockPlay.mockClear();
    mockStop.mockClear();
  });
  afterEach(() => jest.useRealTimers());

  it("plays an iOS alarm tone natively, never through the preview player", async () => {
    await renderPicker(DEVICE_IOS.id);

    await user().press(play(DEVICE_IOS.name));

    expect(ExpoAlarm.startAlarmSound).toHaveBeenCalledWith(DEVICE_IOS.id);
    expect(mockPlay).not.toHaveBeenCalled();
    expect(stopControl(DEVICE_IOS.name)).toBeOnTheScreen();
  });

  it("stops the native tone after its cap", async () => {
    await renderPicker(DEVICE_IOS.id);
    await user().press(play(DEVICE_IOS.name));

    await act(async () => {
      jest.advanceTimersByTime(NATIVE_PREVIEW_CAP_MS);
    });

    expect(ExpoAlarm.stopAlarmSound).toHaveBeenCalledTimes(1);
    expect(stopControl(DEVICE_IOS.name)).toBeNull();
  });

  it("settles when the native tone finishes, leaving nothing to stop", async () => {
    await renderPicker(DEVICE_IOS.id);
    await user().press(play(DEVICE_IOS.name));

    await act(async () => {
      mockPlaybackFinished?.();
      jest.advanceTimersByTime(NATIVE_PREVIEW_CAP_MS);
    });

    expect(stopControl(DEVICE_IOS.name)).toBeNull();
    expect(ExpoAlarm.stopAlarmSound).not.toHaveBeenCalled();
  });

  it("stops the native tone it started when the screen goes", async () => {
    const { unmount } = await renderWithTheme(
      <SoundPicker value={DEVICE_IOS.id} onChange={jest.fn()} />
    );
    await act(async () => {});
    await user().press(play(DEVICE_IOS.name));

    await act(async () => unmount());

    expect(ExpoAlarm.stopAlarmSound).toHaveBeenCalledTimes(1);
  });

  it("leaves a ringing alarm alone", async () => {
    jest.mocked(ExpoAlarm.isAlarmSoundPlaying).mockReturnValue(true);
    const { unmount } = await renderWithTheme(
      <SoundPicker value={DEVICE_IOS.id} onChange={jest.fn()} />
    );
    await act(async () => {});

    await user().press(play(DEVICE_IOS.name));
    await act(async () => unmount());

    expect(ExpoAlarm.startAlarmSound).not.toHaveBeenCalled();
    expect(ExpoAlarm.stopAlarmSound).not.toHaveBeenCalled();
  });

  it("owns no sound when the native start fails", async () => {
    jest.mocked(ExpoAlarm.startAlarmSound).mockResolvedValueOnce(false);
    const { unmount } = await renderWithTheme(
      <SoundPicker value={DEVICE_IOS.id} onChange={jest.fn()} />
    );
    await act(async () => {});

    await user().press(play(DEVICE_IOS.name));
    expect(stopControl(DEVICE_IOS.name)).toBeNull();
    await act(async () => unmount());
    await act(() => soundPreviewManager.stopPreview());

    expect(ExpoAlarm.stopAlarmSound).not.toHaveBeenCalled();
  });

  it("plays a device URI through the preview player", async () => {
    await renderPicker(DEVICE.id);

    await user().press(play(DEVICE.name));

    expect(mockPlay).toHaveBeenCalledWith(DEVICE.id);
    expect(ExpoAlarm.startAlarmSound).not.toHaveBeenCalled();
  });

  it("stops the native tone when another sound starts", async () => {
    await renderPicker(DEVICE_IOS.id);
    await user().press(play(DEVICE_IOS.name));

    await act(() => soundPreviewManager.playSource(OTHER_OWNER, DEVICE.id));

    expect(ExpoAlarm.stopAlarmSound).toHaveBeenCalledTimes(1);
    expect(mockPlay).toHaveBeenCalledWith(DEVICE.id);
    expect(stopControl(DEVICE_IOS.name)).toBeNull();
  });

  it("skips a native tone whose play a newer one replaced while the player stopped", async () => {
    await act(() => soundPreviewManager.playSource(OTHER_OWNER, DEVICE.id));
    let finishStop = () => {};
    mockStop.mockImplementationOnce(
      () =>
        new Promise<void>((resolve) => {
          finishStop = resolve;
        })
    );

    await act(async () => {
      const replaced = soundPreviewManager.playSource(DEVICE_IOS.id, DEVICE_IOS.id);
      await soundPreviewManager.playSource(OTHER_OWNER, DEVICE.id);
      finishStop();
      await replaced;
    });

    expect(ExpoAlarm.startAlarmSound).not.toHaveBeenCalled();
    expect(soundPreviewManager.isCurrentlyPlaying(OTHER_OWNER)).toBe(true);
  });

  it("owns no sound when an alarm takes the native player during the start", async () => {
    // Free when checked; an alarm takes the player before the start lands.
    jest.mocked(ExpoAlarm.startAlarmSound).mockResolvedValueOnce(false);
    await act(() => soundPreviewManager.playSource(DEVICE_IOS.id, DEVICE_IOS.id));

    await act(async () => {
      jest.advanceTimersByTime(NATIVE_PREVIEW_CAP_MS);
    });
    await act(() => soundPreviewManager.playSource(OTHER_OWNER, DEVICE.id));
    await act(() => soundPreviewManager.stopPreview());

    expect(ExpoAlarm.stopAlarmSound).not.toHaveBeenCalled();
  });

  it("stops the preview player when a native tone starts", async () => {
    await renderPicker(DEVICE_IOS.id);
    await act(() => soundPreviewManager.playSource(OTHER_OWNER, DEVICE.id));

    await user().press(play(DEVICE_IOS.name));

    expect(mockStop).toHaveBeenCalledTimes(1);
    expect(ExpoAlarm.startAlarmSound).toHaveBeenCalledWith(DEVICE_IOS.id);
  });
});
