import type { ComponentProps } from "react";
import { StyleSheet } from "react-native";
import { Gesture } from "react-native-gesture-handler";
import { act, fireEvent, screen, userEvent } from "@testing-library/react-native";

import { AudioPlayerSheet } from "@/components/audio/AudioPlayerSheet";
import { usePlayerPage } from "@/components/audio/PlayerPanel";
import {
  AUDIO_CONTROL,
  AUDIO_EXTRA,
  AUDIO_PLAYER_PART,
  AUDIO_PLAYER_STATE,
  AUDIO_PROGRESS,
  AUDIO_SOURCE,
  TIMER_ITEM,
  TIMER_KIND,
  TIMER_PART,
} from "@/constants/AudioPlayer";
import { AUDIO_NORMAL_RATE } from "@/constants/AudioEngine";
import { QURAN_PLAYBACK_RATES } from "@/constants/QuranListen";
import { AppDirection, AppLocale } from "@/enums/app";
import i18n from "@/localization/i18n";
import { usePlaybackTimerStore } from "@/stores/playbackTimer";
import { PHONE_APP_PAIRS, onPhone } from "@/test-helpers/nativeSurface";
import {
  type AudioViewFields,
  failedView,
  HOST_SECTION_TEST_ID,
  liveView,
} from "@/test-helpers/audioPlayerView";
import { Text } from "@/components/ui/text";
import { renderWithTheme } from "@/test-helpers/theme";
import { layOutSpans } from "@/test-helpers/yogaPlacement";
import { formatPlaybackSpeed, playbackSpeedWord } from "@/utils/playbackSpeed";
import { type AudioLiveState, type AudioPlayerView } from "@/types/audioPlayer";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("@gorhom/bottom-sheet", () => jest.requireActual("@/test-helpers/bottomSheetMock"));
jest.mock("react-native-safe-area-context", () =>
  jest.requireActual("@/test-helpers/safeAreaMock")
);

const t = i18n.t.bind(i18n);

// A quarter of the way in, so the fill and the thumb both sit off the edges.
const DURATION = 120;
const PROGRESS = 0.25;
const TRACK_WIDTH = 300;

/** The sheet's Kahf: steps, a reader link and one extra. */
const sheetFields = (): Partial<AudioViewFields> => ({
  source: AUDIO_SOURCE.QURAN,
  title: "Surah Al-Kahf",
  titleIsSurah: true,
  reciter: "Abdullah Al-Zahrani",
  subtitle: "Abdullah Al-Zahrani · From this device",
  line: "Abdullah Al-Zahrani",
  progress: {
    kind: AUDIO_PROGRESS.TIME,
    position: DURATION * PROGRESS,
    duration: DURATION,
    updatedAt: 0,
    rate: 1,
    onSeek: jest.fn(),
  },
  onPlay: jest.fn(),
  onPause: jest.fn(),
  onStop: jest.fn(),
  previous: { label: "Previous surah", onPress: jest.fn() },
  next: { label: "Next surah", onPress: jest.fn() },
  onOpenInReader: jest.fn(),
  extras: [
    {
      key: AUDIO_EXTRA.AFTER_SURAH,
      name: "After the surah",
      value: "Stop",
      options: [
        { key: "stop", label: "Stop", selected: true, onSelect: jest.fn() },
        { key: "advance", label: "Next surah", selected: false, onSelect: jest.fn() },
      ],
    },
  ],
});

const makeView = (
  state: AudioLiveState = AUDIO_PLAYER_STATE.PLAYING,
  more: Partial<AudioViewFields> = {}
) => liveView(state, { ...sheetFields(), ...more });

const AFTER = `${AUDIO_PLAYER_PART.EXTRA}-${AUDIO_EXTRA.AFTER_SURAH}`;

/** The sheet with its page kept by an owner, as the player keeps it. */
const OwnedSheet = (props: Omit<ComponentProps<typeof AudioPlayerSheet>, "at">) => (
  <AudioPlayerSheet {...props} at={usePlayerPage()} />
);

const onClose = jest.fn();
const open = (view: AudioPlayerView) =>
  renderWithTheme(<OwnedSheet view={view} isOpen onClose={onClose} />);

const styleOf = (testID: string) => StyleSheet.flatten(screen.getByTestId(testID).props.style);

beforeEach(() => {
  jest.clearAllMocks();
  usePlaybackTimerStore.setState({ timer: null, owner: null, playing: false });
});

describe("AudioPlayerSheet", () => {
  it("closes and stops by name from its head row", async () => {
    const view = makeView();
    await open(view);

    await userEvent.press(screen.getByLabelText(t("common.close")));
    expect(onClose).toHaveBeenCalledTimes(1);
    await userEvent.press(screen.getByLabelText(t("common.stop")));
    expect(view.onStop).toHaveBeenCalled();
    // Both say their action in words, not only by an icon.
    expect(screen.getByRole("button", { name: t("common.close") })).toHaveTextContent(
      t("common.close")
    );
    expect(screen.getByRole("button", { name: t("common.stop") })).toHaveTextContent(
      t("common.stop")
    );
  });

  it("writes the title and the reciter, and the reciter is not a button", async () => {
    await open(makeView());

    expect(screen.getByText("Surah Al-Kahf")).toBeOnTheScreen();
    const subtitle = screen.getByText("Abdullah Al-Zahrani · From this device");
    expect(subtitle.props.accessibilityRole).not.toBe("button");
    expect(screen.queryByRole("button", { name: /Abdullah/ })).toBeNull();
  });

  it("draws a host's section on the player page only", async () => {
    const section = <Text testID={HOST_SECTION_TEST_ID}>Host</Text>;
    await renderWithTheme(
      <OwnedSheet
        view={makeView(AUDIO_PLAYER_STATE.PLAYING, {
          output: { name: "Phone", elsewhere: false, onPick: jest.fn() },
        })}
        isOpen
        onClose={onClose}
        section={section}
      />
    );
    expect(screen.getByTestId(HOST_SECTION_TEST_ID)).toBeOnTheScreen();

    await userEvent.press(screen.getByLabelText(t("audioPlayer.options.title")));
    expect(screen.queryByTestId(HOST_SECTION_TEST_ID)).toBeNull();
  });

  it("opens the reader, closing the sheet and leaving the audio", async () => {
    const view = makeView();
    await open(view);

    await userEvent.press(screen.getByLabelText(t("audioPlayer.openInReader")));
    expect(view.onOpenInReader).toHaveBeenCalled();
    expect(onClose).toHaveBeenCalled();
    expect(view.onStop).not.toHaveBeenCalled();
  });

  it("steps back and on, and leaves the steps out when there are none", async () => {
    const view = makeView();
    const { rerender } = await open(view);
    await userEvent.press(screen.getByLabelText("Previous surah"));
    await userEvent.press(screen.getByLabelText("Next surah"));
    expect(view.previous!.onPress).toHaveBeenCalled();
    expect(view.next!.onPress).toHaveBeenCalled();

    await rerender(
      <OwnedSheet
        view={makeView(AUDIO_PLAYER_STATE.PLAYING, {
          previous: undefined,
          next: undefined,
          onOpenInReader: undefined,
        })}
        isOpen
        onClose={onClose}
      />
    );
    expect(screen.queryByLabelText("Previous surah")).toBeNull();
    expect(screen.queryByLabelText(t("audioPlayer.openInReader"))).toBeNull();
  });

  it("opens a setting's list in place, with Back, and returns after a choice", async () => {
    const view = makeView();
    await open(view);

    await userEvent.press(screen.getByTestId(AFTER));
    expect(screen.getByLabelText(t("common.back"))).toBeOnTheScreen();
    expect(screen.queryByText("Surah Al-Kahf")).toBeNull();

    await userEvent.press(screen.getByText("Next surah"));
    expect(view.extras[0].options[1].onSelect).toHaveBeenCalled();
    expect(screen.getByText("Surah Al-Kahf")).toBeOnTheScreen();
  });

  it("names a setting and its value on its control, and says it lists choices", async () => {
    await open(makeView());

    const control = screen.getByTestId(AFTER);
    expect(control.props.accessibilityLabel).toBe("After the surah, Stop");
    expect(control.props.accessibilityHint).toBe(t("a11y.audioPlayer.extraHint"));
  });

  it("puts the failure and Try again in the progress slot", async () => {
    const view = failedView(sheetFields(), { help: "Check the connection." });
    await open(view);

    const title = screen.getByText("Could not play this surah");
    expect(title).toBeOnTheScreen();
    // The bar speaks the failure; the sheet only writes it.
    expect(title.parent?.parent?.props.accessibilityLiveRegion).toBeUndefined();
    expect(screen.getByText("Check the connection.")).toBeOnTheScreen();
    expect(screen.queryByTestId(AUDIO_PLAYER_PART.SEEK_FILL)).toBeNull();
    await userEvent.press(screen.getByLabelText(t("audioPlayer.tryAgain")));
    expect(view.error!.onRetry).toHaveBeenCalled();
    // Try again is said once; play rests until the audio can play.
    expect(screen.getByTestId(AUDIO_PLAYER_PART.PLAY)).toBeDisabled();
  });

  it("writes how far a list of items has come once, read as one progress bar", async () => {
    const line = "Thikr 3 of 24 · 2 / 3 repeats";
    await open(
      makeView(AUDIO_PLAYER_STATE.PLAYING, {
        source: AUDIO_SOURCE.ATHKAR,
        titleIsSurah: false,
        line,
        progress: { kind: AUDIO_PROGRESS.ITEMS, fraction: 3 / 24, caption: line },
      })
    );

    expect(screen.getAllByText(line, { includeHiddenElements: true })).toHaveLength(1);
    const bar = screen.getByRole("progressbar", { name: line });
    expect(bar.props.accessible).toBe(true);
    expect(screen.queryByText(line)).toBeNull();
  });

  it.each([
    ["seeks by screen reader once the audio is ready", AUDIO_PLAYER_STATE.PLAYING, 1],
    ["holds a screen reader's seek while the audio loads", AUDIO_PLAYER_STATE.LOADING, 0],
  ] as const)("%s", async (_, state, seeks) => {
    const view = makeView(state);
    await open(view);

    await fireEvent(screen.getByLabelText(t("a11y.quran.listen.seek")), "accessibilityAction", {
      nativeEvent: { actionName: "increment" },
    });
    expect(
      view.progress.kind === AUDIO_PROGRESS.TIME && view.progress.onSeek
    ).toHaveBeenCalledTimes(seeks);
  });

  it("keeps one seek gesture while only the time moves", async () => {
    const pan = jest.spyOn(Gesture, "Pan");
    const view = makeView();
    const { rerender } = await open(view);
    const built = pan.mock.calls.length;

    const later = { ...view, progress: { ...view.progress, position: DURATION / 2 } };
    await rerender(<OwnedSheet view={later} isOpen onClose={onClose} />);

    expect(pan.mock.calls.length).toBe(built);
    pan.mockRestore();
  });

  it("writes Paused alone under the title while paused", async () => {
    await open(makeView(AUDIO_PLAYER_STATE.PAUSED));

    expect(screen.getByText(t("audioPlayer.pausedOnly"))).toBeOnTheScreen();
    expect(screen.queryByText(t("audioPlayer.paused", { line: "Abdullah Al-Zahrani" }))).toBeNull();
  });

  it.each(PHONE_APP_PAIRS)(
    "runs the seek bar left to right on a $phone phone in a $app app",
    async ({ phone, app }) => {
      await renderWithTheme(<OwnedSheet view={makeView()} isOpen onClose={onClose} />, {
        isRTL: app === AppDirection.RTL,
      });

      const [, fill, thumb] = await layOutSpans(
        {
          style: { width: TRACK_WIDTH },
          children: [
            { style: onPhone(styleOf(AUDIO_PLAYER_PART.SEEK_FILL), phone) },
            { style: onPhone(styleOf(AUDIO_PLAYER_PART.SEEK_THUMB), phone) },
          ],
        },
        // The track is laid out left to right whatever the app's direction.
        AppDirection.LTR
      );

      expect(fill.left).toBeCloseTo(0);
      expect(fill.width).toBeCloseTo(TRACK_WIDTH * PROGRESS);
      expect(thumb.left + thumb.width / 2).toBeCloseTo(fill.left + fill.width);
    }
  );
});

describe("AudioPlayerSheet's listening options", () => {
  const THIS_DEVICE = t("audioPlayer.output.thisDevice");
  const OUTPUT_ROW = `${t("audioPlayer.output.title")}, ${THIS_DEVICE}`;
  const withOptions = (more: Partial<AudioViewFields> = {}) =>
    makeView(AUDIO_PLAYER_STATE.PLAYING, {
      speed: { rates: QURAN_PLAYBACK_RATES, rate: AUDIO_NORMAL_RATE, onSelect: jest.fn() },
      output: { name: THIS_DEVICE, elsewhere: false, onPick: jest.fn() },
      ...more,
    });
  // Until a speed is chosen, the row names it, as design N does.
  const SPEED_ROW = `${t("audioPlayer.speed.title")}, ${t("audioPlayer.speed.rate.1")}`;
  const openOptions = async (view: AudioPlayerView) => {
    await open(view);
    await userEvent.press(screen.getByLabelText(t("audioPlayer.options.title")));
  };

  it("leaves the control out when the audio offers no option", async () => {
    await open(makeView());

    expect(screen.queryByLabelText(t("audioPlayer.options.title"))).toBeNull();
  });

  it("draws the control as an icon, so no text of it can be cut short", async () => {
    await open(withOptions());

    const control = screen.getByLabelText(t("audioPlayer.options.title"));
    expect(control).toHaveAccessibleName(t("audioPlayer.options.title"));
    expect(screen.queryByText(t("audioPlayer.options.title"))).toBeNull();
  });

  it("lists Speed and Sound output in place, each with its value", async () => {
    await openOptions(withOptions());

    expect(screen.queryByText("Surah Al-Kahf")).toBeNull();
    expect(screen.getByLabelText(SPEED_ROW)).toBeOnTheScreen();
    expect(screen.getByLabelText(OUTPUT_ROW)).toBeOnTheScreen();
  });

  it("writes a chosen speed on the row as its number", async () => {
    const speed = { rates: QURAN_PLAYBACK_RATES, rate: 1.25, onSelect: jest.fn() } as const;
    await openOptions(withOptions({ speed }));

    const row = `${t("audioPlayer.speed.title")}, ${formatPlaybackSpeed(1.25, t)}`;
    expect(screen.getByLabelText(row)).toBeOnTheScreen();
    expect(screen.queryByLabelText(SPEED_ROW)).toBeNull();
  });

  it("saves the surah for later from the options, and says whether it is saved", async () => {
    const save = { saved: false, onToggle: jest.fn() };
    await openOptions(withOptions({ save }));

    const toggle = screen.getByRole("switch", { name: t("audioPlayer.saveForLater") });
    expect(toggle.props.accessibilityState).toMatchObject({ checked: false });
    await userEvent.press(toggle);
    expect(save.onToggle).toHaveBeenCalled();
  });

  it("opens the options for an audio that offers only Save", async () => {
    await openOptions(
      makeView(AUDIO_PLAYER_STATE.PLAYING, { save: { saved: true, onToggle: jest.fn() } })
    );

    const toggle = screen.getByRole("switch", { name: t("audioPlayer.saveForLater") });
    expect(toggle.props.accessibilityState).toMatchObject({ checked: true });
  });

  it("leaves Speed out for audio without speeds", async () => {
    await openOptions(withOptions({ speed: undefined }));

    expect(screen.queryByLabelText(SPEED_ROW)).toBeNull();
  });

  it("offers the speeds as one choice, keeps the pitch, and returns after one", async () => {
    const view = withOptions();
    await openOptions(view);
    await userEvent.press(screen.getByLabelText(SPEED_ROW));

    const radios = screen.getAllByRole("radio");
    expect(radios.map((radio) => radio.props.accessibilityLabel)).toEqual(
      QURAN_PLAYBACK_RATES.map(
        (rate) => `${formatPlaybackSpeed(rate, t)}, ${playbackSpeedWord(rate, t)}`
      )
    );
    const normal = QURAN_PLAYBACK_RATES.indexOf(AUDIO_NORMAL_RATE);
    expect(radios[normal].props.accessibilityState).toMatchObject({ selected: true });
    expect(screen.getByText(t("audioPlayer.speed.pitch"))).toBeOnTheScreen();

    await userEvent.press(radios[normal + 1]);
    expect(view.speed?.onSelect).toHaveBeenCalledWith(QURAN_PLAYBACK_RATES[normal + 1]);
    expect(screen.getByLabelText(SPEED_ROW)).toBeOnTheScreen();
  });

  it("goes back from a speed to the options, and from there to the player", async () => {
    await openOptions(withOptions());
    await userEvent.press(screen.getByLabelText(SPEED_ROW));

    await userEvent.press(screen.getByLabelText(t("audioPlayer.options.title")));
    expect(screen.getByLabelText(SPEED_ROW)).toBeOnTheScreen();
    await userEvent.press(screen.getByLabelText(t("common.back")));
    expect(screen.getByText("Surah Al-Kahf")).toBeOnTheScreen();
  });

  it("opens the system's picker from Sound output", async () => {
    const view = withOptions();
    await openOptions(view);

    await userEvent.press(screen.getByLabelText(OUTPUT_ROW));
    expect(view.output?.onPick).toHaveBeenCalledTimes(1);
  });

  it("states the output as a fact where the system has no picker", async () => {
    await openOptions(withOptions({ output: { name: THIS_DEVICE, elsewhere: false } }));

    const row = screen.getByLabelText(OUTPUT_ROW);
    expect(row.props.accessibilityHint).toBeUndefined();
    expect(row.props.onClick ?? row.props.onPress).toBeUndefined();
  });

  it("says where the sound plays while it plays on another screen", async () => {
    await open(withOptions({ output: { name: "Living Room", elsewhere: true } }));

    expect(
      screen.getByText(t("audioPlayer.output.playingOn", { name: "\u2068Living Room\u2069" }))
    ).toBeOnTheScreen();
  });

  it("holds the output's name apart, so Arabic text cannot reorder it", async () => {
    await act(() => i18n.changeLanguage(AppLocale.AR));
    try {
      await open(withOptions({ output: { name: "Living Room", elsewhere: true } }));

      expect(screen.getByText(/\u2068Living Room\u2069/)).toBeOnTheScreen();
    } finally {
      await act(() => i18n.changeLanguage(AppLocale.EN));
    }
  });

  it("writes Arabic speeds in the app's digits, without a Latin sign", async () => {
    await act(() => i18n.changeLanguage(AppLocale.AR));
    try {
      await openOptions(withOptions());
      await userEvent.press(screen.getByText(i18n.t("audioPlayer.speed.title")));

      // The digits follow the app's numeral setting, as every number does.
      const rate = formatPlaybackSpeed(1.25, t);
      expect(rate).not.toMatch(/×/);
      expect(screen.getByText(rate)).toBeOnTheScreen();
      expect(screen.getByText(playbackSpeedWord(AUDIO_NORMAL_RATE, t))).toBeOnTheScreen();
      expect(screen.queryByText(/×/)).toBeNull();
    } finally {
      await act(() => i18n.changeLanguage(AppLocale.EN));
    }
  });

  it("opens the timer from its control and sets a length", async () => {
    await open(makeView(AUDIO_PLAYER_STATE.PLAYING, { timer: TIMER_ITEM.SURAH }));
    await userEvent.press(screen.getByTestId(TIMER_PART.CONTROL));
    await userEvent.press(
      screen.getByRole("radio", { name: t("audioPlayer.timer.minutes", { count: 15 }) })
    );

    expect(usePlaybackTimerStore.getState().timer).toEqual(
      expect.objectContaining({ kind: TIMER_KIND.MINUTES, minutes: 15 })
    );
    // Back on the player, its line says what is left.
    expect(screen.getByTestId(TIMER_PART.LINE)).toHaveTextContent(
      t("audioPlayer.timer.left", { count: 15 }),
      { exact: false }
    );
  });

  it("goes back from the timer to the player", async () => {
    await open(makeView(AUDIO_PLAYER_STATE.PLAYING, { timer: TIMER_ITEM.SURAH }));
    await userEvent.press(screen.getByTestId(TIMER_PART.CONTROL));
    await userEvent.press(screen.getByRole("button", { name: t("common.back") }));
    expect(screen.getByTestId(TIMER_PART.CONTROL)).toBeOnTheScreen();
  });

  it("offers no timer for audio that failed", async () => {
    await open(failedView({ ...sheetFields(), timer: TIMER_ITEM.SURAH }));
    expect(screen.queryByTestId(TIMER_PART.CONTROL)).toBeNull();
  });
});

describe("AudioPlayerSheet with the setting controls hidden", () => {
  const READER = [AUDIO_CONTROL.SET_TIMER, AUDIO_CONTROL.SET_SPEED] as const;
  const output = { name: t("audioPlayer.output.thisDevice"), elsewhere: false, onPick: jest.fn() };
  const reading = (rate: number) =>
    makeView(AUDIO_PLAYER_STATE.PLAYING, {
      timer: TIMER_ITEM.SURAH,
      speed: { rates: QURAN_PLAYBACK_RATES, rate, onSelect: jest.fn() },
      output,
    });
  const openHidden = (view: AudioPlayerView) =>
    renderWithTheme(<OwnedSheet view={view} isOpen onClose={onClose} hides={READER} />);
  const speedRow = () => screen.queryByText(t("audioPlayer.speed.title"));
  const toOptions = () => userEvent.press(screen.getByLabelText(t("audioPlayer.options.title")));

  it("offers no way to set a timer", async () => {
    await openHidden(reading(AUDIO_NORMAL_RATE));
    expect(screen.queryByTestId(TIMER_PART.CONTROL)).toBeNull();
    expect(screen.queryByTestId(TIMER_PART.LINE)).toBeNull();
  });

  it("still shows a running timer, with its cancel", async () => {
    usePlaybackTimerStore.getState().setMinutes(15, TIMER_ITEM.SURAH);
    await openHidden(reading(AUDIO_NORMAL_RATE));
    expect(screen.queryByTestId(TIMER_PART.CONTROL)).toBeNull();
    expect(screen.getByTestId(TIMER_PART.LINE)).toHaveTextContent(
      t("audioPlayer.timer.left", { count: 15 }),
      { exact: false }
    );
    await userEvent.press(screen.getByRole("button", { name: t("audioPlayer.timer.cancel") }));
    expect(usePlaybackTimerStore.getState().timer).toBeNull();
  });

  it("leaves Speed out at the normal speed", async () => {
    await openHidden(reading(AUDIO_NORMAL_RATE));
    await toOptions();
    expect(speedRow()).toBeNull();
    expect(screen.getByText(t("audioPlayer.output.title"))).toBeOnTheScreen();
  });

  it("keeps Speed at any other speed, so the reader can put it back", async () => {
    await openHidden(reading(1.25));
    await toOptions();
    expect(speedRow()).toBeOnTheScreen();
  });

  // The row of the extras, the timer and the options control.
  const settingsRow = () => {
    let row = screen.getByTestId(AUDIO_PLAYER_PART.OPTIONS).parent;
    while (row && StyleSheet.flatten(row.props.style)?.flexDirection !== "row") row = row.parent;
    return StyleSheet.flatten(row?.props.style);
  };

  it("sets the lone options control under the play button", async () => {
    await openHidden({ ...reading(AUDIO_NORMAL_RATE), extras: [] });
    expect(settingsRow()).toMatchObject({ justifyContent: "center" });
  });

  it("leaves the row where it was where nothing is hidden", async () => {
    await open({ ...reading(AUDIO_NORMAL_RATE), extras: [], timer: undefined });
    expect(settingsRow()?.justifyContent).toBeUndefined();
  });

  it("keeps both controls where nothing is hidden", async () => {
    await open(reading(AUDIO_NORMAL_RATE));
    expect(screen.getByTestId(TIMER_PART.CONTROL)).toBeOnTheScreen();
    await toOptions();
    expect(speedRow()).toBeOnTheScreen();
  });
});
