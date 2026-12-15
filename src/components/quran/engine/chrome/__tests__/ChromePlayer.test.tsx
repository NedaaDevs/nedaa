import { act, fireEvent, screen, userEvent } from "@testing-library/react-native";
import { createContext, createRef, type ReactNode } from "react";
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
import {
  AUDIO_HIDES_IN_READER,
  AUDIO_PLAYER_PART,
  AUDIO_PLAYER_PLACEMENT,
  AUDIO_PLAYER_STATE,
  AUDIO_PROGRESS,
  AUDIO_SOURCE,
} from "@/constants/AudioPlayer";
import { QuranTheme } from "@/enums/quran";
import { TrayItem } from "@/enums/quranReader";
import i18n from "@/localization/i18n";
import { liveView } from "@/test-helpers/audioPlayerView";
import { renderWithTheme } from "@/test-helpers/theme";
import { type AudioLiveState, type AudioPlayerView, type AudioSource } from "@/types/audioPlayer";
import { CHROME_HIDE_AFTER_MS } from "@/utils/readerGestures";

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
const mockView: { current: AudioPlayerView | null } = { current: null };
jest.mock("@/hooks/useAudioPlayerView", () => ({ useAudioPlayerView: () => mockView.current }));

const ENGINE_TAP = "engine-tap";
const QUIET_MS = 1000;

const playing = (source: AudioSource, state: AudioLiveState = AUDIO_PLAYER_STATE.PLAYING) =>
  liveView(state, {
    source,
    title: "Al-Kahf",
    progress: { kind: AUDIO_PROGRESS.ITEMS, fraction: 0.5, caption: "Half" },
  });

// The screen's wiring: one player around the bars, and Listen opens it.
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
  tray: { [TrayItem.INDEX]: jest.fn(), [TrayItem.LISTEN]: () => void handle.current?.open() },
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
  mockView.current = null;
});

afterEach(() => {
  jest.useRealTimers();
});

describe("the reader's player in Full view", () => {
  it("opens the sheet from Listen while a recitation shows, past the hide timer", async () => {
    mockView.current = playing(AUDIO_SOURCE.QURAN);
    await renderFull();
    await tap();

    await user().press(listen());
    expect(sheetOpen()).toBe(true);

    await wait(CHROME_HIDE_AFTER_MS * 2);
    expect(sheetOpen()).toBe(true);
    expect(trayShown()).toBe(true);
  });

  it("holds the bars while the bar's sheet is open, and hides them once it closes", async () => {
    mockView.current = playing(AUDIO_SOURCE.QURAN);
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
    mockView.current = playing(AUDIO_SOURCE.ATHKAR);
    await renderFull();
    await tap();

    expect(screen.queryByTestId(AUDIO_PLAYER_PART.BAR)).toBeNull();
    expect(listen()).toHaveProp("accessibilityLabel", i18n.t("quran.ayahSheet.listen"));
    let opened: boolean | undefined;
    await act(() => {
      opened = handle.current?.open();
    });
    expect(opened).toBe(false);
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

  // The row keeps its room from the play request to the end: the page lays
  // out again only when a recitation starts or ends.
  it("keeps the player row's frame through pause, resume and loading", async () => {
    mockView.current = playing(AUDIO_SOURCE.QURAN);
    const { rerender } = await renderWithTheme(simple());
    const frame = () =>
      StyleSheet.flatten(screen.getByTestId(SIMPLE_CHROME_PART.PLAYER_ROW).props.style);
    const first = frame();
    expect(first.minHeight).toBeGreaterThan(0);

    for (const state of [
      AUDIO_PLAYER_STATE.PAUSED,
      AUDIO_PLAYER_STATE.PLAYING,
      AUDIO_PLAYER_STATE.LOADING,
      AUDIO_PLAYER_STATE.PLAYING,
    ] as const) {
      mockView.current = playing(AUDIO_SOURCE.QURAN, state);
      await rerender(simple());
      expect(frame()).toEqual(first);
    }

    mockView.current = null;
    await rerender(simple());
    expect(screen.queryByTestId(SIMPLE_CHROME_PART.PLAYER_ROW)).toBeNull();
  });
});
