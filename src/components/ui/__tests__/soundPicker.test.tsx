import {
  act,
  isHiddenFromAccessibility,
  screen,
  userEvent,
  within,
} from "@testing-library/react-native";

import { Alert, Platform, Text } from "react-native";

import { SoundPicker, type AddSheetProps } from "@/components/ui/sound-picker";
import { CUSTOM_SOUND_MAX_MB } from "@/constants/CustomSound";
import { PlatformType } from "@/enums/app";
import { useCustomSoundsStore } from "@/stores/customSounds";
import { useNotificationStore } from "@/stores/notification";
import type { NotificationDefaults } from "@/types/notification";
import type { CustomSound } from "@/types/customSound";
import {
  CUSTOM_SOUND_REPLACEMENT,
  getAlarmUsagesForUri,
  getCustomSoundUsages,
} from "@/utils/customSoundManager";
import i18n from "@/localization/i18n";
import { controlProblems } from "@/test-helpers/controls";
import { renderWithTheme } from "@/test-helpers/theme";
import type { SoundChoice } from "@/types/sound";
import { soundPreviewManager } from "@/utils/sound";

const mockPlay = jest.fn<Promise<void>, [string | number]>(() => Promise.resolve());
const mockStop = jest.fn(() => Promise.resolve());
let mockPlayId: number | undefined;
let mockFinish: (() => void) | null = null;

jest.mock("@/services/audio/previewPlayer", () => ({
  playPreview: (source: string | number, playId?: number) => {
    mockPlayId = playId;
    return mockPlay(source);
  },
  stopPreview: () => mockStop(),
  addPreviewListener: (listener: (status: { didJustFinish: boolean; playId?: number }) => void) => {
    // A finish names the latest play.
    mockFinish = () => listener({ didJustFinish: true, playId: mockPlayId });
    return () => {
      mockFinish = null;
    };
  },
}));

jest.mock("@/hooks/useHaptic", () => ({ useHaptic: () => jest.fn() }));
jest.mock("@/utils/customSoundManager", () => ({
  ...jest.requireActual("@/utils/customSoundManager"),
  getCustomSoundUsages: jest.fn(() => []),
  getAlarmUsagesForUri: jest.fn(() => Promise.resolve([])),
  releaseCustomSoundFromAlarms: jest.fn(() => Promise.resolve(true)),
  deleteCustomSoundFromMediaStore: jest.fn(() => Promise.resolve(true)),
}));

const SOUND = { MAKKAH: "makkah", TAKBIR: "takbir", SILENT: "silent", MINE: "custom_1" } as const;
type Sound = (typeof SOUND)[keyof typeof SOUND];

const LABEL = "Sound";
const MAKKAH_SOURCE = 11;
const MINE_URI = "content://media/1";

const OPTIONS: readonly SoundChoice<Sound>[] = [
  { value: SOUND.MAKKAH, label: "Makkah", previewSource: MAKKAH_SOURCE },
  { value: SOUND.TAKBIR, label: "Takbir", previewSource: 12 },
  { value: SOUND.SILENT, label: "Silent", previewSource: null },
  { value: SOUND.MINE, label: "My athan", previewSource: MINE_URI },
];

const renderPicker = ({ value = SOUND.MAKKAH as Sound, onChange = jest.fn() } = {}) =>
  renderWithTheme(
    <SoundPicker label={LABEL} options={OPTIONS} value={value} onChange={onChange} />
  );

const trigger = (name = "Makkah") =>
  screen.getByRole("button", { name: i18n.t("a11y.join", { first: LABEL, second: name }) });
const preview = (name = "Makkah") =>
  screen.getByRole("button", { name: i18n.t("a11y.prayerDetail.soundPicker.preview", { name }) });
const stop = (name = "Makkah") =>
  screen.getByRole("button", { name: i18n.t("a11y.prayerDetail.soundPicker.stop", { name }) });

const open = async () => {
  await renderPicker();
  await userEvent.setup().press(trigger());
};

beforeEach(() => {
  soundPreviewManager.forceReset();
  mockPlay.mockClear();
  mockStop.mockClear();
});

describe("SoundPicker", () => {
  it("names the chosen sound on a collapsed trigger", async () => {
    await renderPicker();

    expect(trigger()).toHaveProp(
      "accessibilityState",
      expect.objectContaining({ expanded: false })
    );
    expect(screen.queryByRole("radio")).not.toBeOnTheScreen();
  });

  // The trigger speaks the label, so the reader hears it once.
  it("captions the trigger with its label, hidden from a screen reader", async () => {
    await renderPicker();

    const caption = screen.getByText(LABEL, { includeHiddenElements: true });
    expect(isHiddenFromAccessibility(caption)).toBe(true);
    expect(trigger()).toBeOnTheScreen();
  });

  it("opens one flat radio group of every sound", async () => {
    await open();

    expect(trigger()).toHaveProp("accessibilityState", expect.objectContaining({ expanded: true }));
    expect(screen.getByLabelText(LABEL)).toHaveProp("accessibilityRole", "radiogroup");
    expect(screen.queryByRole("header")).not.toBeOnTheScreen();
    expect(screen.getAllByRole("radio").map((radio) => radio.props.accessibilityLabel)).toEqual([
      "Makkah",
      "Takbir",
      "Silent",
      "My athan",
    ]);
  });

  it("reads only the chosen sound as selected", async () => {
    await open();

    const selected = screen.getAllByRole("radio", { selected: true });

    expect(selected.map((radio) => radio.props.accessibilityLabel)).toEqual(["Makkah"]);
  });

  it("reports the sound picked and closes the list", async () => {
    const onChange = jest.fn();
    await renderPicker({ onChange });
    const user = userEvent.setup();
    await user.press(trigger());

    await user.press(screen.getByRole("radio", { name: "My athan" }));

    expect(onChange).toHaveBeenCalledWith(SOUND.MINE);
    expect(screen.queryByRole("radio")).not.toBeOnTheScreen();
  });

  it("closes without a write when the chosen sound is picked again", async () => {
    const onChange = jest.fn();
    await renderPicker({ onChange });
    const user = userEvent.setup();
    await user.press(trigger());

    await user.press(screen.getByRole("radio", { name: "Makkah" }));

    expect(onChange).not.toHaveBeenCalled();
    expect(screen.queryByRole("radio")).not.toBeOnTheScreen();
  });

  it("gives every control a role, a name and a 44pt target", async () => {
    await open();

    expect(controlProblems()).toEqual([]);
  });

  // One preview beside the trigger plays the chosen sound, open or closed.
  it("offers one preview, for the chosen sound, outside the list", async () => {
    await open();

    const prefix = i18n.t("a11y.prayerDetail.soundPicker.preview", { name: "" }).trim();
    const previews = screen
      .getAllByRole("button")
      .filter((button) => String(button.props.accessibilityLabel).startsWith(prefix));

    expect(previews).toEqual([preview()]);
    expect(within(screen.getByLabelText(LABEL)).queryAllByRole("button")).toHaveLength(0);
  });

  it("leaves the preview to a caller that has its own", async () => {
    await renderWithTheme(
      <SoundPicker
        label={LABEL}
        options={OPTIONS}
        value={SOUND.MAKKAH}
        onChange={jest.fn()}
        showPreview={false}
      />
    );

    const name = i18n.t("a11y.prayerDetail.soundPicker.preview", { name: "Makkah" });
    expect(screen.queryByRole("button", { name })).toBeNull();
    expect(trigger()).toBeOnTheScreen();
  });

  it("disables the preview when the chosen sound has nothing to play", async () => {
    await renderPicker({ value: SOUND.SILENT });

    await userEvent.setup().press(preview("Silent"));

    expect(preview("Silent")).toHaveProp(
      "accessibilityState",
      expect.objectContaining({ disabled: true })
    );
    expect(mockPlay).not.toHaveBeenCalled();
  });

  it("plays the chosen sound through the shared player and offers to stop it", async () => {
    await renderPicker();

    await userEvent.setup().press(preview());

    expect(mockPlay).toHaveBeenCalledWith(MAKKAH_SOURCE);
    expect(stop()).toBeOnTheScreen();
  });

  it("stops the preview when its stop is pressed", async () => {
    await renderPicker();
    const user = userEvent.setup();
    await user.press(preview());

    await user.press(stop());

    expect(mockStop).toHaveBeenCalled();
    expect(preview()).toBeOnTheScreen();
  });

  it("shows play again once a preview ends by itself", async () => {
    await renderPicker();
    await userEvent.setup().press(preview());

    await act(() => mockFinish?.());

    expect(preview()).toBeOnTheScreen();
  });

  it("stops the preview when another sound is picked", async () => {
    const onChange = jest.fn();
    await renderPicker({ onChange });
    const user = userEvent.setup();
    await user.press(preview());
    await user.press(trigger());

    await user.press(screen.getByRole("radio", { name: "Takbir" }));
    // The parent applies the pick through onChange.
    await screen.rerender(
      <SoundPicker label={LABEL} options={OPTIONS} value={SOUND.TAKBIR} onChange={onChange} />
    );

    expect(mockStop).toHaveBeenCalled();
    expect(soundPreviewManager.isCurrentlyPlaying()).toBe(false);
  });

  it("stops its preview when it leaves the screen", async () => {
    await renderPicker();
    await userEvent.setup().press(preview());

    await act(async () => screen.unmount());

    expect(mockStop).toHaveBeenCalled();
  });

  // A preview another screen started is that screen's to stop.
  it("leaves a preview it did not start playing", async () => {
    await open();
    await act(() => soundPreviewManager.playSource("elsewhere", 99));
    mockStop.mockClear();

    await act(async () => screen.unmount());

    expect(mockStop).not.toHaveBeenCalled();
  });
});

describe("the user's own sounds on Android", () => {
  const MINE: CustomSound = {
    id: SOUND.MINE,
    name: "My athan",
    contentUri: MINE_URI,
    fileName: "my-athan.mp3",
    fileSize: 1024,
    fileIdentifier: "my-athan",
    availableFor: [],
    dateAdded: "2026-01-01T00:00:00.000Z",
  };
  const WITH_MINE: readonly SoundChoice<Sound>[] = OPTIONS.map((option) =>
    option.value === SOUND.MINE ? { ...option, customSoundId: SOUND.MINE } : option
  );
  const deleteButton = () =>
    screen.getByRole("button", {
      name: i18n.t("a11y.customSound.deleteSound", { name: "My athan" }),
    });

  beforeEach(() => {
    jest.replaceProperty(Platform, "OS", PlatformType.ANDROID);
    useCustomSoundsStore.setState({
      customSounds: [MINE],
      deleteCustomSound: jest.fn(() => Promise.resolve()),
    });
    jest.spyOn(Alert, "alert").mockImplementation(() => {});
  });

  const addSheet = ({ isOpen }: AddSheetProps) => (isOpen ? <Text>add sheet</Text> : null);

  const openWith = async (
    options: readonly SoundChoice<Sound>[] = WITH_MINE,
    sheet: typeof addSheet | null = addSheet
  ) => {
    await renderWithTheme(
      <SoundPicker
        label={LABEL}
        options={options}
        value={SOUND.MAKKAH}
        onChange={jest.fn()}
        addSheet={sheet ?? undefined}
      />
    );
    const user = userEvent.setup();
    await user.press(trigger());
    return user;
  };

  it("lists them under their own heading, each with a delete beside it", async () => {
    await openWith();

    expect(screen.getByRole("header", { name: i18n.t("soundPicker.yourSounds") })).toBeTruthy();
    const mine = screen.getByRole("radio", { name: "My athan" });
    // The delete is the radio's sibling, never inside it.
    expect(within(mine).queryByRole("button")).toBeNull();
    expect(deleteButton()).toBeOnTheScreen();
    expect(mine.props.accessibilityActions).toEqual([
      { name: "delete", label: i18n.t("a11y.customSound.deleteSound", { name: "My athan" }) },
    ]);
    expect(controlProblems()).toEqual([]);
  });

  it("asks before deleting a sound nothing uses", async () => {
    const user = await openWith();

    await user.press(deleteButton());

    expect(Alert.alert).toHaveBeenCalledWith(
      i18n.t("notification.customSound.deleteTitle"),
      i18n.t("notification.customSound.deleteMessage", { name: "My athan" }),
      expect.any(Array),
      expect.any(Object)
    );
  });

  it("names where a sound in use is used before replacing it", async () => {
    const user = await openWith();
    jest.mocked(getCustomSoundUsages).mockReturnValueOnce([{ type: "prayer" }]);
    const { settings } = useNotificationStore.getState();
    useNotificationStore.setState({
      settings: {
        ...settings,
        defaults: {
          ...settings.defaults,
          prayer: { ...settings.defaults.prayer, sound: SOUND.MINE },
        },
      },
    });

    await user.press(deleteButton());

    expect(jest.mocked(Alert.alert).mock.lastCall?.[0]).toBe(
      i18n.t("notification.customSound.deleteInUseTitle")
    );
  });

  it("ends with the add row, which opens the add sheet", async () => {
    const user = await openWith();
    const addRow = screen.getByRole("button", { name: i18n.t("soundPicker.addSound") });

    expect(addRow.props.accessibilityHint).toBe(
      i18n.t("soundPicker.addCaption", { maxMb: CUSTOM_SOUND_MAX_MB })
    );
    await user.press(addRow);

    expect(screen.getByText("add sheet")).toBeOnTheScreen();
  });

  it("shows the add row alone when there are none", async () => {
    await openWith(OPTIONS.filter((option) => option.value !== SOUND.MINE));

    expect(screen.queryByRole("header")).toBeNull();
    expect(screen.getByRole("button", { name: i18n.t("soundPicker.addSound") })).toBeTruthy();
  });

  it("lists and deletes them without an add row when given no sheet", async () => {
    await openWith(WITH_MINE, null);

    expect(deleteButton()).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: i18n.t("soundPicker.addSound") })).toBeNull();
  });

  // Presses the dialog's destructive button, as a person confirming the delete.
  const confirmDelete = async () => {
    const buttons = jest.mocked(Alert.alert).mock.lastCall?.[2] ?? [];
    await act(async () => {
      await buttons.find((button) => button.style === "destructive")?.onPress?.();
    });
  };

  it("hands its owner the replacement once the chosen sound is deleted", async () => {
    type WithBeep = Sound | typeof CUSTOM_SOUND_REPLACEMENT;
    const onChange = jest.fn();
    const options: readonly SoundChoice<WithBeep>[] = [
      ...WITH_MINE,
      { value: CUSTOM_SOUND_REPLACEMENT, label: "Beep", previewSource: 13 },
    ];
    await renderWithTheme(
      <SoundPicker label={LABEL} options={options} value={SOUND.MINE} onChange={onChange} />
    );
    const user = userEvent.setup();
    await user.press(trigger("My athan"));

    await user.press(deleteButton());
    await confirmDelete();

    expect(onChange).toHaveBeenCalledWith(CUSTOM_SOUND_REPLACEMENT);
  });

  it("counts a pick made while it looks up the alarms", async () => {
    let finishLookup: (usages: []) => void = () => {};
    jest
      .mocked(getAlarmUsagesForUri)
      .mockReturnValueOnce(new Promise((resolve) => (finishLookup = resolve)));
    jest
      .mocked(getCustomSoundUsages)
      .mockImplementationOnce((id, settings) =>
        settings.defaults.prayer.sound === id ? [{ type: "prayer" }] : []
      );
    const user = await openWith();
    const withPrayerSound = (sound: NotificationDefaults["prayer"]["sound"]) => {
      const { settings } = useNotificationStore.getState();
      useNotificationStore.setState({
        settings: {
          ...settings,
          defaults: { ...settings.defaults, prayer: { ...settings.defaults.prayer, sound } },
        },
      });
    };
    // Nothing uses the sound when its delete is pressed.
    withPrayerSound("makkahAthan1");

    await user.press(deleteButton());
    withPrayerSound(SOUND.MINE);
    await act(async () => finishLookup([]));

    expect(jest.mocked(Alert.alert).mock.lastCall?.[0]).toBe(
      i18n.t("notification.customSound.deleteInUseTitle")
    );
  });

  it("holds the add row and every delete while its owner is busy", async () => {
    const props = {
      label: LABEL,
      options: WITH_MINE,
      value: SOUND.MAKKAH as Sound,
      onChange: jest.fn(),
      addSheet,
    };
    const view = await renderWithTheme(<SoundPicker {...props} />);
    const user = userEvent.setup();
    await user.press(trigger());
    await view.rerender(<SoundPicker {...props} disabled />);
    const addRow = () => screen.getByRole("button", { name: i18n.t("soundPicker.addSound") });

    expect(addRow()).toBeDisabled();
    expect(deleteButton()).toBeDisabled();
    const mine = screen.getByRole("radio", { name: "My athan" });
    jest.mocked(Alert.alert).mockClear();
    await act(async () =>
      mine.props.onAccessibilityAction({ nativeEvent: { actionName: "delete" } })
    );
    expect(Alert.alert).not.toHaveBeenCalled();

    await view.rerender(<SoundPicker {...props} />);
    expect(addRow()).toBeEnabled();
    expect(deleteButton()).toBeEnabled();
  });

  it("offers neither on iOS", async () => {
    jest.replaceProperty(Platform, "OS", PlatformType.IOS);
    await openWith();

    expect(screen.queryByRole("button", { name: i18n.t("soundPicker.addSound") })).toBeNull();
    expect(screen.getAllByRole("radio")).toHaveLength(4);
  });
});
