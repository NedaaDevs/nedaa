import { act, fireEvent, screen, userEvent, within } from "@testing-library/react-native";
import { createContext, createRef, type ComponentProps, type ReactNode } from "react";
import { Pressable, StyleSheet } from "react-native";

import {
  AudioPlayer,
  type AudioPlayerHandle,
  type AudioPlayerHost,
} from "@/components/audio/AudioPlayer";
import FullChrome, {
  FULL_CHROME_PART,
  type ChromeActions,
} from "@/components/quran/engine/chrome/FullChrome";
import SimpleChrome, { SIMPLE_CHROME_PART } from "@/components/quran/engine/chrome/SimpleChrome";
import { TRAY_PART } from "@/components/quran/engine/chrome/Tray";
import { PaperTheme } from "@/components/quran/engine/PaperTheme";
import { ACTIONSHEET_PART } from "@/components/ui/actionsheet";
import { ICON_SIZES } from "@/components/ui/icon/sizing";
import { Pressable as Control } from "@/components/ui/pressable";
import {
  AUDIO_HIDES_IN_READER,
  AUDIO_PLAYER_CONTROL_SIZE,
  AUDIO_PLAYER_PART,
  AUDIO_PLAYER_PLACEMENT,
  AUDIO_PLAYER_SIZE,
  AUDIO_PLAYER_STATE,
  AUDIO_PROGRESS,
  AUDIO_SOURCE,
} from "@/constants/AudioPlayer";
import { NEDAA_DARK, NEDAA_LIGHT } from "@/constants/Palette";
import { QURAN_PLAY_ERROR } from "@/constants/QuranListen";
import { SHEET_CHROME_PART } from "@/constants/SheetChrome";
import { AppMode } from "@/enums/app";
import { AutoScrollSpeed, QuranTheme, type QuranThemeType } from "@/enums/quran";
import { TrayItem } from "@/enums/quranReader";
import i18n from "@/localization/i18n";
import { usePreferencesStore } from "@/stores/preferences";
import { useQuranAudioStore } from "@/stores/quranAudio";
import { failedView, liveView } from "@/test-helpers/audioPlayerView";
import { BottomSheetModalProvider } from "@/test-helpers/bottomSheetMock";
import { hostNodesIn, styleOf } from "@/test-helpers/text";
import { renderWithTheme, type TestTheme } from "@/test-helpers/theme";
import { type AudioLiveState, type AudioPlayerView, type AudioSource } from "@/types/audioPlayer";
import { QURAN_PLAYER_STATE } from "@/types/quran-audio";
import { CHROME_HIDE_AFTER_MS } from "@/utils/readerGestures";
import { PHONE, WINDOWS, setWindow } from "@/test-helpers/window";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("@/hooks/useHaptic", () => jest.requireActual("@/test-helpers/hapticMock"));
jest.mock("@gorhom/bottom-sheet", () => jest.requireActual("@/test-helpers/bottomSheetMock"));
jest.mock("react-native-safe-area-context", () =>
  jest.requireActual("@/test-helpers/safeAreaMock")
);
jest.mock("@/hooks/useScreenReader", () => ({ useScreenReader: jest.fn(() => false) }));
jest.mock("@/hooks/useReducedMotion", () => ({ useReducedMotion: jest.fn(() => false) }));
jest.mock("@/services/quran-engine/engineAtlas", () =>
  jest.requireActual("@/test-helpers/engineAtlasMock")
);
jest.mock("@/components/quran/sheets/ReaderBottomSheet", () => ({
  __esModule: true,
  default: ({ open, children }: { open?: boolean; children: ReactNode }) =>
    open === false ? null : children,
}));
jest.mock("@/app/quran-browse", () => ({ BrowseIndex: () => null }));
const MockFocus = createContext(true);
jest.mock("expo-router", () => ({
  useIsFocused: () => jest.requireActual<typeof import("react")>("react").useContext(MockFocus),
}));
// The real view chooser runs over these sources. With `fromStore`, the
// Quran view shows exactly while the store says the reader's player shows.
const mockViews: { quran: AudioPlayerView | null; athkar: AudioPlayerView | null } = {
  quran: null,
  athkar: null,
};
const mockFromStore = { on: false };
// The store's Quran states, as the view's states.
const mockStoreView = (shows: boolean, failed: boolean, state: string) => {
  if (!mockFromStore.on) return mockViews.quran;
  if (!shows) return null;
  if (failed) return failedView({ source: AUDIO_SOURCE.QURAN, title: "Al-Kahf" });
  if (state === QURAN_PLAYER_STATE.LOADING)
    return playing(AUDIO_SOURCE.QURAN, AUDIO_PLAYER_STATE.LOADING);
  if (state === QURAN_PLAYER_STATE.PAUSED)
    return playing(AUDIO_SOURCE.QURAN, AUDIO_PLAYER_STATE.PAUSED);
  return playing(AUDIO_SOURCE.QURAN);
};
jest.mock("@/hooks/useQuranPlayerView", () => {
  const audio = jest.requireActual<typeof import("@/stores/quranAudio")>("@/stores/quranAudio");
  return {
    useQuranPlayerView: () => {
      const shows = audio.useQuranAudioStore(audio.quranPlayerShows);
      const failed = audio.useQuranAudioStore((s) => s.playError != null);
      const state = audio.useQuranAudioStore((s) => s.playerState);
      return mockStoreView(shows, failed, state);
    },
  };
});
jest.mock("@/hooks/useAthkarPlayerView", () => ({ useAthkarPlayerView: () => mockViews.athkar }));
jest.mock("@/hooks/useAudioOutput", () => ({
  useAudioOutput: () => ({ name: null, elsewhere: false, onPick: () => {} }),
}));
jest.mock("@/components/ui/pressable", () => {
  const actual = jest.requireActual<typeof import("@/components/ui/pressable")>(
    "@/components/ui/pressable"
  );
  return {
    ...actual,
    Pressable: jest.fn((props: ComponentProps<typeof actual.Pressable>) => (
      <actual.Pressable {...props} />
    )),
  };
});

const ENGINE_TAP = "engine-tap";
const QUIET_MS = 1000;

const playing = (source: AudioSource, state: AudioLiveState = AUDIO_PLAYER_STATE.PLAYING) =>
  liveView(state, {
    source,
    title: "Al-Kahf",
    progress: { kind: AUDIO_PROGRESS.ITEMS, fraction: 0.5, caption: "Half" },
  });

// The screen's wiring: one player around the bars. Listen opens its sheet
// while its row shows, and otherwise recites the page, as the reader does.
const recitePage = jest.fn();
const handle = createRef<AudioPlayerHandle>();
const host = (slot: AudioPlayerHost) => (
  <AudioPlayer
    ref={handle}
    placement={AUDIO_PLAYER_PLACEMENT.TRAY}
    hides={AUDIO_HIDES_IN_READER}
    {...slot}
  />
);
const chromeActions = (): ChromeActions => ({
  onBack: jest.fn(),
  tray: {
    [TrayItem.INDEX]: jest.fn(),
    [TrayItem.LISTEN]: () => {
      if (!handle.current?.open()) recitePage();
    },
  },
  player: host,
  openPlayer: () => handle.current?.open() ?? false,
});

const page = (onTap: () => void) => (
  <Pressable
    testID={ENGINE_TAP}
    accessibilityRole="button"
    accessibilityLabel="page"
    onPress={onTap}
  />
);

const wait = (ms: number) => act(() => jest.advanceTimersByTime(ms));
const user = () => userEvent.setup({ advanceTimers: jest.advanceTimersByTime });

const renderFull = async () => {
  await renderWithTheme(
    <FullChrome
      page={42}
      quranTheme={QuranTheme.LIGHT}
      onTurn={jest.fn()}
      onGoTo={jest.fn()}
      actions={chromeActions()}>
      {page}
    </FullChrome>
  );
  await wait(QUIET_MS);
};

/** One clean tap on the page shows the bars. */
const tap = async () => {
  const touch = (kind: string) =>
    fireEvent(screen.getByTestId(FULL_CHROME_PART.PAGE), kind, {
      nativeEvent: { pageX: 100, pageY: 100, touches: kind === "touchEnd" ? [] : [{}] },
    });
  await touch("touchStart");
  await wait(80);
  await touch("touchEnd");
  await fireEvent.press(screen.getByTestId(ENGINE_TAP));
};

const listen = () => screen.getByTestId(`${TRAY_PART.ACTIONS}-${TrayItem.LISTEN}`);
const sheetOpen = () => screen.queryByLabelText("Half") !== null;
// The open sheet hides the tray from a screen reader; the tray is still up.
const trayShown = () =>
  screen.queryByTestId(TRAY_PART.FRAME, { includeHiddenElements: true }) !== null;

beforeEach(() => {
  jest.useFakeTimers();
  mockViews.quran = null;
  mockViews.athkar = null;
  mockFromStore.on = false;
  recitePage.mockClear();
  useQuranAudioStore.getState().resetPlayback();
  usePreferencesStore.setState({ largeControls: false });
});

afterEach(() => {
  jest.useRealTimers();
});

describe("the reader's player in Full view", () => {
  it("places the player below the tray in an expanded window", async () => {
    await setWindow(WINDOWS.pixelFold);
    try {
      mockViews.quran = playing(AUDIO_SOURCE.QURAN);
      await renderFull();
      await tap();

      const foot = screen.getByTestId(FULL_CHROME_PART.FOOT);
      const tray = screen.getByTestId(TRAY_PART.FRAME);
      const player = screen.getByTestId(AUDIO_PLAYER_PART.BAR);
      expect(foot).toHaveStyle({ position: "absolute", bottom: 0 });
      expect(foot).toContainElement(player);
      expect(tray).not.toContainElement(player);
      expect(
        within(foot).getAllByTestId(new RegExp(`^(${TRAY_PART.FRAME}|${AUDIO_PLAYER_PART.BAR})$`))
      ).toEqual([tray, player]);
    } finally {
      await setWindow(PHONE);
    }
  });

  it("opens the sheet from Listen while a recitation shows, past the hide timer", async () => {
    mockViews.quran = playing(AUDIO_SOURCE.QURAN);
    await renderFull();
    await tap();

    await user().press(listen());
    expect(sheetOpen()).toBe(true);

    await wait(CHROME_HIDE_AFTER_MS * 2);
    expect(sheetOpen()).toBe(true);
    expect(trayShown()).toBe(true);
  });

  it("holds the bars while the bar's sheet is open, and hides them once it closes", async () => {
    mockViews.quran = playing(AUDIO_SOURCE.QURAN);
    await renderFull();
    await tap();

    await user().press(screen.getByTestId(AUDIO_PLAYER_PART.BAR_BODY));
    await wait(CHROME_HIDE_AFTER_MS);
    expect(sheetOpen()).toBe(true);
    expect(trayShown()).toBe(true);

    await user().press(screen.getByLabelText(i18n.t("common.close")));
    expect(sheetOpen()).toBe(false);
    await wait(CHROME_HIDE_AFTER_MS);
    expect(trayShown()).toBe(false);
  });

  // Listen names what a press does, so it follows the row the tray draws.
  it("keeps Listen as Listen while Athkar's audio plays, with no row to open", async () => {
    mockViews.quran = failedView({ source: AUDIO_SOURCE.QURAN });
    mockViews.athkar = playing(AUDIO_SOURCE.ATHKAR);
    await renderFull();
    await tap();

    expect(screen.queryByTestId(AUDIO_PLAYER_PART.BAR)).toBeNull();
    expect(listen()).toHaveProp("accessibilityLabel", i18n.t("quran.ayahSheet.listen"));
    await user().press(listen());
    expect(sheetOpen()).toBe(false);
    expect(recitePage).toHaveBeenCalledTimes(1);
  });
});

describe("the reader's player in Simple view", () => {
  const simple = () => (
    <SimpleChrome
      page={42}
      quranTheme={QuranTheme.LIGHT}
      onGoTo={jest.fn()}
      actions={chromeActions()}>
      {page}
    </SimpleChrome>
  );

  // The row lives from the play request to the end, one node at the bar's
  // height: the page lays out again only when a recitation starts or ends.
  it("keeps one player row from the request to the stop, through pause and loading", async () => {
    mockFromStore.on = true;
    await renderWithTheme(simple());
    const row = () => screen.queryByTestId(SIMPLE_CHROME_PART.PLAYER_ROW);
    expect(row()).toBeNull();

    const store = (next: Partial<ReturnType<typeof useQuranAudioStore.getState>>) =>
      act(async () => useQuranAudioStore.setState(next));
    await store({ currentSurah: 18, currentAyah: 1, playerState: QURAN_PLAYER_STATE.LOADING });
    const first = row();
    expect(first).not.toBeNull();
    const card = StyleSheet.flatten(screen.getByTestId(AUDIO_PLAYER_PART.BAR_CARD).props.style);
    expect(card.minHeight).toBe(AUDIO_PLAYER_SIZE.BAR_HEIGHT);

    for (const playerState of [
      QURAN_PLAYER_STATE.PLAYING,
      QURAN_PLAYER_STATE.PAUSED,
      QURAN_PLAYER_STATE.PLAYING,
      QURAN_PLAYER_STATE.LOADING,
    ]) {
      await store({ playerState });
      expect(row()).toBe(first);
    }
    await store({
      playerState: QURAN_PLAYER_STATE.IDLE,
      playError: { surah: 18, kind: QURAN_PLAY_ERROR.STREAM },
    });
    expect(row()).toBe(first);

    await act(async () => useQuranAudioStore.getState().resetPlayback());
    expect(row()).toBeNull();
  });
});

describe("larger reader controls", () => {
  const controlProps = (label: string) =>
    jest.mocked(Control).mock.calls.findLast(([props]) => props.accessibilityLabel === label)?.[0];

  const iconWidth = (node: ReturnType<typeof screen.getByRole>) =>
    Number(hostNodesIn(node).find(({ props }) => props.bbWidth !== undefined)?.props.bbWidth);

  it("uses the Pressable defaults for auto-scroll until larger controls are enabled", async () => {
    const autoPlay = i18n.t("a11y.quran.autoScrollPlay");
    const autoScroll = {
      pace: AutoScrollSpeed.SLOW,
      playing: false,
      disabled: false,
      onPlayingChange: jest.fn(),
      onPaceChange: jest.fn(),
    };
    await renderWithTheme(
      <SimpleChrome
        page={42}
        quranTheme={QuranTheme.LIGHT}
        onGoTo={jest.fn()}
        actions={chromeActions()}
        autoScroll={autoScroll}>
        {page}
      </SimpleChrome>,
      { isRTL: true }
    );

    const radios = screen.getAllByRole("radio");
    const toggle = screen.getByRole("button", { name: autoPlay });
    for (const control of [toggle, ...radios]) {
      const label = control.props.accessibilityLabel;
      expect(controlProps(label)).toBeDefined();
      expect(controlProps(label)?.minHeight).toBeUndefined();
      expect(controlProps(label)?.minWidth).toBeUndefined();
      expect(styleOf(control)).toMatchObject({ minHeight: 44, minWidth: 44 });
    }

    await act(() => usePreferencesStore.getState().setLargeControls(true));
    expect(controlProps(autoPlay)?.minHeight).toBe("$12");
    expect(controlProps(autoPlay)?.minWidth).toBe("$12");
    for (const radio of radios) {
      expect(controlProps(radio.props.accessibilityLabel)?.minHeight).toBe("$12");
    }
  });

  it.each([AUDIO_PLAYER_PLACEMENT.DOCK, AUDIO_PLAYER_PLACEMENT.TRAY])(
    "keeps the %s's default bar and sheet sizes when the reader preference is on",
    async (placement) => {
      usePreferencesStore.getState().setLargeControls(true);
      mockViews.quran = {
        ...playing(AUDIO_SOURCE.QURAN),
        previous: { label: "Previous", onPress: jest.fn() },
        next: { label: "Next", onPress: jest.fn() },
      };
      await renderWithTheme(<AudioPlayer placement={placement} />);

      for (const label of [i18n.t("audioPlayer.pause"), i18n.t("common.stop")]) {
        const control = screen.getByRole("button", { name: label });
        expect(styleOf(control)).toMatchObject({
          width: AUDIO_PLAYER_SIZE.CONTROL,
          height: AUDIO_PLAYER_SIZE.CONTROL,
        });
        expect(iconWidth(control)).toBe(ICON_SIZES.md);
      }

      await user().press(screen.getByTestId(AUDIO_PLAYER_PART.BAR_BODY));
      const play = screen.getByTestId(AUDIO_PLAYER_PART.PLAY);
      expect(styleOf(play)).toMatchObject({
        width: AUDIO_PLAYER_SIZE.PLAY,
        height: AUDIO_PLAYER_SIZE.PLAY,
      });
      expect(iconWidth(play)).toBe(ICON_SIZES["3xl"]);
      for (const label of ["Previous", "Next"]) {
        const step = screen.getByRole("button", { name: label });
        expect(styleOf(step)).toMatchObject({
          width: AUDIO_PLAYER_SIZE.STEP,
          height: AUDIO_PLAYER_SIZE.STEP,
        });
        expect(iconWidth(step)).toBe(ICON_SIZES.xl);
      }
    }
  );

  it("grows the buttons and icons in the bar and sheet when opted in", async () => {
    const pause = i18n.t("audioPlayer.pause");
    const previous = i18n.t("a11y.quran.listen.prevSurah");
    const next = i18n.t("a11y.quran.listen.nextSurah");
    mockViews.quran = {
      ...playing(AUDIO_SOURCE.QURAN),
      previous: { label: previous, onPress: jest.fn() },
      next: { label: next, onPress: jest.fn() },
    };
    await renderWithTheme(<AudioPlayer controlSize={AUDIO_PLAYER_CONTROL_SIZE.LARGE} />, {
      isRTL: true,
    });
    expect(controlProps(pause)?.width).toBe("$12");
    expect(controlProps(i18n.t("common.stop"))?.width).toBe("$12");
    for (const name of [pause, i18n.t("common.stop")]) {
      const control = screen.getByRole("button", { name });
      expect(styleOf(control)).toMatchObject({ width: 48, height: 48 });
      expect(iconWidth(control)).toBe(ICON_SIZES.lg);
    }

    await user().press(screen.getByTestId(AUDIO_PLAYER_PART.BAR_BODY));
    const play = screen.getByTestId(AUDIO_PLAYER_PART.PLAY);
    expect(controlProps(pause)?.width).toBe("$20");
    expect(styleOf(play)).toMatchObject({ width: 80, height: 80 });
    expect(iconWidth(play)).toBeGreaterThan(ICON_SIZES["3xl"]);
    for (const label of [previous, next]) {
      expect(controlProps(label)?.width).toBe("$16");
      const step = screen.getByRole("button", { name: label });
      expect(styleOf(step)).toMatchObject({ width: 64, height: 64 });
      expect(iconWidth(step)).toBe(ICON_SIZES["2xl"]);
    }
  });
});

// The reader draws its bars in the page's scheme; gorhom draws the sheet at
// the app's root, in the phone's. The player's sheet must keep the page's.
describe("the reader's player sheet over the page", () => {
  const hidden = { includeHiddenElements: true };
  const colourOf = (testID: string) =>
    StyleSheet.flatten(screen.getByTestId(testID, hidden).props.style).backgroundColor;

  it.each([
    [AppMode.DARK, QuranTheme.LIGHT, NEDAA_LIGHT],
    [AppMode.LIGHT, QuranTheme.DARK, NEDAA_DARK],
  ] as [TestTheme, QuranThemeType, typeof NEDAA_LIGHT][])(
    "draws the sheet in the page's scheme: phone %s, page %s",
    async (phone, paper, palette) => {
      mockViews.quran = playing(AUDIO_SOURCE.QURAN);
      await renderWithTheme(
        <BottomSheetModalProvider>
          <PaperTheme quranTheme={paper}>
            <FullChrome
              page={42}
              quranTheme={paper}
              onTurn={jest.fn()}
              onGoTo={jest.fn()}
              actions={chromeActions()}>
              {page}
            </FullChrome>
          </PaperTheme>
        </BottomSheetModalProvider>,
        { theme: phone }
      );
      await wait(QUIET_MS);
      await tap();

      await user().press(listen());
      expect(sheetOpen()).toBe(true);

      expect(colourOf(SHEET_CHROME_PART.BACKGROUND)).toBe(palette.raised.hex);
      expect(colourOf(ACTIONSHEET_PART.GRABBER)).toBe(palette.handle.hex);
      const body = screen.getByTestId(ACTIONSHEET_PART.BODY, hidden);
      const title = within(body).getByText("Al-Kahf", hidden);
      expect(StyleSheet.flatten(title.props.style).color).toBe(palette.fg.hex);
    }
  );
});
