import { act, fireEvent, screen, userEvent, waitFor, within } from "@testing-library/react-native";
import * as EnginePageModule from "@/components/quran/engine/EnginePage";
import { cloneElement, type ReactElement, type ReactNode } from "react";
import { AccessibilityInfo, Platform, StyleSheet, Text } from "react-native";
import { DEFAULTS } from "@quran.ws/qvp-react-native";
import { State } from "react-native-gesture-handler";
import { fireGestureHandler, getByGestureTestId } from "react-native-gesture-handler/jest-utils";

import EngineReader from "@/components/quran/engine/EngineReader";
import { AUTO_SCROLL_PART } from "@/components/quran/engine/chrome/EngineAutoScrollControl";
import { ENGINE_PAGE_FOOT } from "@/components/quran/engine/EnginePage";
import {
  ENGINE_SLIDER,
  ENGINE_SLIDER_ACTION,
} from "@/components/quran/engine/chrome/EnginePageSlider";
import { BARS_ARRIVAL_MS, FULL_CHROME_PART } from "@/components/quran/engine/chrome/FullChrome";
import type { ReaderListening } from "@/components/quran/engine/chrome/ReaderListeningSection";
import { SIMPLE_CHROME_PART } from "@/components/quran/engine/chrome/SimpleChrome";
import { TRAY_PART } from "@/components/quran/engine/chrome/Tray";
import { bodySwipeId } from "@/components/quran/engine/BodySwipe";
import { PAGE_TRACK_SWIPE_ID } from "@/components/quran/engine/PageTrack";
import { pageTapId } from "@/components/quran/engine/usePageTap";
import { HIDE_AYAHS_BAR } from "@/components/quran/engine/hide/HideAyahsBar";
import { ENGINE_PAGE_SIZE_CHOICE } from "@/components/quran/engine/EnginePageSizeChoice";
import { ACTIONSHEET_PART } from "@/components/ui/actionsheet";
import {
  ENGINE_READER_PART,
  ENGINE_TEXT_GESTURE,
} from "@/components/quran/engine/EngineReaderBody";
import { AppMode, PlatformType, TextSize } from "@/enums/app";
import {
  AutoScrollSpeed,
  DownloadStatus,
  MushafVersion,
  QuranTheme,
  ReaderViewMode,
  ScrollDirection,
  type QuranThemeType,
} from "@/enums/quran";
import {
  EngineMushaf,
  EnginePageSize,
  HIDE_MASK_MODE,
  PAGE_ARRIVAL,
  PageTone,
  type PageArrival,
  ReaderView,
  RecitedPlace,
  RecitationFollowLevel,
} from "@/enums/quranReader";
import { NIGHT_PAPER } from "@/utils/engineTheme";
import { formatNumberToLocale } from "@/utils/number";
import { localizedSurahName } from "@/utils/surahName";
import { juzForPage } from "@/utils/juz";
import { surahForPage } from "@/services/quran-engine/engineAtlas";
import i18n from "@/localization/i18n";
import { usePreferencesStore } from "@/stores/preferences";
import { quranAudioPlayer } from "@/services/quran-audio/quranAudioPlayer";
import { useQuranAudioStore } from "@/stores/quranAudio";
import { playState } from "@/test-helpers/quranRecitation";
import { storedPageFor } from "@/utils/mushafAddress";
import { useQuranStore } from "@/stores/quran";
import { useQuranReaderStore } from "@/stores/quranReader";
import { longPressPage, touchPage } from "@/test-helpers/ayahPress";
import { getEnginePageIndex, pageIndexOf } from "@/test-helpers/engineAtlasMock";
import { setShownMushaf } from "@/services/quran-engine/shownMushaf";
import { holdHydration } from "@/test-helpers/hydration";
import { DECORATION, NONE, engineHit, qvpApi, resetQvpApi } from "@/test-helpers/qvpMock";
import {
  fireTouchDown,
  fireTouchLift,
  dragGesture,
  LIFT_ORDER,
  marginTouch,
  tapGesture,
  splitTapPagePart,
  tapPagePart,
  TOUCH_AT,
  touchTap,
  type LiftOrder,
} from "@/test-helpers/pageTap";
import { fireBarsLayout, layOutBars } from "@/test-helpers/readerBars";
import { hostNodesIn, styleOf, type HostElement } from "@/test-helpers/text";
import { renderWithTheme, type TestTheme } from "@/test-helpers/theme";
import { PHONE as WINDOW, setWindow } from "@/test-helpers/window";
import config from "../../../../../tamagui.config";
import {
  CHROME_HIDE_AFTER_MS,
  DOUBLE_TAP_GAP_MS,
  TAP_MAX_MS,
  PAGE_TAP_PART,
  TAP_SETTLE_MS,
  type PageTapPart,
} from "@/utils/readerGestures";
import { BACK_PILL_MS, LANDING_MARK_MS, PLACE_DWELL_MS } from "@/constants/QuranEngine";
import { PAGE_A11Y_PART, pageA11yId } from "@/utils/pageA11yOrder";
import { AUTO_SCROLL_AWAKE_TAG } from "@/constants/Quran";
import type { MutashabihatGroup } from "@/types/mutashabihat";
import type { AyahJump } from "@/components/quran/engine/sheet/pagePress";
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";

jest.mock("@quran.ws/qvp-react-native", () => jest.requireActual("@/test-helpers/qvpMock"));
jest.mock("react-native-safe-area-context", () =>
  jest.requireActual("@/test-helpers/safeAreaMock")
);
jest.mock("react-native-reanimated", () => {
  const mock = jest.requireActual("@/test-helpers/reanimatedMock");
  const { FlatList } = jest.requireActual("react-native");
  return { ...mock, __esModule: true, default: { ...mock.default, FlatList } };
});
let mockReduceMotion = false;
const mockAutoScroll = jest.fn();
const mockJumpTo = jest.fn();
// The ayah sheet's Go to, as the open sheet holds it.
let mockSheetGoTo: ((jump: AyahJump) => void) | null = null;
jest.mock("@/components/quran/engine/sheet/showPressSheet", () => {
  const actual = jest.requireActual<
    typeof import("@/components/quran/engine/sheet/showPressSheet")
  >("@/components/quran/engine/sheet/showPressSheet");
  return {
    showPressSheet: (...args: Parameters<typeof actual.showPressSheet>) => {
      mockSheetGoTo = args[3].onGoTo;
      return actual.showPressSheet(...args);
    },
  };
});
jest.mock("@/hooks/useReducedMotion", () => ({ useReducedMotion: () => mockReduceMotion }));
// The column's movement and live offset, as the list reports them.
let mockMoving: { set: (next: boolean) => void };
let mockLive: { offset: { set: (offset: number) => void }; start: number };
jest.mock("@/hooks/useAutoScroll", () => {
  const { useSharedValue } = jest.requireActual("@/test-helpers/reanimatedMock");
  return {
    useAutoScroll: (params: { initialOffset: number }) => {
      mockAutoScroll(params);
      const liveOffset = useSharedValue(params.initialOffset);
      mockLive = { offset: liveOffset, start: params.initialOffset };
      return {
        jumpTo: mockJumpTo,
        liveOffset,
        layoutH: useSharedValue(0),
        interacting: (mockMoving = useSharedValue(false)),
      };
    },
  };
});
jest.mock("expo-keep-awake", () => ({
  activateKeepAwakeAsync: jest.fn(() => Promise.resolve()),
  deactivateKeepAwake: jest.fn(() => Promise.resolve()),
}));
jest.mock("@/components/quran/engine/useContinuousPan", () => {
  const { usePanGesture } = jest.requireActual("react-native-gesture-handler");
  const stopPan = jest.fn();
  // Whether the touch in hand scrolled the column, as the drag says it.
  const touchScrolled = { get: () => mockTouchScrolled };
  return {
    useContinuousPan: () => ({
      gesture: usePanGesture({ enabled: false }),
      stopPan,
      touchScrolled,
    }),
  };
});
let mockTouchScrolled = false;
jest.mock("@/hooks/useHaptic", () => jest.requireActual("@/test-helpers/hapticMock"));
// Whether the reader is the screen in front; another tab or Home turns it off.
let mockFocused = true;
jest.mock("expo-router", () => ({ useIsFocused: () => mockFocused }));
jest.mock("@gorhom/bottom-sheet", () => jest.requireActual("@/test-helpers/bottomSheetMock"));
// The similar-verse group every pressed ayah reads; none unless a test sets it.
let mockSimilar: MutashabihatGroup | null = null;
jest.mock("@/services/quran-content-db", () => ({
  QuranContentDB: {
    openQuranDb: async () => ({ getAllAsync: async () => [] }),
    getAyah: async () => null,
    getMutashabihatGroupForAyah: async () => mockSimilar,
  },
}));
jest.mock("@/services/quran-audio/quranAudioPlayer", () => ({
  quranAudioPlayer: {
    playAyah: jest.fn(async () => {}),
    playFromHere: jest.fn(async () => {}),
    canRepeat: async () => false,
  },
}));
jest.mock("@/components/quran/PageNumber", () => ({ __esModule: true, default: () => null }));
jest.mock("@/components/quran/TextPage", () => {
  const { useState } = jest.requireActual("react");
  const { Text: MockText } = jest.requireActual("react-native");
  const MockTextPage = ({ page, quranTheme }: { page: number; quranTheme: string }) => {
    const [openedAt] = useState(page);
    return (
      <MockText testID={`text-theme-${quranTheme}`} nativeID={`opened-${openedAt}`}>
        {`text ${page}`}
      </MockText>
    );
  };
  return { __esModule: true, default: MockTextPage };
});

jest.mock("@/components/quran/VerticalTextReader", () => {
  const { useState } = jest.requireActual("react");
  const { Text: MockText } = jest.requireActual("react-native");
  const MockVerticalTextReader = ({ currentPage }: { currentPage: number }) => {
    const [openedAt] = useState(currentPage);
    return <MockText>{`text opened at ${openedAt}`}</MockText>;
  };
  return { __esModule: true, default: MockVerticalTextReader };
});

const mockState = {
  status: DownloadStatus.IDLE,
  progress: 0,
  dataVersion: "v1",
  held: false,
  byReader: false,
  mushaf: jest.requireActual<typeof import("@/enums/quranReader")>("@/enums/quranReader")
    .EngineMushaf.MADINAH_1441 as EngineMushaf,
};
const mockDataListeners = new Set<() => void>();
jest.mock("@/services/quran-engine/engineData", () => ({
  EngineData: {
    pageUri: (page: number) => `file:///v1/${String(page).padStart(3, "0")}.qvp`,
    hasTajweed: () => false,
    snapshot: () => mockState,
    subscribe: (listener: () => void) => {
      mockDataListeners.add(listener);
      return () => mockDataListeners.delete(listener);
    },
  },
}));
jest.mock("@/services/quran-engine/engineAtlas", () => {
  const actual = jest.requireActual("@/test-helpers/engineAtlasMock");
  return { ...actual, getEnginePageIndex: () => actual.pageIndexOf(mockState.mushaf) };
});
// The device the reader lays out for: the test's iPad, or the jest window.
const IPAD_LANDSCAPE = { width: 1194, height: 810 };
let mockIpad = false;
jest.mock("@/hooks/useEngineReaderLayout", () => {
  const actual = jest.requireActual("@/hooks/useEngineReaderLayout");
  return {
    ...actual,
    useEngineReaderLayout: () =>
      mockIpad
        ? actual.engineReaderLayout(IPAD_LANDSCAPE, {
            isPad: true,
            insets: { top: 0, bottom: 0, left: 0, right: 0 },
            twoPages: true,
          })
        : actual.useEngineReaderLayout(),
  };
});
// Go to's index, as one row that picks the page a test sets.
let mockGoToPage = 121;
jest.mock("@/app/quran-browse", () => {
  const { Pressable: MockPressable, Text: MockText } = jest.requireActual("react-native");
  return {
    BrowseIndex: ({
      onNavigate,
      header,
    }: {
      onNavigate: (page: number) => void;
      header?: ReactNode;
    }) => (
      <>
        {header}
        <MockPressable accessibilityRole="button" onPress={() => onNavigate(mockGoToPage)}>
          <MockText>go to page</MockText>
        </MockPressable>
      </>
    ),
  };
});
jest.mock("@/hooks/useEngineOrnaments", () => ({ useEngineOrnaments: () => null }));
let mockScreenReader = false;
jest.mock("@/hooks/useScreenReader", () => ({ useScreenReader: () => mockScreenReader }));
// Whether the install check has answered.
let mockSettled = true;
let mockOffline = false;
jest.mock("@/hooks/useEngineData", () => ({
  useEngineData: () => ({
    state: mockState,
    settled: mockSettled,
    sizeBytes: 40 * 1024 * 1024,
    spendsMobileData: true,
    offline: mockOffline,
    resumesOnline: false,
    download: jest.fn(),
    pause: jest.fn(),
    remove: jest.fn(),
  }),
}));

jest.mock("@/hooks/useSpendsMobileData", () => ({ useSpendsMobileData: () => false }));

// What the note to 1405 readers and the mushaf rows ask; each has its own test.
jest.mock("@/hooks/useEngineMushafs", () => ({
  useEngineMushafs: () => ({
    mushafs: [],
    choose: jest.fn(),
    pause: jest.fn(),
    remove: jest.fn(),
  }),
}));

// The tab's write: the stored page, with the engine page when given.
const onPageChange = jest.fn((page: number, enginePage?: number, arrival?: PageArrival) =>
  useQuranStore.getState().setCurrentPage(page, enginePage, arrival)
);
const onTap = jest.fn();
// The edition the tab reads, as the reader drawn with it.
const inEdition = (version: MushafVersion) => useQuranStore.setState({ currentVersion: version });

const readerAt = (
  page: number,
  enabled: boolean,
  version: MushafVersion,
  legacyInstalled: boolean
) => {
  inEdition(version);
  return (
    <EngineReader
      enabled={enabled}
      currentPage={page}
      version={version}
      fontSize={24}
      legacyInstalled={legacyInstalled}
      onPageChange={onPageChange}
      onTap={onTap}>
      <Text>{"today's reader"}</Text>
    </EngineReader>
  );
};

const PHONE = { width: 430, height: 839 };

// Lays out the reader's frame, as the device does once it is on screen.
const layOutFrame = async (size = PHONE) => {
  const frame = screen.queryByTestId(ENGINE_READER_PART.FRAME);
  if (!frame) return;
  await fireEvent(frame, "layout", { nativeEvent: { layout: { x: 0, y: 0, ...size } } });
};

const renderLaidOut = async (ui: ReactElement, theme: TestTheme = AppMode.LIGHT) => {
  const view = await renderWithTheme(ui, { theme });
  await layOutFrame();
  return view;
};

const renderReader = (enabled: boolean, version: MushafVersion, legacyInstalled: boolean) =>
  renderLaidOut(readerAt(7, enabled, version, legacyInstalled));

// The page in hand; its neighbours are hidden from assistive tech.
const pageInHand = (): string => screen.getByTestId("qvp-page-view").props.pageUri;

const swipeToNext = () => {
  const inHand = Number(/(\d{3})\.qvp$/.exec(pageInHand())?.[1]);
  return dragGesture(bodySwipeId(inHand), DEFAULTS.SWIPE_DISTANCE, State.END);
};

const swipe = (id: string) =>
  act(() =>
    fireGestureHandler(getByGestureTestId(id), [{ state: State.BEGAN }, { state: State.END }])
  );

const showMushaf = (mushaf: EngineMushaf) => {
  mockState.mushaf = mushaf;
  setShownMushaf(mushaf);
  for (const listener of mockDataListeners) listener();
};

beforeEach(() => {
  resetQvpApi();
  mockReduceMotion = false;
  mockAutoScroll.mockClear();
  useQuranReaderStore.setState({
    pageTone: null,
    view: ReaderView.FULL,
    autoScrollPace: null,
    followLevel: RecitationFollowLevel.VERSE,
    lastRead: null,
    note1405Seen: false,
    pageTextStep: 0,
  });
  useQuranStore.setState({
    readerMode: ReaderViewMode.MADINAH,
    scrollDirection: ScrollDirection.HORIZONTAL,
    quranThemeOverride: false,
    enginePlace: null,
    turnedTo: null,
    pendingAyah: null,
  });
  mockGoToPage = 121;
  mockSimilar = null;
  mockScreenReader = false;
  mockState.status = DownloadStatus.IDLE;
  showMushaf(EngineMushaf.MADINAH_1441);
  mockSettled = true;
  mockOffline = false;
  onPageChange.mockClear();
  onTap.mockClear();
});

// A similar ayah's Go to from 2:40 to the first ayah of an engine page.
const jumpTo = (page: number): AyahJump => ({
  from: { surah: 2, ayah: 40 },
  to: getEnginePageIndex().firstAyahOn(page)!,
  page,
});

describe("EngineReader", () => {
  it("leaves today's reader alone when switched off", async () => {
    await renderReader(false, MushafVersion.V4, true);
    expect(screen.getByText("today's reader")).toBeTruthy();
    expect(screen.queryByText(i18n.t("quran.engine.onPhone"))).toBeNull();
  });

  it("keeps today's pages with the download row until the data is in", async () => {
    await renderReader(true, MushafVersion.V4, true);
    expect(screen.getByText("today's reader")).toBeTruthy();
    expect(screen.getByText(i18n.t("quran.engine.onPhone"))).toBeTruthy();
  });

  // Until the check answers, the page ground alone: no image pages, no banner.
  it("picks its pages once, after the install check answers", async () => {
    mockSettled = false;
    await renderReader(true, MushafVersion.V4, true);
    expect(screen.getByTestId(ENGINE_READER_PART.GROUND)).toBeOnTheScreen();
    expect(screen.queryByText("today's reader")).toBeNull();
    expect(screen.queryByText(i18n.t("quran.engine.onPhone"))).toBeNull();

    mockSettled = true;
    await screen.rerender(readerAt(7, true, MushafVersion.V4, true));
    expect(screen.queryByTestId(ENGINE_READER_PART.GROUND)).toBeNull();
    expect(screen.getByText("today's reader")).toBeTruthy();
    expect(screen.getByText(i18n.t("quran.engine.onPhone"))).toBeTruthy();
  });

  it("draws engine pages at once when the data is known to be in", async () => {
    mockSettled = false;
    mockState.status = DownloadStatus.COMPLETE;
    await renderReader(true, MushafVersion.V4, true);
    expect(screen.queryByTestId(ENGINE_READER_PART.GROUND)).toBeNull();
    expect(screen.getAllByTestId("qvp-page-view", { includeHiddenElements: true }).length).toBe(3);
  });

  // Some surahs open one page earlier in the 1405 print.
  it("turns to the page that holds the same ayah when the mushaf changes", async () => {
    mockState.status = DownloadStatus.COMPLETE;
    const { firstAyahOn } = pageIndexOf(EngineMushaf.MADINAH_1441);
    const { pageOf } = pageIndexOf(EngineMushaf.MADINAH_1405);
    const pages = Array.from({ length: 604 }, (_, i) => i + 1);
    const moved = pages.find((p) => pageOf(firstAyahOn(p)!.surah, firstAyahOn(p)!.ayah) !== p)!;
    const top = firstAyahOn(moved)!;
    useQuranStore.getState().setCurrentPage(moved, moved);
    await renderLaidOut(readerAt(moved, true, MushafVersion.V4, true));
    expect(pageInHand()).toContain(String(moved));

    await act(async () => showMushaf(EngineMushaf.MADINAH_1405));
    await layOutFrame();
    expect(pageInHand()).toContain(String(pageOf(top.surah, top.ayah)));
  });

  it("shows today's reader at once when switched off, checked or not", async () => {
    mockSettled = false;
    await renderReader(false, MushafVersion.V4, true);
    expect(screen.getByText("today's reader")).toBeTruthy();
  });

  it("reads the page as text, and says so, when no pages are on the phone", async () => {
    await renderReader(true, MushafVersion.V1, false);
    expect(screen.getByText("text 7")).toBeTruthy();
    expect(screen.getByText(i18n.t("quran.engine.notDownloaded"))).toBeTruthy();
  });

  // The first start after the update, offline, before the data is in.
  it.each([MushafVersion.V1, MushafVersion.V2, MushafVersion.V4])(
    "opens a %s reader's own pages offline until the data is in",
    async (version) => {
      mockOffline = true;
      await renderReader(true, version, true);
      expect(screen.getByText("today's reader")).toBeTruthy();
      expect(screen.getByText(i18n.t("quran.engine.needsConnection"))).toBeTruthy();
    }
  );

  it("reads text offline with nothing on the phone, and says what is missing", async () => {
    mockOffline = true;
    await renderReader(true, MushafVersion.V4, false);
    expect(screen.getByText("text 7")).toBeTruthy();
    expect(screen.getByText(i18n.t("quran.engine.notDownloaded"))).toBeTruthy();
    expect(screen.getByText(i18n.t("quran.engine.needsConnection"))).toBeTruthy();
  });

  it("draws engine pages once the data is in", async () => {
    mockState.status = DownloadStatus.COMPLETE;
    await renderReader(true, MushafVersion.V4, true);
    expect(screen.queryByText("today's reader")).toBeNull();
    expect(screen.getAllByTestId("qvp-page-view", { includeHiddenElements: true }).length).toBe(3);
  });

  it("sizes no page before the reader's own box is measured", async () => {
    mockState.status = DownloadStatus.COMPLETE;
    await renderWithTheme(readerAt(7, true, MushafVersion.V4, true));
    expect(screen.queryAllByTestId("qvp-page-view", { includeHiddenElements: true })).toHaveLength(
      0
    );
    await layOutFrame();
    expect(screen.getAllByTestId("qvp-page-view", { includeHiddenElements: true })).toHaveLength(3);
  });

  it("follows the saved place when it moves from elsewhere", async () => {
    mockState.status = DownloadStatus.COMPLETE;
    await renderReader(true, MushafVersion.V4, true);
    expect(pageInHand()).toBe("file:///v1/007.qvp");

    await screen.rerender(readerAt(300, true, MushafVersion.V4, true));
    expect(pageInHand()).toBe("file:///v1/300.qvp");
  });

  it("reopens on the engine page it wrote while its stored page stands", async () => {
    mockState.status = DownloadStatus.COMPLETE;
    // V1 page 121 opens on engine page 120 unless the engine wrote 121 there.
    useQuranStore.setState({ enginePlace: { page: 121, stored: 121, version: MushafVersion.V1 } });
    try {
      await renderLaidOut(readerAt(121, true, MushafVersion.V1, true));
      expect(pageInHand()).toBe("file:///v1/121.qvp");
      await screen.rerender(readerAt(122, true, MushafVersion.V1, true));
      expect(pageInHand()).toBe("file:///v1/121.qvp");
      await screen.rerender(readerAt(123, true, MushafVersion.V1, true));
      expect(pageInHand()).toBe("file:///v1/122.qvp");
    } finally {
      useQuranStore.setState({ enginePlace: null });
    }
  });

  // A reminder from a cold start jumps to 5:80 before the index is read; it is
  // printed on engine page 121, while V1 page 121 begins on 120.
  it("opens a jump made before the index on the page that prints its ayah", async () => {
    mockState.status = DownloadStatus.COMPLETE;
    useQuranStore.setState({ pendingAyah: { surah: 5, ayah: 80, page: 121 } });
    await renderLaidOut(readerAt(121, true, MushafVersion.V1, true));
    expect(pageInHand()).toBe("file:///v1/121.qvp");
    expect(onPageChange).toHaveBeenLastCalledWith(121, 121);
  });

  // Search's 5:77 is on V1 page 121, printed on engine page 120.
  it("opens an outside arrival at the page it turned to where that page begins", async () => {
    mockState.status = DownloadStatus.COMPLETE;
    await renderLaidOut(readerAt(121, true, MushafVersion.V1, true));
    await swipeToNext();
    await screen.rerender(readerAt(121, true, MushafVersion.V1, true));
    expect(pageInHand()).toBe("file:///v1/121.qvp");

    await act(() => useQuranStore.getState().setCurrentPage(121));
    await screen.rerender(readerAt(121, true, MushafVersion.V1, true));
    expect(pageInHand()).toBe("file:///v1/120.qvp");
  });

  it("saves the V1 page that prints the top of the page turned to", async () => {
    mockState.status = DownloadStatus.COMPLETE;
    // V1 page 121 opens on engine page 120.
    await renderLaidOut(readerAt(121, true, MushafVersion.V1, true));
    expect(pageInHand()).toBe("file:///v1/120.qvp");

    await swipeToNext();
    expect(onPageChange).toHaveBeenCalledWith(121, 121, PAGE_ARRIVAL.TURN);
    // The tab saves the place and renders the reader with it.
    await screen.rerender(readerAt(122, true, MushafVersion.V1, true));
    expect(pageInHand()).toBe("file:///v1/121.qvp");
  });

  it("opens the saved V1 place once the data finishes installing", async () => {
    // A cold start: the data is still being checked when the reader mounts.
    await renderLaidOut(readerAt(121, true, MushafVersion.V1, true));
    mockState.status = DownloadStatus.COMPLETE;
    await screen.rerender(readerAt(121, true, MushafVersion.V1, true));
    await layOutFrame();
    expect(pageInHand()).toBe("file:///v1/120.qvp");
  });

  // Deleting the data in Settings: the page under the sheet changes at once.
  it.each([
    [MushafVersion.V1, 121],
    [MushafVersion.V4, 300],
  ])(
    "goes back to the %s images with the download row once its data is deleted",
    async (version, page) => {
      mockState.status = DownloadStatus.COMPLETE;
      await renderLaidOut(readerAt(page, true, version, true));
      mockState.status = DownloadStatus.IDLE;
      await screen.rerender(readerAt(page, true, version, true));

      expect(screen.queryByTestId("qvp-page-view")).toBeNull();
      expect(screen.getByText("today's reader")).toBeTruthy();
      expect(screen.getByText(i18n.t("quran.engine.onPhone"))).toBeTruthy();
    }
  );

  it("opens the saved V1 place after the edition's images are deleted", async () => {
    mockState.status = DownloadStatus.COMPLETE;
    await renderLaidOut(readerAt(121, true, MushafVersion.V1, true));
    await screen.rerender(readerAt(121, true, MushafVersion.V1, false));
    expect(pageInHand()).toBe("file:///v1/120.qvp");
  });

  it("turns a text page by swipe and opens the controls by tap", async () => {
    await renderReader(true, MushafVersion.V1, false);
    // The pages on either side wait beside it, for the finger to uncover.
    [6, 8].forEach((page) =>
      expect(screen.getByText(`text ${page}`, { includeHiddenElements: true })).toBeOnTheScreen()
    );
    await dragGesture(PAGE_TRACK_SWIPE_ID, DEFAULTS.SWIPE_DISTANCE, State.END);
    expect(onPageChange).toHaveBeenLastCalledWith(8, undefined, PAGE_ARRIVAL.TURN);
    await screen.rerender(readerAt(8, true, MushafVersion.V1, false));
    await dragGesture(PAGE_TRACK_SWIPE_ID, -DEFAULTS.SWIPE_DISTANCE, State.END);
    expect(onPageChange).toHaveBeenLastCalledWith(7, undefined, PAGE_ARRIVAL.TURN);
    await swipe(ENGINE_TEXT_GESTURE.TAP);
    expect(onTap).toHaveBeenCalled();
  });

  it("opens each swiped text page afresh, at its top", async () => {
    await renderLaidOut(readerAt(121, true, MushafVersion.V1, false));
    await screen.rerender(readerAt(122, true, MushafVersion.V1, false));
    expect(screen.getByText("text 122").props.nativeID).toBe("opened-122");
  });

  const chromeReaderAt = (
    page: number,
    version: MushafVersion,
    onViewPendingChange?: (pending: boolean | null) => void,
    openPlayer?: () => boolean
  ) => {
    inEdition(version);
    return (
      <EngineReader
        enabled
        currentPage={page}
        version={version}
        fontSize={24}
        legacyInstalled
        onPageChange={onPageChange}
        onTap={onTap}
        chrome={{ onBack: jest.fn(), tray: {}, onViewPendingChange, openPlayer }}>
        <Text>{"today's reader"}</Text>
      </EngineReader>
    );
  };

  // What the body hands the player's rows, as the last render left it.
  const handed: { current: ReaderListening | null } = { current: null };
  const listeningReaderAt = (page: number) => (
    <EngineReader
      enabled
      currentPage={page}
      version={MushafVersion.V4}
      fontSize={24}
      legacyInstalled
      onPageChange={onPageChange}
      onTap={onTap}
      chrome={{
        onBack: jest.fn(),
        tray: {},
        player: (host, reader) => {
          handed.current = reader ?? null;
          return host.children({ bar: null, shows: false });
        },
      }}>
      <Text>{"today's reader"}</Text>
    </EngineReader>
  );
  const recitePage9 = async () => {
    const recited = getEnginePageIndex().firstAyahOn(9);
    if (!recited) throw new Error("The fixture prints no ayah on page 9");
    await act(async () =>
      useQuranAudioStore.setState(
        playState({ surah: recited.surah, fromAyah: recited.ayah, toAyah: recited.ayah + 5 })
      )
    );
    return { recited, stored: storedPageFor(getEnginePageIndex(), 9, MushafVersion.V4) };
  };

  afterEach(() => {
    jest.restoreAllMocks();
  });

  // Opens Go to from the title, as a user finds it, and picks its one row.
  const pickInGoTo = async () => {
    const user = userEvent.setup();
    await user.press(screen.getByHintText(i18n.t("a11y.quran.chromeTitleHint")));
    await user.press(screen.getByRole("button", { name: "go to page" }));
  };

  // A tap on the page, or on its head or foot.
  const tapOn = (part: PageTapPart = PAGE_TAP_PART.BODY, page = 7) => tapPagePart(page, part);
  const tapPage = (page?: number) => tapOn(PAGE_TAP_PART.BODY, page);

  const openChrome = async (reader = chromeReaderAt(7, MushafVersion.V4)) => {
    mockState.status = DownloadStatus.COMPLETE;
    jest.spyOn(Date, "now").mockReturnValue(0);
    await renderLaidOut(reader);
    jest.mocked(Date.now).mockReturnValue(TAP_SETTLE_MS);
  };
  const barsShown = () => screen.queryByTestId(FULL_CHROME_PART.TOP_BAR) !== null;

  // Each page drawn since `from`, by its number.
  const drawnSince = (draws: jest.SpyInstance, from: number) =>
    draws.mock.calls.slice(from).map(([props]) => (props as { page: number }).page);

  it("draws no page as the bars show and hide, and on a turn only the pages that change", async () => {
    const draws = jest.spyOn(EnginePageModule, "default");
    // The tab reads its page from the store a turn writes to.
    const reader = chromeReaderAt(7, MushafVersion.V4);
    const Tab = () => cloneElement(reader, { currentPage: useQuranStore((s) => s.currentPage) });
    useQuranStore.setState({ currentPage: 7 });
    await openChrome(<Tab />);
    let from = draws.mock.calls.length;
    await tapPage();
    await tapPage();
    expect(drawnSince(draws, from)).toEqual([]);

    from = draws.mock.calls.length;
    await swipeToNext();
    expect(onPageChange).toHaveBeenLastCalledWith(8, 8, PAGE_ARRIVAL.TURN);
    const turned = drawnSince(draws, from);
    // 7 and 8 trade places once each; 9 mounts; 6 leaves.
    expect(turned.filter((page) => page === 7)).toHaveLength(1);
    expect(turned.filter((page) => page === 8)).toHaveLength(1);
    expect(new Set(turned)).toEqual(new Set([7, 8, 9]));
    draws.mockRestore();
  });

  it.each(Object.values(ReaderView))(
    "shows the auto-scroll choices only where the reader scrolls in %s",
    async (view) => {
      useQuranReaderStore.setState({ view });
      await openChrome();
      if (view === ReaderView.FULL) await tapPage();
      const start = i18n.t("a11y.quran.autoScrollPlay");
      const pause = i18n.t("a11y.quran.autoScrollPause");
      expect(screen.queryByRole("button", { name: start })).toBeNull();

      await act(() => useQuranStore.setState({ scrollDirection: ScrollDirection.VERTICAL }));
      await layOutFrame();
      if (view === ReaderView.FULL) {
        jest.mocked(Date.now).mockReturnValue(TAP_SETTLE_MS * 2);
        await tapPage();
      }
      await fireEvent.press(screen.getByRole("button", { name: start }));
      expect(screen.getByRole("button", { name: pause })).toBeTruthy();
      expect(mockAutoScroll).toHaveBeenLastCalledWith(expect.objectContaining({ playing: true }));
      for (const speed of Object.values(AutoScrollSpeed)) {
        const label = i18n.t("a11y.quran.autoScrollSpeed", {
          speed: i18n.t(`quran.autoScroll.${speed}`),
        });
        await fireEvent.press(screen.getByRole("radio", { name: label }));
        expect(screen.getByRole("radio", { name: label, selected: true })).toBeTruthy();
        expect(useQuranReaderStore.getState().autoScrollPace).toBe(speed);
      }

      await act(() => useQuranStore.setState({ readerMode: ReaderViewMode.TEXT }));
      expect(screen.getByText("text opened at 7")).toBeOnTheScreen();
      if (view === ReaderView.SIMPLE)
        expect(screen.getByRole("button", { name: pause })).toBeOnTheScreen();

      await act(() => useQuranStore.setState({ scrollDirection: ScrollDirection.HORIZONTAL }));
      expect(screen.getByText("text 7")).toBeOnTheScreen();
      expect(screen.queryByRole("button", { name: pause })).toBeNull();
      expect(screen.queryByRole("button", { name: start })).toBeNull();
    }
  );

  // Reduce Motion leaves auto-scroll on, as in the 2.x reader.
  it("plays auto-scroll with Reduce Motion on", async () => {
    mockReduceMotion = true;
    useQuranReaderStore.setState({ view: ReaderView.SIMPLE });
    useQuranStore.setState({ scrollDirection: ScrollDirection.VERTICAL });
    mockState.status = DownloadStatus.COMPLETE;
    await renderLaidOut(chromeReaderAt(7, MushafVersion.V4));
    const start = screen.getByRole("button", { name: i18n.t("a11y.quran.autoScrollPlay") });
    expect(start).toBeEnabled();

    await fireEvent.press(start);
    expect(mockAutoScroll).toHaveBeenLastCalledWith(expect.objectContaining({ playing: true }));
    mockReduceMotion = false;
  });

  it("keeps the screen awake while auto-scroll plays", async () => {
    useQuranReaderStore.setState({ view: ReaderView.SIMPLE });
    useQuranStore.setState({ scrollDirection: ScrollDirection.VERTICAL });
    mockState.status = DownloadStatus.COMPLETE;
    jest.mocked(activateKeepAwakeAsync).mockClear();
    jest.mocked(deactivateKeepAwake).mockClear();
    await renderLaidOut(chromeReaderAt(7, MushafVersion.V4));
    expect(activateKeepAwakeAsync).not.toHaveBeenCalled();

    await fireEvent.press(
      screen.getByRole("button", { name: i18n.t("a11y.quran.autoScrollPlay") })
    );
    expect(activateKeepAwakeAsync).toHaveBeenCalledWith(AUTO_SCROLL_AWAKE_TAG);
    await fireEvent.press(
      screen.getByRole("button", { name: i18n.t("a11y.quran.autoScrollPause") })
    );
    expect(deactivateKeepAwake).toHaveBeenCalledWith(AUTO_SCROLL_AWAKE_TAG);
  });

  it("groups the reading speeds as one choice", async () => {
    useQuranReaderStore.setState({ view: ReaderView.SIMPLE });
    useQuranStore.setState({ scrollDirection: ScrollDirection.VERTICAL });
    mockState.status = DownloadStatus.COMPLETE;
    await renderLaidOut(chromeReaderAt(7, MushafVersion.V4));
    const group = screen.getByTestId(AUTO_SCROLL_PART.SPEEDS);
    expect(group).toHaveProp("accessibilityRole", "radiogroup");
    expect(group).toHaveProp("accessibilityLabel", i18n.t("quran.autoScroll.title"));
    expect(within(group).getAllByRole("radio")).toHaveLength(3);
  });
  // A double tap's two touches; the engine fits the page on its own. The
  // second goes down `gapMs` after the first lift, by stamp and clock alike.
  // Bars the first tap shows are laid out before the second lands.
  const doubleTapPage = async (gapMs: number) => {
    const first = Date.now();
    await touchTap(pageTapId(7, PAGE_TAP_PART.BODY), { at: TOUCH_AT });
    if (barsShown()) await layOutBars();
    jest.mocked(Date.now).mockReturnValue(first + gapMs);
    await touchTap(pageTapId(7, PAGE_TAP_PART.BODY), { at: TOUCH_AT + gapMs });
  };

  // A second down within BARS_ARRIVAL_MS of the lift that showed the bars
  // keeps them up; a slower double tap leaves them as they were.
  it.each([
    [false, 150, true],
    [true, 150, true],
    [false, 250, false],
    [true, 250, true],
  ])(
    "on a double tap that fits the page, bars shown %s, second down %i ms on: shown %s",
    async (shown, gapMs, after) => {
      await openChrome();
      if (shown) {
        await tapPage();
        await layOutBars();
        jest.mocked(Date.now).mockReturnValue(TAP_SETTLE_MS + 10_000);
      }
      expect(barsShown()).toBe(shown);
      expect(gapMs).toBeLessThan(DOUBLE_TAP_GAP_MS + TAP_MAX_MS);

      await doubleTapPage(gapMs);

      expect(barsShown()).toBe(after);
    }
  );

  it.each([PAGE_TAP_PART.HEAD, PAGE_TAP_PART.FOOT])(
    "shows the bars on a tap on the %s, as on the page",
    async (part) => {
      await openChrome();
      await tapOn(part);
      expect(barsShown()).toBe(true);
    }
  );

  const PARTS = [PAGE_TAP_PART.BODY, PAGE_TAP_PART.HEAD, PAGE_TAP_PART.FOOT];
  const body = pageTapId(7, PAGE_TAP_PART.BODY);
  // A tap on the body that shows the bars, lifted at TOUCH_AT.
  const showBars = () => touchTap(body, { at: TOUCH_AT });

  // A device's fast second tap: down 23 ms after the first lift, while the
  // bars still arrive, and up about 100 ms later, after they are laid out.
  it.each(PARTS)("keeps the bars up for a touch begun while they arrive (%s)", async (part) => {
    await openChrome();
    await showBars();
    const touch = splitTapPagePart(7, part, TOUCH_AT + 23);
    jest.mocked(Date.now).mockReturnValue(TAP_SETTLE_MS + 23);
    await touch.down();
    await layOutBars();
    jest.mocked(Date.now).mockReturnValue(TAP_SETTLE_MS + 123);
    await touch.lift();
    expect(barsShown()).toBe(true);
  });

  // A touch 198 ms after the first lift finds the bars laid out.
  it.each(PARTS)("takes a touch begun after the bars land as a tap (%s)", async (part) => {
    await openChrome();
    await showBars();
    await layOutBars();
    const touch = splitTapPagePart(7, part, TOUCH_AT + 198);
    jest.mocked(Date.now).mockReturnValue(TAP_SETTLE_MS + 198);
    await touch.down();
    jest.mocked(Date.now).mockReturnValue(TAP_SETTLE_MS + 298);
    await touch.lift();
    expect(barsShown()).toBe(false);
  });

  // The JS thread may take a held touch and the bars' layout in one batch.
  const BATCH = { LAYOUT_FIRST: "layout first", TOUCH_FIRST: "touch first" } as const;
  type Batch = (typeof BATCH)[keyof typeof BATCH];

  it.each(Object.values(BATCH))(
    "ignores a touch down 80 ms after the showing lift, in a batch with the layout (%s)",
    async (order) => {
      await openChrome();
      await showBars();
      await act(async () => {
        if (order === BATCH.LAYOUT_FIRST) fireBarsLayout();
        fireTouchDown(body, TOUCH_AT + 80);
        if (order === BATCH.TOUCH_FIRST) fireBarsLayout();
        fireTouchLift(body, TOUCH_AT + 180);
      });
      expect(barsShown()).toBe(true);
    }
  );

  // Continuous takes the page's taps and its margins' through the same guard;
  // a tap shows the bars and leaves the glide as it was.
  const GLIDE = { GLIDING: "gliding", PAUSED: "paused" } as const;
  type Glide = (typeof GLIDE)[keyof typeof GLIDE];
  describe.each(Object.values(GLIDE))("in Continuous, %s", (glide: Glide) => {
    const gliding = glide === GLIDE.GLIDING;
    const SHOW_AT = TAP_SETTLE_MS + 20_000;
    // Bars down, the glide as named, the clock past any double tap.
    const openContinuous = async () => {
      useQuranStore.setState({ scrollDirection: ScrollDirection.VERTICAL });
      await openChrome();
      await tapPage();
      await layOutBars();
      if (gliding) {
        await fireEvent.press(
          screen.getByRole("button", { name: i18n.t("a11y.quran.autoScrollPlay") })
        );
      }
      jest.mocked(Date.now).mockReturnValue(TAP_SETTLE_MS + 10_000);
      await tapPage();
      expect(barsShown()).toBe(false);
      jest.mocked(Date.now).mockReturnValue(SHOW_AT);
    };
    const glidesAsBefore = () =>
      expect(mockAutoScroll).toHaveBeenLastCalledWith(
        expect.objectContaining({ playing: gliding })
      );

    it("draws no page as the column starts and stops moving or the bars show, and on a turn only the pages that change", async () => {
      const draws = jest.spyOn(EnginePageModule, "default");
      await openContinuous();
      let from = draws.mock.calls.length;
      await act(async () => mockMoving.set(true));
      await act(async () => mockMoving.set(false));
      await showBars();
      await layOutBars();
      expect(drawnSince(draws, from)).toEqual([]);

      from = draws.mock.calls.length;
      // One page further down the column, as the list reports it.
      await act(async () => mockLive.offset.set((mockLive.start / 6) * 7));
      await screen.rerender(chromeReaderAt(8, MushafVersion.V4));
      const turned = drawnSince(draws, from);
      expect(turned.filter((page) => page === 7)).toHaveLength(1);
      expect(turned.filter((page) => page === 8)).toHaveLength(1);
      expect(new Set(turned)).toEqual(new Set([7, 8, 9]));
      draws.mockRestore();
    });

    it.each(PARTS)("keeps the bars up for a touch begun while they arrive (%s)", async (part) => {
      await openContinuous();
      await showBars();
      expect(barsShown()).toBe(true);
      const touch = splitTapPagePart(7, part, TOUCH_AT + 23);
      jest.mocked(Date.now).mockReturnValue(SHOW_AT + 23);
      await touch.down();
      await layOutBars();
      jest.mocked(Date.now).mockReturnValue(SHOW_AT + 123);
      await touch.lift();
      expect(barsShown()).toBe(true);
      glidesAsBefore();
    });

    it.each(PARTS)("hides the bars on a touch begun after they land (%s)", async (part) => {
      await openContinuous();
      await showBars();
      await layOutBars();
      const touch = splitTapPagePart(7, part, TOUCH_AT + 198);
      jest.mocked(Date.now).mockReturnValue(SHOW_AT + 198);
      await touch.down();
      jest.mocked(Date.now).mockReturnValue(SHOW_AT + 298);
      await touch.lift();
      expect(barsShown()).toBe(false);
      glidesAsBefore();
    });
  });

  // A margin's touch goes by RN's stamps too: its tap gesture carries none.
  describe.each([PAGE_TAP_PART.HEAD, PAGE_TAP_PART.FOOT])("a second touch on the %s", (part) => {
    const LIFTS: LiftOrder[] = Object.values(LIFT_ORDER);
    const CASES: [Batch, LiftOrder][] = Object.values(BATCH).flatMap((batch) =>
      LIFTS.map((lift): [Batch, LiftOrder] => [batch, lift])
    );
    it.each(CASES)(
      "keeps the bars up for a down 80 ms after the showing lift (%s, %s)",
      async (batch, lift) => {
        await openChrome();
        await showBars();
        const touch = marginTouch(7, part, TOUCH_AT + 80);
        jest.mocked(Date.now).mockReturnValue(TAP_SETTLE_MS + 80);
        await act(async () => {
          if (batch === BATCH.LAYOUT_FIRST) fireBarsLayout();
          touch.down();
          if (batch === BATCH.TOUCH_FIRST) fireBarsLayout();
          touch.lift(lift);
        });
        expect(barsShown()).toBe(true);
      }
    );

    it.each(LIFTS)("hides the bars for a down 250 ms after the showing lift (%s)", async (lift) => {
      await openChrome();
      await showBars();
      const touch = marginTouch(7, part, TOUCH_AT + 250);
      jest.mocked(Date.now).mockReturnValue(TAP_SETTLE_MS + 250);
      await act(async () => {
        fireBarsLayout();
        touch.down();
        touch.lift(lift);
      });
      expect(barsShown()).toBe(false);
    });
  });

  // A margin tap that brings no stamps goes by the bars' arrival instead.
  it("keeps the bars up for a stampless margin tap while they arrive, not after", async () => {
    await openChrome();
    await showBars();
    jest.mocked(Date.now).mockReturnValue(TAP_SETTLE_MS + 23);
    await tapGesture(pageTapId(7, PAGE_TAP_PART.HEAD));
    expect(barsShown()).toBe(true);
    await layOutBars();
    jest.mocked(Date.now).mockReturnValue(TAP_SETTLE_MS + 1_000);
    await tapGesture(pageTapId(7, PAGE_TAP_PART.HEAD));
    expect(barsShown()).toBe(false);
  });

  // The tester's second taps, handled before the bars' layout or bound.
  it.each([198, 232, 250])(
    "takes a touch down %i ms after the showing lift as a tap while the bars arrive",
    async (ms) => {
      await openChrome();
      await showBars();
      await touchTap(body, { at: TOUCH_AT + ms, heldMs: 100 });
      expect(barsShown()).toBe(false);
    }
  );

  // A layout the bars never report ends their arrival at its bound.
  it("takes a tap once the bars' arrival passes its bound with no layout", async () => {
    await openChrome();
    jest.useFakeTimers({ doNotFake: ["Date"] });
    try {
      await tapPage();
      expect(barsShown()).toBe(true);
      await act(() => jest.advanceTimersByTime(BARS_ARRIVAL_MS));
      jest.mocked(Date.now).mockReturnValue(TAP_SETTLE_MS + 10_000);
      await tapPage();
      expect(barsShown()).toBe(false);
    } finally {
      jest.useRealTimers();
    }
  });

  it("opens the sheet on a long press on an ayah end mark and leaves the bars hidden", async () => {
    const mark = getEnginePageIndex().firstAyahOn(7);
    if (!mark) throw new Error("The fixture prints no ayah on page 7");
    qvpApi.decorations.mockResolvedValue([
      { index: 2, decoration: DECORATION.AYAH_MARK, surah: mark.surah, ayah: mark.ayah },
    ]);
    qvpApi.hitTestView.mockResolvedValue(
      engineHit({ word: NONE, decoration: 2, wordKey: null, ayahKey: null, isExact: false })
    );
    await openChrome();
    await longPressPage(7);

    const title = i18n.t("quran.ayahSheet.title", {
      surah: localizedSurahName(mark.surah),
      ayah: formatNumberToLocale(String(mark.ayah)),
    });
    expect(await screen.findByText(title)).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: i18n.t("quran.listen.playAyah") })).toBeOnTheScreen();
    expect(barsShown()).toBe(false);
  });

  it("keeps the bars up under an ayah's sheet, and hides them on the next tap", async () => {
    await openChrome();
    // Date stays the test's own: the tap gate reads it.
    jest.useFakeTimers({ doNotFake: ["Date"] });
    try {
      await tapOn(PAGE_TAP_PART.HEAD);
      expect(barsShown()).toBe(true);
      await layOutBars();
      qvpApi.hitTestView.mockResolvedValue(engineHit({ isExact: false }));
      await longPressPage(7);
      const play = { name: i18n.t("quran.listen.playAyah") };
      expect(await screen.findByRole("button", play)).toBeOnTheScreen();
      await act(() => jest.advanceTimersByTime(CHROME_HIDE_AFTER_MS * 3));
      // The modal sheet hides the bars under it from a screen reader.
      const under = { includeHiddenElements: true };
      expect(screen.getByTestId(FULL_CHROME_PART.TOP_BAR, under)).toBeTruthy();

      await act(() => fireEvent.press(screen.getByTestId(ACTIONSHEET_PART.SCRIM)));
      expect(screen.queryByRole("button", play)).toBeNull();
      // The wait starts again from the close.
      await act(() => jest.advanceTimersByTime(CHROME_HIDE_AFTER_MS - 1));
      expect(barsShown()).toBe(true);
      await tapPage();
      expect(barsShown()).toBe(false);
    } finally {
      jest.useRealTimers();
    }
  });

  it("hides the bars a full wait after an ayah's sheet closes", async () => {
    await openChrome();
    jest.useFakeTimers({ doNotFake: ["Date"] });
    try {
      await tapOn(PAGE_TAP_PART.HEAD);
      await layOutBars();
      qvpApi.hitTestView.mockResolvedValue(engineHit({ isExact: false }));
      await longPressPage(7);
      await screen.findByRole("button", { name: i18n.t("quran.listen.playAyah") });
      await act(() => fireEvent.press(screen.getByTestId(ACTIONSHEET_PART.SCRIM)));
      await act(() => jest.advanceTimersByTime(CHROME_HIDE_AFTER_MS));
      expect(barsShown()).toBe(false);
    } finally {
      jest.useRealTimers();
    }
  });

  it("offers the way back to the page a slider jump left", async () => {
    await openChrome();
    await tapPage();
    await fireEvent(screen.getByTestId(ENGINE_SLIDER.TRACK), "layout", {
      nativeEvent: { layout: { x: 0, y: 0, width: 619, height: 44 } },
    });
    // One point per page: forty points left is forty pages on.
    await act(() =>
      fireGestureHandler(getByGestureTestId(ENGINE_SLIDER.PAN), [
        { state: State.BEGAN, x: 300, y: 20 },
        { state: State.ACTIVE, x: 300, y: 20 },
        { state: State.ACTIVE, x: 260, y: 20 },
        { state: State.END, x: 260, y: 20 },
      ])
    );
    expect(onPageChange).toHaveBeenLastCalledWith(47, 47, PAGE_ARRIVAL.TURN);
    await screen.rerender(chromeReaderAt(47, MushafVersion.V4));

    const back = { name: i18n.t("quran.goto.back", { page: "7" }) };
    await userEvent.press(screen.getByRole("button", back));
    expect(onPageChange).toHaveBeenLastCalledWith(7, 7, PAGE_ARRIVAL.TURN);
    expect(screen.queryByRole("button", back)).toBeNull();
  });

  // A glide moves the pages, so Hide ayahs is offered on still pages only.
  it("offers no Hide ayahs in Continuous", async () => {
    useQuranStore.setState({ scrollDirection: ScrollDirection.VERTICAL });
    await openChrome();
    await tapPage();
    const tray = within(screen.getByTestId(TRAY_PART.FRAME));
    expect(tray.getByTestId(AUTO_SCROLL_PART.SPEEDS)).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: i18n.t("quran.hideAyahs.title") })).toBeNull();
  });

  it("keeps the slider in Continuous, landing a release at its page's top", async () => {
    useQuranStore.setState({ scrollDirection: ScrollDirection.VERTICAL });
    await openChrome();
    await tapPage();
    const tray = within(screen.getByTestId(TRAY_PART.FRAME));
    expect(tray.getByTestId(AUTO_SCROLL_PART.SPEEDS)).toBeOnTheScreen();
    expect(tray.getByTestId(ENGINE_SLIDER.TRACK)).toBeOnTheScreen();

    await fireEvent(screen.getByTestId(ENGINE_SLIDER.TRACK), "layout", {
      nativeEvent: { layout: { x: 0, y: 0, width: 619, height: 44 } },
    });
    mockJumpTo.mockClear();
    await act(() =>
      fireGestureHandler(getByGestureTestId(ENGINE_SLIDER.PAN), [
        { state: State.BEGAN, x: 300, y: 20 },
        { state: State.ACTIVE, x: 300, y: 20 },
        { state: State.ACTIVE, x: 260, y: 20 },
        { state: State.END, x: 260, y: 20 },
      ])
    );
    expect(onPageChange).toHaveBeenLastCalledWith(47, 47, PAGE_ARRIVAL.TURN);
    await screen.rerender(chromeReaderAt(47, MushafVersion.V4));
    // The list opened on page 7, so its first offset is six slots.
    const slot = mockAutoScroll.mock.calls[0][0].initialOffset / 6;
    expect(mockJumpTo).toHaveBeenLastCalledWith(46 * slot);
    expect(
      screen.getByRole("button", { name: i18n.t("quran.goto.back", { page: "7" }) })
    ).toBeOnTheScreen();
  });

  it("pauses the glide for a slider jump, landing at its page's top", async () => {
    useQuranStore.setState({ scrollDirection: ScrollDirection.VERTICAL });
    await openChrome();
    await tapPage();
    await fireEvent.press(
      screen.getByRole("button", { name: i18n.t("a11y.quran.autoScrollPlay") })
    );
    expect(mockAutoScroll).toHaveBeenLastCalledWith(expect.objectContaining({ playing: true }));

    await fireEvent(screen.getByTestId(ENGINE_SLIDER.TRACK), "layout", {
      nativeEvent: { layout: { x: 0, y: 0, width: 619, height: 44 } },
    });
    mockJumpTo.mockClear();
    await act(() =>
      fireGestureHandler(getByGestureTestId(ENGINE_SLIDER.PAN), [
        { state: State.BEGAN, x: 300, y: 20 },
        { state: State.ACTIVE, x: 300, y: 20 },
        { state: State.ACTIVE, x: 260, y: 20 },
        { state: State.END, x: 260, y: 20 },
      ])
    );
    await screen.rerender(chromeReaderAt(47, MushafVersion.V4));

    expect(mockAutoScroll).toHaveBeenLastCalledWith(expect.objectContaining({ playing: false }));
    const slot = mockAutoScroll.mock.calls[0][0].initialOffset / 6;
    expect(mockJumpTo).toHaveBeenLastCalledWith(46 * slot);
  });

  it("lands Go to the page in view at its top in Continuous", async () => {
    useQuranStore.setState({ scrollDirection: ScrollDirection.VERTICAL });
    await openChrome();
    await tapPage();
    mockJumpTo.mockClear();
    mockGoToPage = 7;
    await pickInGoTo();
    const slot = mockAutoScroll.mock.calls[0][0].initialOffset / 6;
    expect(mockJumpTo).toHaveBeenLastCalledWith(6 * slot);
  });

  it("lands the ayah sheet's Go to the page in view at its top in Continuous", async () => {
    useQuranStore.setState({ scrollDirection: ScrollDirection.VERTICAL });
    await openChrome();
    qvpApi.hitTestView.mockResolvedValue(engineHit({ isExact: false }));
    await longPressPage(7);
    expect(
      await screen.findByRole("button", { name: i18n.t("quran.listen.playAyah") })
    ).toBeOnTheScreen();
    mockJumpTo.mockClear();
    await act(async () => mockSheetGoTo?.(jumpTo(7)));
    const slot = mockAutoScroll.mock.calls[0][0].initialOffset / 6;
    expect(mockJumpTo).toHaveBeenLastCalledWith(6 * slot);
  });

  it("caps the glide's frame for the engine reader only", async () => {
    useQuranStore.setState({ scrollDirection: ScrollDirection.VERTICAL });
    await openChrome();
    expect(mockAutoScroll).toHaveBeenLastCalledWith(expect.objectContaining({ capFrames: true }));
  });

  // Slides the thumb from page 7 by `pages` with one point per page, and lifts.
  const slide = async (pages: number) => {
    await fireEvent(screen.getByTestId(ENGINE_SLIDER.TRACK), "layout", {
      nativeEvent: { layout: { x: 0, y: 0, width: 619, height: 44 } },
    });
    await act(() =>
      fireGestureHandler(getByGestureTestId(ENGINE_SLIDER.PAN), [
        { state: State.BEGAN, x: 300, y: 20 },
        { state: State.ACTIVE, x: 300, y: 20 },
        { state: State.ACTIVE, x: 300 - pages, y: 20 },
        { state: State.END, x: 300 - pages, y: 20 },
      ])
    );
  };

  it("offers no way back after a slide of one page", async () => {
    await openChrome();
    await tapPage();
    await slide(1);
    expect(onPageChange).toHaveBeenLastCalledWith(8, 8, PAGE_ARRIVAL.TURN);
    await screen.rerender(chromeReaderAt(8, MushafVersion.V4));
    const back = { name: i18n.t("quran.goto.back", { page: "7" }) };
    expect(screen.queryByRole("button", back)).toBeNull();
  });

  it("takes the way back away after a while", async () => {
    await openChrome();
    await tapPage();
    jest.useFakeTimers();
    try {
      await slide(40);
      await screen.rerender(chromeReaderAt(47, MushafVersion.V4));
      const back = { name: i18n.t("quran.goto.back", { page: "7" }) };
      expect(screen.getByRole("button", back)).toBeOnTheScreen();
      await act(() => jest.advanceTimersByTime(BACK_PILL_MS));
      expect(screen.queryByRole("button", back)).toBeNull();
    } finally {
      jest.useRealTimers();
    }
  });

  it("keeps the way back while a screen reader runs, until the next turn", async () => {
    mockScreenReader = true;
    await openChrome();
    jest.useFakeTimers();
    try {
      await slide(40);
      await screen.rerender(chromeReaderAt(47, MushafVersion.V4));
      const back = { name: i18n.t("quran.goto.back", { page: "7" }) };
      await act(() => jest.advanceTimersByTime(BACK_PILL_MS));
      expect(screen.getByRole("button", back)).toBeOnTheScreen();

      await slide(1);
      expect(screen.queryByRole("button", back)).toBeNull();
    } finally {
      jest.useRealTimers();
    }
  });

  // A pinch sets the size, and a screen reader takes the pinch.
  it("draws the printed size for a screen reader, and keeps the saved one", async () => {
    mockState.status = DownloadStatus.COMPLETE;
    mockScreenReader = true;
    useQuranReaderStore.setState({ pageTextStep: 1 });
    await renderLaidOut(readerAt(7, true, MushafVersion.V4, true));
    const steps = screen
      .getAllByTestId("qvp-page-view", { includeHiddenElements: true })
      .map((view) => view.props.zoomStep);
    expect(new Set(steps)).toEqual(new Set([0]));
    expect(useQuranReaderStore.getState().pageTextStep).toBe(1);
  });

  describe("on Android", () => {
    let os: ReturnType<typeof jest.replaceProperty>;
    beforeEach(() => {
      os = jest.replaceProperty(Platform, "OS", PlatformType.ANDROID);
    });
    afterEach(() => os.restore());

    // The engine cuts a tall page short there, so a pinched size is not kept.
    it.each([ScrollDirection.HORIZONTAL, ScrollDirection.VERTICAL])(
      "keeps the printed size and the saved one through a pinch, turning %s",
      async (scrollDirection) => {
        mockState.status = DownloadStatus.COMPLETE;
        useQuranStore.setState({ scrollDirection });
        useQuranReaderStore.setState({ pageTextStep: 2 });
        await renderLaidOut(readerAt(7, true, MushafVersion.V4, true));
        const all = { includeHiddenElements: true };
        const views = screen.getAllByTestId("qvp-page-view", all);
        expect(new Set(views.map((view) => view.props.zoomStep))).toEqual(new Set([undefined]));
        expect(views.every((view) => view.props.zoomEnabled)).toBe(true);

        await touchPage(7);
        const held = views.findIndex((view) => String(view.props.pageUri).includes("007"));
        await act(async () =>
          views[held].props.onZoomChanged({ mode: "stepped", step: 1, zoom: 1.4 })
        );
        expect(useQuranReaderStore.getState().pageTextStep).toBe(2);
      }
    );
  });

  // One slot: leaving a recitation offers the way back to it, not to the page.
  it("offers the recitation, not the page, after a slider jump away from it", async () => {
    await openChrome();
    const recited = getEnginePageIndex().firstAyahOn(7);
    if (!recited) throw new Error("The fixture prints no ayah on page 7");
    await act(async () =>
      useQuranAudioStore.setState(
        playState({ surah: recited.surah, fromAyah: recited.ayah, toAyah: recited.ayah + 2 })
      )
    );
    await tapPage();
    await slide(40);
    await screen.rerender(chromeReaderAt(47, MushafVersion.V4));
    const toPage = { name: i18n.t("quran.goto.back", { page: "7" }) };
    const toRecitation = { name: i18n.t("quran.goto.backToRecitation") };
    expect(screen.getByRole("button", toRecitation)).toBeOnTheScreen();
    expect(screen.queryByRole("button", toPage)).toBeNull();

    await userEvent.press(screen.getByRole("button", toRecitation));
    await screen.rerender(chromeReaderAt(7, MushafVersion.V4));
    expect(screen.queryByRole("button", toRecitation)).toBeNull();
    expect(screen.queryByRole("button", toPage)).toBeNull();
    await act(async () => useQuranAudioStore.getState().resetPlayback());
  });

  it("drops the way back to the page once the recitation turns it", async () => {
    await openChrome();
    await tapPage();
    await slide(40);
    await screen.rerender(chromeReaderAt(47, MushafVersion.V4));
    const toPage = { name: i18n.t("quran.goto.back", { page: "7" }) };
    expect(screen.getByRole("button", toPage)).toBeOnTheScreen();

    const recited = getEnginePageIndex().firstAyahOn(9);
    if (!recited) throw new Error("The fixture prints no ayah on page 9");
    const stored = storedPageFor(getEnginePageIndex(), 9, MushafVersion.V4);
    await act(async () =>
      useQuranAudioStore.setState(
        playState({ surah: recited.surah, fromAyah: recited.ayah, toAyah: recited.ayah + 2 })
      )
    );
    expect(onPageChange).toHaveBeenLastCalledWith(stored, 9, PAGE_ARRIVAL.TURN);
    await screen.rerender(chromeReaderAt(stored, MushafVersion.V4));
    expect(screen.queryByRole("button", toPage)).toBeNull();
    await act(async () => useQuranAudioStore.getState().resetPlayback());
  });

  it("follows the recitation, and offers the way back once the reader turns away", async () => {
    await openChrome();
    const recited = getEnginePageIndex().firstAyahOn(9);
    if (!recited) throw new Error("The fixture prints no ayah on page 9");
    const stored = storedPageFor(getEnginePageIndex(), 9, MushafVersion.V4);
    await act(async () =>
      useQuranAudioStore.setState(
        playState({ surah: recited.surah, fromAyah: recited.ayah, toAyah: recited.ayah + 5 })
      )
    );
    expect(onPageChange).toHaveBeenLastCalledWith(stored, 9, PAGE_ARRIVAL.TURN);
    await screen.rerender(chromeReaderAt(stored, MushafVersion.V4));
    const back = { name: i18n.t("quran.goto.backToRecitation") };
    expect(screen.queryByRole("button", back)).toBeNull();

    await swipeToNext();
    await screen.rerender(chromeReaderAt(stored + 1, MushafVersion.V4));
    expect(screen.getByRole("button", back)).toBeOnTheScreen();

    // A view change mid-recitation keeps the way back.
    await act(async () => useQuranReaderStore.setState({ view: ReaderView.SIMPLE }));
    expect(screen.getByRole("button", back)).toBeOnTheScreen();
    await act(async () => useQuranReaderStore.setState({ view: ReaderView.FULL }));

    await userEvent.press(screen.getByRole("button", back));
    expect(screen.queryByRole("button", back)).toBeNull();
    expect(onPageChange).toHaveBeenLastCalledWith(stored, 9, PAGE_ARRIVAL.TURN);
    await act(async () => useQuranAudioStore.getState().resetPlayback());
  });

  it("hands the player's rows the page's surah while nothing is recited", async () => {
    mockState.status = DownloadStatus.COMPLETE;
    await renderLaidOut(listeningReaderAt(7));
    const first = getEnginePageIndex().firstAyahOn(7);
    expect(handed.current?.place).toBe(RecitedPlace.NONE);
    expect(handed.current?.surah).toBe(first?.surah);
  });

  it("turns once to the recited page from the player while pages keep still", async () => {
    useQuranReaderStore.setState({ followLevel: RecitationFollowLevel.OFF });
    mockState.status = DownloadStatus.COMPLETE;
    await renderLaidOut(listeningReaderAt(7));
    onPageChange.mockClear();
    const { recited, stored } = await recitePage9();
    expect(onPageChange).not.toHaveBeenCalled();
    expect(handed.current?.place).toBe(RecitedPlace.ELSEWHERE);
    expect(handed.current?.surah).toBe(recited.surah);

    await act(async () => handed.current?.locate());
    expect(onPageChange).toHaveBeenLastCalledWith(stored, 9, PAGE_ARRIVAL.TURN);
    await screen.rerender(listeningReaderAt(stored));
    expect(handed.current?.place).toBe(RecitedPlace.SHOWN);
    await act(async () => useQuranAudioStore.getState().resetPlayback());
  });

  it("turns the swiped text with the recitation", async () => {
    mockState.status = DownloadStatus.COMPLETE;
    useQuranStore.setState({ readerMode: ReaderViewMode.TEXT });
    await renderLaidOut(listeningReaderAt(7));
    onPageChange.mockClear();
    const { stored } = await recitePage9();
    expect(onPageChange).toHaveBeenLastCalledWith(stored, 9, PAGE_ARRIVAL.TURN);
    await act(async () => useQuranAudioStore.getState().resetPlayback());
  });

  it("opens the scrolling text again at its page when the screen changes width", async () => {
    mockState.status = DownloadStatus.COMPLETE;
    useQuranStore.setState({
      readerMode: ReaderViewMode.TEXT,
      scrollDirection: ScrollDirection.VERTICAL,
    });
    await renderLaidOut(chromeReaderAt(7, MushafVersion.V4));
    await screen.rerender(chromeReaderAt(300, MushafVersion.V4));
    expect(screen.getByText("text opened at 7")).toBeOnTheScreen();
    await setWindow(IPAD_LANDSCAPE);
    expect(screen.getByText("text opened at 300")).toBeOnTheScreen();
    await setWindow(WINDOW);
  });

  it("turns the text page to the recited page from the player", async () => {
    useQuranReaderStore.setState({ followLevel: RecitationFollowLevel.OFF });
    mockState.status = DownloadStatus.COMPLETE;
    useQuranStore.setState({ readerMode: ReaderViewMode.TEXT });
    await renderLaidOut(listeningReaderAt(7));
    onPageChange.mockClear();
    const { stored } = await recitePage9();
    expect(onPageChange).not.toHaveBeenCalled();

    await act(async () => handed.current?.locate());
    expect(onPageChange).toHaveBeenLastCalledWith(stored, 9, PAGE_ARRIVAL.TURN);
    await screen.rerender(listeningReaderAt(stored));
    expect(screen.getByText(`text ${stored}`)).toBeTruthy();
    await act(async () => useQuranAudioStore.getState().resetPlayback());
  });

  // V1 page 121 begins on engine page 120, and the text page is V1's 121.
  it("steps the slider from the V1 text page on screen to the next one", async () => {
    mockState.status = DownloadStatus.COMPLETE;
    mockScreenReader = true;
    useQuranStore.setState({ readerMode: ReaderViewMode.TEXT });
    await renderLaidOut(chromeReaderAt(121, MushafVersion.V1));
    expect(screen.getByText("text 121")).toBeTruthy();
    const slider = () => screen.getByRole("adjustable", { name: i18n.t("quran.goto.page") });
    expect(slider()).toHaveAccessibilityValue({ now: 121 });

    await fireEvent(slider(), "accessibilityAction", { nativeEvent: { actionName: "increment" } });
    // V1 page 122 begins on engine page 121.
    expect(onPageChange).toHaveBeenLastCalledWith(122, 121, PAGE_ARRIVAL.TURN);
    await screen.rerender(chromeReaderAt(122, MushafVersion.V1));
    expect(screen.getByText("text 122")).toBeTruthy();
    expect(slider()).toHaveAccessibilityValue({ now: 122 });
  });

  // V1 page 534 begins on engine page 533, from where the next surah's start
  // would be 534 itself.
  it("steps from the V1 text page on screen to the next surah's", async () => {
    mockState.status = DownloadStatus.COMPLETE;
    mockScreenReader = true;
    useQuranStore.setState({ readerMode: ReaderViewMode.TEXT });
    await renderLaidOut(chromeReaderAt(534, MushafVersion.V1));
    const next = getEnginePageIndex().pageOf(57, 1);
    expect(next).toBeGreaterThan(534);

    await fireEvent(
      screen.getByRole("adjustable", { name: i18n.t("quran.goto.page") }),
      "accessibilityAction",
      { nativeEvent: { actionName: ENGINE_SLIDER_ACTION.NEXT_SURAH } }
    );
    expect(onPageChange).toHaveBeenLastCalledWith(next, next, PAGE_ARRIVAL.TURN);
  });

  it("counts the V1 text page on screen in the Simple bars", async () => {
    mockState.status = DownloadStatus.COMPLETE;
    useQuranReaderStore.setState({ view: ReaderView.SIMPLE });
    useQuranStore.setState({ readerMode: ReaderViewMode.TEXT });
    await renderLaidOut(chromeReaderAt(122, MushafVersion.V1));
    expect(screen.getByText("text 122")).toBeTruthy();
    expect(screen.getByTestId(SIMPLE_CHROME_PART.TITLE)).toHaveTextContent(
      formatNumberToLocale("122"),
      { exact: false }
    );
  });

  // The way back names a page as the view it was left in counts it.
  it.each([
    ["the text view to the pages", ReaderViewMode.TEXT, ReaderViewMode.MADINAH],
    ["the pages to the text view", ReaderViewMode.MADINAH, ReaderViewMode.TEXT],
  ])("drops the slider's way back on a change from %s", async (_name, from, to) => {
    mockState.status = DownloadStatus.COMPLETE;
    mockScreenReader = true;
    useQuranStore.setState({ readerMode: from });
    await renderLaidOut(chromeReaderAt(300, MushafVersion.V1));
    await slide(40);
    await screen.rerender(chromeReaderAt(340, MushafVersion.V1));
    const back = {
      name: i18n.t("quran.goto.back", { page: formatNumberToLocale("300") }),
    };
    expect(screen.getByRole("button", back)).toBeOnTheScreen();

    await act(async () => useQuranStore.setState({ readerMode: to }));
    expect(screen.queryByRole("button", back)).toBeNull();
    await act(async () => useQuranStore.setState({ readerMode: from }));
    expect(screen.queryByRole("button", back)).toBeNull();
  });

  it("goes back to the V1 text page the slider left", async () => {
    mockState.status = DownloadStatus.COMPLETE;
    mockScreenReader = true;
    useQuranStore.setState({ readerMode: ReaderViewMode.TEXT });
    await renderLaidOut(chromeReaderAt(121, MushafVersion.V1));
    await slide(40);
    expect(onPageChange).toHaveBeenLastCalledWith(161, 161, PAGE_ARRIVAL.TURN);
    await screen.rerender(chromeReaderAt(161, MushafVersion.V1));

    await userEvent.press(
      screen.getByRole("button", {
        name: i18n.t("quran.goto.back", { page: formatNumberToLocale("121") }),
      })
    );
    expect(onPageChange).toHaveBeenLastCalledWith(121, 120, PAGE_ARRIVAL.TURN);
  });

  it("keeps the page still while the reader keeps pages from turning", async () => {
    useQuranReaderStore.setState({ followLevel: RecitationFollowLevel.OFF });
    await openChrome();
    onPageChange.mockClear();
    const recited = getEnginePageIndex().firstAyahOn(9);
    if (!recited) throw new Error("The fixture prints no ayah on page 9");
    await act(async () =>
      useQuranAudioStore.setState(
        playState({ surah: recited.surah, fromAyah: recited.ayah, toAyah: recited.ayah + 5 })
      )
    );
    expect(onPageChange).not.toHaveBeenCalled();
    const back = { name: i18n.t("quran.goto.backToRecitation") };
    expect(screen.queryByRole("button", back)).toBeNull();
    await act(async () => useQuranAudioStore.getState().resetPlayback());
  });

  // Search, the index, a bookmark and a deep link move the saved page
  // themselves; the reader sees only its page change.
  it("counts a jump made outside the page as a turn away from the recitation", async () => {
    await openChrome();
    const recited = getEnginePageIndex().firstAyahOn(9);
    if (!recited) throw new Error("The fixture prints no ayah on page 9");
    const stored = storedPageFor(getEnginePageIndex(), 9, MushafVersion.V4);
    await act(async () =>
      useQuranAudioStore.setState(
        playState({ surah: recited.surah, fromAyah: recited.ayah, toAyah: recited.ayah + 5 })
      )
    );
    await screen.rerender(chromeReaderAt(stored, MushafVersion.V4));
    onPageChange.mockClear();

    await screen.rerender(chromeReaderAt(300, MushafVersion.V4));
    expect(
      screen.getByRole("button", { name: i18n.t("quran.goto.backToRecitation") })
    ).toBeOnTheScreen();
    await act(async () => useQuranAudioStore.setState({ currentAyah: recited.ayah + 1 }));
    expect(onPageChange).not.toHaveBeenCalled();
    await act(async () => useQuranAudioStore.getState().resetPlayback());
  });

  describe("the tray's Listen", () => {
    // The screen's handle: true when the player takes the press.
    const openPlayer = jest.fn(() => false);
    const openWithPlayer = async () => {
      mockState.status = DownloadStatus.COMPLETE;
      jest.spyOn(Date, "now").mockReturnValue(0);
      await renderLaidOut(chromeReaderAt(7, MushafVersion.V4, undefined, openPlayer));
      jest.mocked(Date.now).mockReturnValue(TAP_SETTLE_MS);
      await tapPage();
    };
    afterEach(async () => {
      openPlayer.mockClear();
      openPlayer.mockReturnValue(false);
      await act(async () => useQuranAudioStore.getState().resetPlayback());
    });

    it("recites the page from its first ayah while no player row shows", async () => {
      await openWithPlayer();
      await userEvent.press(screen.getByRole("button", { name: i18n.t("quran.ayahSheet.listen") }));
      const first = getEnginePageIndex().firstAyahOn(7);
      expect(quranAudioPlayer.playFromHere).toHaveBeenCalledWith(first?.surah, first?.ayah);
      expect(openPlayer).toHaveBeenCalledTimes(1);
    });

    it("plays nothing when the player opens its sheet", async () => {
      await openWithPlayer();
      openPlayer.mockReturnValue(true);
      jest.mocked(quranAudioPlayer.playFromHere).mockClear();
      await userEvent.press(screen.getByRole("button", { name: i18n.t("quran.ayahSheet.listen") }));
      expect(openPlayer).toHaveBeenCalledTimes(1);
      expect(quranAudioPlayer.playFromHere).not.toHaveBeenCalled();
    });

    it("is left out where the screen gives no player to open", async () => {
      await openChrome();
      await tapPage();
      const name = i18n.t("quran.ayahSheet.listen");
      expect(screen.queryByRole("button", { name })).toBeNull();
    });
  });

  describe("Hide ayahs", () => {
    const hideName = () => i18n.t("quran.hideAyahs.title");
    const mask = () => screen.getByTestId("qvp-page-view").props.mask;
    const startHiding = async () => {
      const first = getEnginePageIndex().firstAyahOn(7);
      if (!first) throw new Error("The fixture prints no ayah on page 7");
      qvpApi.words.mockResolvedValue([
        { index: 0, ...first, word: 1 },
        { index: 1, ...first, word: 2 },
      ]);
      await openChrome();
      await tapPage();
      await layOutBars();
      await userEvent.press(screen.getByRole("button", { name: hideName() }));
    };

    it("hides from the first ayah in view, with its bar in the slider's place", async () => {
      await startHiding();

      await waitFor(() => expect(mask()).toMatchObject({ from: 0, mode: HIDE_MASK_MODE }));
      expect(barsShown()).toBe(true);
      expect(screen.getByTestId(HIDE_AYAHS_BAR)).toBeOnTheScreen();
      expect(screen.queryByTestId(TRAY_PART.SLIDER)).toBeNull();
      expect(screen.getByRole("button", { name: hideName() })).toBeSelected();
    });

    // Only a margin shows the bars here; the reveal goes by the stamps.
    it.each([
      [80, 0],
      [250, 1],
    ])("on a body touch %i ms after a margin showed the bars, hides from %i", async (ms, from) => {
      await startHiding();
      await waitFor(() => expect(mask()).toMatchObject({ from: 0 }));
      jest.mocked(Date.now).mockReturnValue(TAP_SETTLE_MS + 10_000);
      await tapOn(PAGE_TAP_PART.HEAD);
      expect(barsShown()).toBe(false);
      const shownAt = 9_000_000;
      jest.mocked(Date.now).mockReturnValue(TAP_SETTLE_MS + 20_000);
      const touch = marginTouch(7, PAGE_TAP_PART.HEAD, shownAt - 50, shownAt);
      await act(async () => {
        touch.down();
        touch.lift();
      });
      expect(barsShown()).toBe(true);
      await act(async () => fireBarsLayout());

      await touchTap(body, { at: shownAt + ms, heldMs: 50 });

      expect(mask()).toMatchObject({ from });
      expect(barsShown()).toBe(true);
    });

    it("shows the next word on a tap on the hidden page, and keeps the bars", async () => {
      await startHiding();
      await waitFor(() => expect(mask()).toMatchObject({ from: 0 }));

      await tapPage();

      expect(mask()).toMatchObject({ from: 1 });
      expect(barsShown()).toBe(true);
    });

    it("shows every ayah again, and the slider, on Show all", async () => {
      await startHiding();
      await waitFor(() => expect(mask()).not.toBeNull());

      await userEvent.press(
        screen.getByRole("button", { name: i18n.t("quran.hideAyahs.showAll") })
      );

      expect(mask()).toBeNull();
      expect(screen.getByTestId(TRAY_PART.SLIDER)).toBeOnTheScreen();
      expect(screen.getByRole("button", { name: hideName() })).not.toBeSelected();
    });

    it("turns its steps off once the page shows whole, and says so", async () => {
      const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
      await startHiding();
      await waitFor(() => expect(mask()).not.toBeNull());
      const step = (key: string) => screen.getByRole("button", { name: i18n.t(key) });

      await userEvent.press(step("quran.hideAyahs.nextAyah"));

      expect(mask()).toBeNull();
      expect(step("quran.hideAyahs.nextWord")).toBeDisabled();
      expect(step("quran.hideAyahs.nextAyah")).toBeDisabled();
      expect(announce).toHaveBeenCalledWith(i18n.t("a11y.quran.hideAllShownHere"));
    });

    it("says so again when the next page shows whole too", async () => {
      // A spy made earlier in the file may hold their lines.
      const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockClear();
      const allShown = i18n.t("a11y.quran.hideAllShownHere");
      const nextAyah = () =>
        screen.getByRole("button", { name: i18n.t("quran.hideAyahs.nextAyah") });
      const first = getEnginePageIndex().firstAyahOn(7);
      const next = getEnginePageIndex().firstAyahOn(8);
      if (!first || !next) throw new Error("The fixture prints no ayah on page 7 or 8");
      // Page 8, mounted beside 7, reads its own words as the hiding begins.
      qvpApi.words.mockImplementation(async (page) =>
        page === 8
          ? [{ index: 0, ...next, word: 1 }]
          : [
              { index: 0, ...first, word: 1 },
              { index: 1, ...first, word: 2 },
            ]
      );
      await openChrome();
      await tapPage();
      await userEvent.press(screen.getByRole("button", { name: hideName() }));
      await waitFor(() => expect(mask()).not.toBeNull());
      await userEvent.press(nextAyah());

      const stored = storedPageFor(getEnginePageIndex(), 8, MushafVersion.V4);
      await screen.rerender(chromeReaderAt(stored, MushafVersion.V4));
      await waitFor(() => expect(mask()).not.toBeNull());
      await userEvent.press(nextAyah());

      expect(mask()).toBeNull();
      expect(announce.mock.calls.filter(([line]) => line === allShown)).toHaveLength(2);
    });

    it("ends on a switch to the Simple view, and is off back in Full", async () => {
      await startHiding();
      await waitFor(() => expect(mask()).not.toBeNull());

      await act(async () => useQuranReaderStore.setState({ view: ReaderView.SIMPLE }));
      expect(mask()).toBeNull();
      await act(async () => useQuranReaderStore.setState({ view: ReaderView.FULL }));

      expect(mask()).toBeNull();
      // A tap well after the last one brings the bars back.
      jest.mocked(Date.now).mockReturnValue(TAP_SETTLE_MS + 10_000);
      await tapPage();
      expect(screen.getByRole("button", { name: hideName() })).not.toBeSelected();
    });

    it("is left out of the Simple view", async () => {
      useQuranReaderStore.setState({ view: ReaderView.SIMPLE });
      await openChrome();

      expect(screen.queryByRole("button", { name: hideName() })).toBeNull();
    });
  });

  it("tells the screen when an ayah's sheet opens on the page", async () => {
    mockState.status = DownloadStatus.COMPLETE;
    const onAyahSheetChange = jest.fn();
    await renderLaidOut(
      <EngineReader
        enabled
        currentPage={7}
        version={MushafVersion.V4}
        fontSize={24}
        legacyInstalled
        onPageChange={onPageChange}
        onTap={onTap}
        chrome={{ onBack: jest.fn(), tray: {}, onAyahSheetChange }}>
        <Text>{"today's reader"}</Text>
      </EngineReader>
    );
    expect(onAyahSheetChange).toHaveBeenLastCalledWith(false);
    qvpApi.hitTestView.mockResolvedValue(engineHit({ isExact: false }));
    await longPressPage(7);
    expect(
      await screen.findByRole("button", { name: i18n.t("quran.listen.playAyah") })
    ).toBeOnTheScreen();
    expect(onAyahSheetChange).toHaveBeenLastCalledWith(true);

    // A reader that leaves with the sheet open holds no hand-off back.
    await screen.unmount();
    expect(onAyahSheetChange).toHaveBeenLastCalledWith(false);
  });

  it("holds the follow's turn while an ayah's sheet is open on the page", async () => {
    await openChrome();
    const index = getEnginePageIndex();
    const recited = index.firstAyahOn(9);
    const after = index.firstAyahOn(10);
    if (!recited || !after) throw new Error("The fixture prints no ayah on page 9 or 10");
    const stored = storedPageFor(index, 9, MushafVersion.V4);
    await act(async () =>
      useQuranAudioStore.setState(
        playState({ surah: recited.surah, fromAyah: recited.ayah, toAyah: after.ayah })
      )
    );
    await screen.rerender(chromeReaderAt(stored, MushafVersion.V4));
    qvpApi.hitTestView.mockResolvedValue(engineHit({ isExact: false }));
    await longPressPage(9);
    expect(
      await screen.findByRole("button", { name: i18n.t("quran.listen.playAyah") })
    ).toBeOnTheScreen();
    onPageChange.mockClear();

    await act(async () =>
      useQuranAudioStore.setState({ currentSurah: after.surah, currentAyah: after.ayah })
    );
    expect(onPageChange).not.toHaveBeenCalled();
    await act(async () => useQuranAudioStore.getState().resetPlayback());
  });

  it("puts the Simple bars away on a tap on the head, as on the page", async () => {
    useQuranReaderStore.setState({ view: ReaderView.SIMPLE });
    await openChrome();
    expect(screen.getByTestId(SIMPLE_CHROME_PART.TOP_BAR)).toBeOnTheScreen();
    await tapOn(PAGE_TAP_PART.HEAD);
    expect(screen.queryByTestId(SIMPLE_CHROME_PART.TOP_BAR)).toBeNull();
    expect(barsShown()).toBe(false);
    expect(onTap).not.toHaveBeenCalled();
  });

  it("shows its own bars on a tap when the screen gives it their actions", async () => {
    mockState.status = DownloadStatus.COMPLETE;
    jest.spyOn(Date, "now").mockReturnValue(0);
    await renderLaidOut(chromeReaderAt(7, MushafVersion.V4));
    jest.mocked(Date.now).mockReturnValue(TAP_SETTLE_MS);

    await tapPage();

    expect(screen.getByTestId(FULL_CHROME_PART.TOP_BAR)).toBeTruthy();
    expect(onTap).not.toHaveBeenCalled();
  });

  // The phone's scheme against a picked page colour: the bars follow the page.
  const BAR_SCHEMES: [TestTheme, QuranThemeType, TestTheme][] = [
    [AppMode.DARK, QuranTheme.NEDAA_LIGHT, AppMode.LIGHT],
    [AppMode.DARK, QuranTheme.LIGHT, AppMode.LIGHT],
    [AppMode.DARK, QuranTheme.SEPIA, AppMode.LIGHT],
    [AppMode.LIGHT, QuranTheme.NEDAA_DARK, AppMode.DARK],
  ];
  const titleColor = (part: string) => {
    const [name] = within(screen.getByTestId(part)).getAllByText(/.+/);
    return StyleSheet.flatten(name.props.style).color;
  };

  it.each(BAR_SCHEMES)(
    "draws the bars of both views on a %s phone with %s paper in the %s scheme",
    async (phone, quranTheme, expected) => {
      mockState.status = DownloadStatus.COMPLETE;
      useQuranStore.setState({ quranTheme, quranThemeOverride: true });
      const fg = config.themes[expected].fg.val;

      useQuranReaderStore.setState({ view: ReaderView.SIMPLE });
      await renderLaidOut(chromeReaderAt(7, MushafVersion.V4), phone);
      expect(titleColor(SIMPLE_CHROME_PART.TITLE)).toBe(fg);
      await screen.unmount();

      useQuranReaderStore.setState({ view: ReaderView.FULL });
      jest.spyOn(Date, "now").mockReturnValue(0);
      await renderLaidOut(chromeReaderAt(7, MushafVersion.V4), phone);
      jest.mocked(Date.now).mockReturnValue(TAP_SETTLE_MS);
      await tapPage();
      expect(titleColor(FULL_CHROME_PART.TITLE)).toBe(fg);
    }
  );

  // Before the pages are in, the download banner sits over the text page.
  it("draws the text page's download banner in the page's scheme", async () => {
    useQuranStore.setState({ quranTheme: QuranTheme.NEDAA_DARK, quranThemeOverride: true });
    const noteColor = async (phone: TestTheme) => {
      await renderLaidOut(readerAt(7, true, MushafVersion.V1, false), phone);
      const note = screen.getByText(i18n.t("quran.engine.notDownloaded"));
      const color = StyleSheet.flatten(note.props.style).color;
      await screen.unmount();
      return color;
    };

    expect(await noteColor(AppMode.LIGHT)).toBe(await noteColor(AppMode.DARK));
  });

  it("tells the screen the paper it paints, and none while today's pages show", async () => {
    useQuranStore.setState({ quranTheme: QuranTheme.NEDAA_DARK, quranThemeOverride: true });
    const onPaperChange = jest.fn();
    const at = (status: DownloadStatus) => {
      mockState.status = status;
      return (
        <EngineReader
          enabled
          currentPage={7}
          version={MushafVersion.V4}
          fontSize={24}
          legacyInstalled
          onPageChange={onPageChange}
          onTap={onTap}
          chrome={{ onBack: jest.fn(), tray: {}, onPaperChange }}>
          <Text>{"today's reader"}</Text>
        </EngineReader>
      );
    };

    await renderLaidOut(at(DownloadStatus.IDLE));
    expect(onPaperChange).toHaveBeenLastCalledWith(null);

    await screen.rerender(at(DownloadStatus.COMPLETE));
    expect(onPaperChange).toHaveBeenLastCalledWith(QuranTheme.NEDAA_DARK);

    await screen.unmount();
    expect(onPaperChange).toHaveBeenLastCalledWith(null);
  });

  it("reports whether it draws text, and nothing once today's pages stand in", async () => {
    const onTextShownChange = jest.fn();
    const at = (legacyInstalled: boolean) => (
      <EngineReader
        enabled
        currentPage={7}
        version={MushafVersion.V4}
        fontSize={24}
        legacyInstalled={legacyInstalled}
        onPageChange={onPageChange}
        onTap={onTap}
        chrome={{ onBack: jest.fn(), tray: {}, onTextShownChange }}>
        <Text>{"today's reader"}</Text>
      </EngineReader>
    );
    // Blank ground until the install check settles.
    mockSettled = false;
    await renderLaidOut(at(false));
    expect(onTextShownChange).toHaveBeenLastCalledWith(false);

    mockSettled = true;
    await screen.rerender(at(false));
    expect(onTextShownChange).toHaveBeenLastCalledWith(true);

    await screen.rerender(at(true));
    expect(onTextShownChange).toHaveBeenLastCalledWith(null);

    mockState.status = DownloadStatus.COMPLETE;
    await screen.rerender(at(true));
    expect(onTextShownChange).toHaveBeenLastCalledWith(false);

    await act(async () => useQuranStore.setState({ readerMode: ReaderViewMode.TEXT }));
    expect(onTextShownChange).toHaveBeenLastCalledWith(true);

    await screen.unmount();
    expect(onTextShownChange).toHaveBeenLastCalledWith(null);
  });

  it("opens the page picked in Go to", async () => {
    mockState.status = DownloadStatus.COMPLETE;
    jest.spyOn(Date, "now").mockReturnValue(0);
    await renderLaidOut(chromeReaderAt(7, MushafVersion.V1));
    jest.mocked(Date.now).mockReturnValue(TAP_SETTLE_MS);
    await tapPage();

    await pickInGoTo();
    expect(onPageChange).toHaveBeenCalledWith(121, 120, PAGE_ARRIVAL.JUMP);
    // The tab saves the place and renders the reader with it.
    await screen.rerender(chromeReaderAt(121, MushafVersion.V1));

    // V1 page 121 opens on engine page 120.
    expect(pageInHand()).toBe("file:///v1/120.qvp");
  });

  // V1 page 121 opens on engine page 120; 5:80 is printed on 121.
  it("opens Go to's saved place on the engine page that prints it", async () => {
    mockState.status = DownloadStatus.COMPLETE;
    useQuranReaderStore.setState({ lastRead: { surah: 5, ayah: 80 } });
    jest.spyOn(Date, "now").mockReturnValue(0);
    await renderLaidOut(chromeReaderAt(7, MushafVersion.V1));
    jest.mocked(Date.now).mockReturnValue(TAP_SETTLE_MS);
    await tapPage();

    const user = userEvent.setup();
    await user.press(screen.getByHintText(i18n.t("a11y.quran.chromeTitleHint")));
    await user.press(screen.getByText(i18n.t("quran.continue.title")));
    expect(onPageChange).toHaveBeenLastCalledWith(121, 121, PAGE_ARRIVAL.JUMP);
    await screen.rerender(chromeReaderAt(121, MushafVersion.V1));
    expect(pageInHand()).toBe("file:///v1/121.qvp");
  });

  it("opens a page picked in Go to on its first ayah, even after a turn saved it", async () => {
    mockState.status = DownloadStatus.COMPLETE;
    jest.spyOn(Date, "now").mockReturnValue(0);
    // V1 page 123 opens on engine page 122; a turn to 123 saves it as 123 too.
    await renderLaidOut(chromeReaderAt(123, MushafVersion.V1));
    await swipeToNext();
    expect(onPageChange).toHaveBeenLastCalledWith(123, 123, PAGE_ARRIVAL.TURN);
    expect(pageInHand()).toBe("file:///v1/123.qvp");
    jest.mocked(Date.now).mockReturnValue(TAP_SETTLE_MS);
    await tapPage(123);

    mockGoToPage = 123;
    await pickInGoTo();

    expect(pageInHand()).toBe("file:///v1/122.qvp");
  });

  // The engine page the saved place sits on.
  const savedPage = () => {
    const saved = useQuranReaderStore.getState().lastRead;
    return saved && getEnginePageIndex().pageOf(saved.surah, saved.ayah);
  };

  const continueTo = (surah: number, page: number) => ({
    name: i18n.t("quran.continue.pill", {
      surah: localizedSurahName(surah),
      page: formatNumberToLocale(String(page)),
    }),
  });

  it("offers the saved place when it opens elsewhere, and goes there on a press", async () => {
    mockState.status = DownloadStatus.COMPLETE;
    useQuranReaderStore.setState({ lastRead: { surah: 18, ayah: 1 } });
    const kahf = getEnginePageIndex().pageOf(18, 1)!;
    await renderLaidOut(chromeReaderAt(7, MushafVersion.V4));

    await userEvent.press(screen.getByRole("button", continueTo(18, kahf)));
    expect(onPageChange).toHaveBeenLastCalledWith(kahf, kahf, PAGE_ARRIVAL.TURN);
    await screen.rerender(chromeReaderAt(kahf, MushafVersion.V4));
    expect(screen.queryByRole("button", continueTo(18, kahf))).toBeNull();
  });

  // 5:83 opens V1's page 122 and is printed on engine page 121.
  it.each([
    ["V1's own page in the text view", ReaderViewMode.TEXT, 122],
    ["the engine's page over its pages", ReaderViewMode.MADINAH, 121],
  ])("names the saved place by %s", async (_name, readerMode, named) => {
    mockState.status = DownloadStatus.COMPLETE;
    mockScreenReader = true;
    useQuranStore.setState({ readerMode });
    useQuranReaderStore.setState({ lastRead: { surah: 5, ayah: 83 } });
    await renderLaidOut(chromeReaderAt(7, MushafVersion.V1));

    await userEvent.press(screen.getByRole("button", continueTo(5, named)));
    expect(onPageChange).toHaveBeenLastCalledWith(122, 121, PAGE_ARRIVAL.TURN);
  });

  it("pauses the glide for the saved place's pill", async () => {
    useQuranStore.setState({ scrollDirection: ScrollDirection.VERTICAL });
    useQuranReaderStore.setState({ lastRead: { surah: 18, ayah: 1 } });
    const kahf = getEnginePageIndex().pageOf(18, 1)!;
    await openChrome();
    await tapPage();
    await userEvent.press(
      screen.getByRole("button", { name: i18n.t("a11y.quran.autoScrollPlay") })
    );
    expect(mockAutoScroll).toHaveBeenLastCalledWith(expect.objectContaining({ playing: true }));

    await userEvent.press(screen.getByRole("button", continueTo(18, kahf)));
    await screen.rerender(chromeReaderAt(kahf, MushafVersion.V4));
    expect(mockAutoScroll).toHaveBeenLastCalledWith(expect.objectContaining({ playing: false }));
  });

  // The column may glide onto the offered page before the pill leaves.
  it("lands the saved place at its page's top in Continuous, the page in view too", async () => {
    useQuranStore.setState({ scrollDirection: ScrollDirection.VERTICAL });
    useQuranReaderStore.setState({ lastRead: { surah: 18, ayah: 1 } });
    const kahf = getEnginePageIndex().pageOf(18, 1)!;
    await openChrome();
    const slot = mockAutoScroll.mock.calls[0][0].initialOffset / 6;
    await act(() => useQuranStore.getState().setCurrentPage(kahf, kahf, PAGE_ARRIVAL.TURN));
    await screen.rerender(chromeReaderAt(kahf, MushafVersion.V4));
    mockJumpTo.mockClear();

    await userEvent.press(screen.getByRole("button", continueTo(18, kahf)));
    expect(mockJumpTo).toHaveBeenLastCalledWith((kahf - 1) * slot);
  });

  it("takes the saved place's offer away after a while", async () => {
    mockState.status = DownloadStatus.COMPLETE;
    useQuranReaderStore.setState({ lastRead: { surah: 18, ayah: 1 } });
    const kahf = getEnginePageIndex().pageOf(18, 1)!;
    jest.useFakeTimers();
    try {
      await renderLaidOut(chromeReaderAt(7, MushafVersion.V4));
      expect(screen.getByRole("button", continueTo(18, kahf))).toBeOnTheScreen();
      await act(() => jest.advanceTimersByTime(BACK_PILL_MS));
      expect(screen.queryByRole("button", continueTo(18, kahf))).toBeNull();
    } finally {
      jest.useRealTimers();
    }
  });

  // Reads the text page in the Mushaf's edition, offer and all.
  it("offers no saved place after a swipe of the text page", async () => {
    mockState.status = DownloadStatus.COMPLETE;
    useQuranStore.setState({ readerMode: ReaderViewMode.TEXT });
    useQuranReaderStore.setState({ lastRead: { surah: 18, ayah: 1 } });
    const offered = continueTo(18, getEnginePageIndex().pageOf(18, 1)!);
    jest.useFakeTimers();
    try {
      await renderLaidOut(chromeReaderAt(7, MushafVersion.V4));
      expect(screen.getByRole("button", offered)).toBeOnTheScreen();
      await act(() => jest.advanceTimersByTime(BACK_PILL_MS));

      await dragGesture(PAGE_TRACK_SWIPE_ID, DEFAULTS.SWIPE_DISTANCE, State.END);
      expect(onPageChange).toHaveBeenLastCalledWith(8, undefined, PAGE_ARRIVAL.TURN);
      await screen.rerender(chromeReaderAt(8, MushafVersion.V4));
      expect(screen.queryByRole("button", offered)).toBeNull();
    } finally {
      jest.useRealTimers();
    }
  });

  // A turn's store write may render before anything else the turn sets.
  it("tells the reader's own turn from a jump by the store's write alone", async () => {
    mockState.status = DownloadStatus.COMPLETE;
    useQuranReaderStore.setState({ lastRead: { surah: 18, ayah: 1 } });
    const offered = continueTo(18, getEnginePageIndex().pageOf(18, 1)!);
    jest.useFakeTimers();
    try {
      await renderLaidOut(chromeReaderAt(7, MushafVersion.V4));
      await act(() => jest.advanceTimersByTime(BACK_PILL_MS));
      const { setCurrentPage } = useQuranStore.getState();

      await act(() => setCurrentPage(8, 8, PAGE_ARRIVAL.TURN));
      await screen.rerender(chromeReaderAt(8, MushafVersion.V4));
      expect(screen.queryByRole("button", offered)).toBeNull();

      await act(() => setCurrentPage(40, 40));
      await screen.rerender(chromeReaderAt(40, MushafVersion.V4));
      expect(screen.getByRole("button", offered)).toBeOnTheScreen();
    } finally {
      jest.useRealTimers();
    }
  });

  it("with a screen reader, holds both pills until a turn, then saves the page it stays on", async () => {
    mockScreenReader = true;
    useQuranReaderStore.setState({ lastRead: { surah: 18, ayah: 1 } });
    const kahf = { surah: 18, ayah: 1 };
    await openChrome();
    jest.useFakeTimers();
    try {
      await slide(40);
      await screen.rerender(chromeReaderAt(47, MushafVersion.V4));
      const back = { name: i18n.t("quran.goto.back", { page: "7" }) };
      // No pill leaves on its own; the stay saves after the pill's time.
      await act(() => jest.advanceTimersByTime(BACK_PILL_MS + PLACE_DWELL_MS - 1));
      expect(useQuranReaderStore.getState().lastRead).toEqual(kahf);
      await act(() => jest.advanceTimersByTime(1));
      expect(screen.getByRole("button", back)).toBeOnTheScreen();
      expect(savedPage()).toBe(47);

      await swipeToNext();
      expect(onPageChange).toHaveBeenLastCalledWith(48, 48, PAGE_ARRIVAL.TURN);
      await screen.rerender(chromeReaderAt(48, MushafVersion.V4));
      expect(screen.queryByRole("button", back)).toBeNull();
      expect(
        screen.queryByRole("button", continueTo(18, getEnginePageIndex().pageOf(18, 1)!))
      ).toBeNull();

      await act(() => jest.advanceTimersByTime(PLACE_DWELL_MS));
      expect(savedPage()).toBe(48);
    } finally {
      jest.useRealTimers();
    }
  });

  it("with a screen reader, a slider step takes both pills, then saves the page", async () => {
    mockScreenReader = true;
    useQuranReaderStore.setState({ lastRead: { surah: 18, ayah: 1 } });
    const offered = continueTo(18, getEnginePageIndex().pageOf(18, 1)!);
    await openChrome();
    jest.useFakeTimers();
    try {
      await slide(40);
      await screen.rerender(chromeReaderAt(47, MushafVersion.V4));
      const back = { name: i18n.t("quran.goto.back", { page: "7" }) };
      expect(screen.getByRole("button", back)).toBeOnTheScreen();

      await slide(1);
      expect(onPageChange).toHaveBeenLastCalledWith(48, 48, PAGE_ARRIVAL.TURN);
      await screen.rerender(chromeReaderAt(48, MushafVersion.V4));
      expect(screen.queryByRole("button", back)).toBeNull();
      expect(screen.queryByRole("button", offered)).toBeNull();

      await act(() => jest.advanceTimersByTime(PLACE_DWELL_MS));
      expect(savedPage()).toBe(48);
    } finally {
      jest.useRealTimers();
    }
  });

  it("with a screen reader, saves a jump's page after the pill's time and still offers the old place", async () => {
    mockScreenReader = true;
    useQuranReaderStore.setState({ lastRead: { surah: 18, ayah: 1 } });
    const kahfPage = getEnginePageIndex().pageOf(18, 1)!;
    await openChrome();
    jest.useFakeTimers();
    try {
      const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
      await user.press(screen.getByHintText(i18n.t("a11y.quran.chromeTitleHint")));
      await user.press(screen.getByRole("button", { name: "go to page" }));
      expect(onPageChange).toHaveBeenLastCalledWith(121, 121, PAGE_ARRIVAL.JUMP);
      await screen.rerender(chromeReaderAt(121, MushafVersion.V4));
      jest.mocked(onPageChange).mockClear();

      await act(() => jest.advanceTimersByTime(BACK_PILL_MS + PLACE_DWELL_MS));
      expect(savedPage()).toBe(121);

      await user.press(screen.getByRole("button", continueTo(18, kahfPage)));
      expect(onPageChange).toHaveBeenLastCalledWith(kahfPage, kahfPage, PAGE_ARRIVAL.TURN);
    } finally {
      jest.useRealTimers();
    }
  });

  it("reads a V1 reader's 2.x page into the place once, and offers nothing there", async () => {
    mockState.status = DownloadStatus.COMPLETE;
    useQuranStore.setState({ lastReadPage: 121, currentPage: 121 });
    await renderLaidOut(chromeReaderAt(121, MushafVersion.V1));

    expect(useQuranReaderStore.getState().lastRead).toEqual({ surah: 5, ayah: 77 });
    expect(useQuranStore.getState().lastReadPage).toBe(121);
    expect(screen.queryByText(i18n.t("quran.continue.title"))).toBeNull();
  });

  it("tells a V1 reader once that some pages start at another ayah", async () => {
    mockState.status = DownloadStatus.COMPLETE;
    const title = i18n.t("quran.note1405.title");
    await renderLaidOut(chromeReaderAt(7, MushafVersion.V1));
    expect(screen.getByText(title)).toBeOnTheScreen();

    await userEvent.press(screen.getByRole("button", { name: i18n.t("common.ok") }));
    expect(screen.queryByText(title)).toBeNull();
    await screen.unmount();

    await renderLaidOut(chromeReaderAt(7, MushafVersion.V1));
    expect(screen.queryByText(title)).toBeNull();
  });

  // A new install, a text reader and one who deleted every edition read V1
  // by default, on quran.db's pages: no 1405 pages to tell them of.
  it("tells a V1 reader without V1's pages nothing about the 1405 pages", async () => {
    mockState.status = DownloadStatus.COMPLETE;
    await renderLaidOut(
      cloneElement(chromeReaderAt(7, MushafVersion.V1), { legacyInstalled: false })
    );
    expect(screen.queryByText(i18n.t("quran.note1405.title"))).toBeNull();
    expect(useQuranReaderStore.getState().note1405Seen).toBe(false);
  });

  it("tells V4 readers nothing about the 1405 pages", async () => {
    mockState.status = DownloadStatus.COMPLETE;
    await renderLaidOut(chromeReaderAt(7, MushafVersion.V4));
    expect(screen.queryByText(i18n.t("quran.note1405.title"))).toBeNull();
  });

  // What a screen reader says of an engine page as the reader lands on it.
  const pageSaid = (page: number) =>
    i18n.t("a11y.quran.pageInfo", {
      page,
      surah: localizedSurahName(surahForPage(page)),
      juz: juzForPage(page),
    });

  it("says where the way back lands, and leaves a Go to's landing to the title", async () => {
    // React Native's setup shares one mock; earlier tests' calls are cleared.
    const say = jest.mocked(AccessibilityInfo.announceForAccessibilityWithOptions);
    say.mockClear();
    const places = [7, 47, 121].map(pageSaid);
    const saidPlaces = () => say.mock.calls.map(([line]) => line).filter((l) => places.includes(l));
    await openChrome();
    await tapPage();
    await slide(40);
    await screen.rerender(chromeReaderAt(47, MushafVersion.V4));
    expect(saidPlaces()).toEqual([]);

    await userEvent.press(
      screen.getByRole("button", { name: i18n.t("quran.goto.back", { page: "7" }) })
    );
    await screen.rerender(chromeReaderAt(7, MushafVersion.V4));
    expect(saidPlaces()).toEqual([pageSaid(7)]);

    // Focus returns to the title, which names the new place once.
    await pickInGoTo();
    await screen.rerender(chromeReaderAt(121, MushafVersion.V4));
    expect(saidPlaces()).toEqual([pageSaid(7)]);
    expect(screen.getByHintText(i18n.t("a11y.quran.chromeTitleHint"))).toHaveAccessibleName(
      new RegExp(`page ${121}$`)
    );
  });

  it("lands the footer's turner at the next page's top in Continuous, and says it once", async () => {
    mockState.status = DownloadStatus.COMPLETE;
    mockScreenReader = true;
    useQuranStore.setState({ scrollDirection: ScrollDirection.VERTICAL });
    const say = jest.mocked(AccessibilityInfo.announceForAccessibilityWithOptions);
    say.mockClear();
    const said = () => say.mock.calls.map(([line]) => line).filter((l) => l === pageSaid(8));
    await renderLaidOut(chromeReaderAt(7, MushafVersion.V4));
    const [turner] = screen.container.queryAll(
      (n) => typeof n.type === "string" && n.props.nativeID === pageA11yId(7, PAGE_A11Y_PART.TURNER)
    );
    await fireEvent(turner, "accessibilityAction", { nativeEvent: { actionName: "increment" } });
    expect(onPageChange).toHaveBeenLastCalledWith(8, 8, PAGE_ARRIVAL.TURN);
    await screen.rerender(chromeReaderAt(8, MushafVersion.V4));
    expect(mockJumpTo).toHaveBeenLastCalledWith((mockLive.start / 6) * 7);
    expect(said()).toEqual([pageSaid(8)]);
  });

  it("with a screen reader, the ayah sheet's Go to takes the pill in Continuous, as in Pages", async () => {
    mockScreenReader = true;
    useQuranReaderStore.setState({ lastRead: { surah: 18, ayah: 1 } });
    const offered = continueTo(18, getEnginePageIndex().pageOf(18, 1)!);
    useQuranStore.setState({ scrollDirection: ScrollDirection.VERTICAL });
    await openChrome();
    expect(screen.getByRole("button", offered)).toBeOnTheScreen();
    qvpApi.hitTestView.mockResolvedValue(engineHit({ isExact: false }));
    await longPressPage(7);
    await screen.findByRole("button", { name: i18n.t("quran.listen.playAyah") });
    await act(async () => mockSheetGoTo?.(jumpTo(9)));
    expect(onPageChange).toHaveBeenLastCalledWith(9, 9, PAGE_ARRIVAL.TURN);
    await screen.rerender(chromeReaderAt(9, MushafVersion.V4));
    expect(screen.queryByRole("button", offered)).toBeNull();
  });

  describe("a similar ayah's Go to", () => {
    // 2:40 on page 7 and 3:20 on page 52: another surah, another spread.
    const FROM = { surah: 2, ayah: 40 };
    const TO = { surah: 3, ayah: 20 };
    const member = (at: { surah: number; ayah: number }, page: number) => ({
      surahNumber: at.surah,
      ayahNumber: at.ayah,
      ord: at.ayah,
      text: "text",
      page,
      surahNameArabic: localizedSurahName(at.surah),
      surahNameTransliterated: localizedSurahName(at.surah),
      highlightSpans: null,
    });
    const toPage = () => getEnginePageIndex().pageOf(TO.surah, TO.ayah)!;
    const ayahSaid = (at: { surah: number; ayah: number }) =>
      i18n.t("a11y.quran.ayahText", {
        surah: localizedSurahName(at.surah),
        ayah: formatNumberToLocale(String(at.ayah)),
      });
    const backLabel = () =>
      i18n.t("quran.goto.backToAyah", {
        surah: localizedSurahName(FROM.surah),
        ayah: formatNumberToLocale(String(FROM.ayah)),
      });
    const back = () => ({ name: backLabel() });
    // The bands the engine page draws, by the page it prints.
    const bandsOn = (page: number): { target: string; style: { transitionMs?: number } }[] =>
      screen
        .queryAllByTestId("qvp-page-view")
        .find((v) => v.props.pageUri.endsWith(`${String(page).padStart(3, "0")}.qvp`))?.props
        .highlights ?? [];
    const marked = (page: number, at: { surah: number; ayah: number }) =>
      bandsOn(page).some((b) => b.target === `${at.surah}:${at.ayah}`);

    // Long-presses 2:40, opens its similar ayahs and takes the other one.
    const jumpToSimilar = async (to = TO) => {
      mockSimilar = {
        id: "g",
        keyword: null,
        rule: null,
        showContext: false,
        curated: true,
        members: [member(FROM, 7), member(to, 50)],
      };
      qvpApi.hitTestView.mockResolvedValue(
        engineHit({ ayahKey: "2:40", wordKey: null, isExact: false })
      );
      await longPressPage(7);
      const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
      await user.press(await screen.findByText(i18n.t("quran.mutashabihat.row")));
      // The group lists 2:40, then the other.
      const goTos = await screen.findAllByRole("button", {
        name: new RegExp(`^${i18n.t("quran.mutashabihat.goto")} `),
      });
      await user.press(goTos[1]);
    };

    it("lands on the ayah's page, marks the ayah, says it and offers the way back", async () => {
      const say = jest.mocked(AccessibilityInfo.announceForAccessibilityWithOptions);
      say.mockClear();
      await openChrome();
      await jumpToSimilar();
      const stored = storedPageFor(getEnginePageIndex(), toPage(), MushafVersion.V4);
      expect(onPageChange).toHaveBeenLastCalledWith(stored, toPage(), PAGE_ARRIVAL.TURN);
      await screen.rerender(chromeReaderAt(stored, MushafVersion.V4));

      expect(marked(toPage(), TO)).toBe(true);
      expect(say.mock.calls.map(([line]) => line)).toContain(ayahSaid(TO));
      expect(screen.getByRole("button", back())).toBeOnTheScreen();
      expect(screen.getByText(backLabel())).toBeOnTheScreen();
    });

    it("names the ayah the way back returns to in Arabic", async () => {
      await i18n.changeLanguage("ar");
      try {
        await openChrome();
        await jumpToSimilar();
        const name = "العودة إلى الآية ٤٠ من سورة البقرة";
        expect(screen.getByRole("button", { name })).toBeOnTheScreen();
        expect(screen.getByText(name)).toBeOnTheScreen();
      } finally {
        await i18n.changeLanguage("en");
      }
    });

    it("offers no way back for an ayah on the page in view", async () => {
      const near = { surah: 2, ayah: 45 };
      expect(getEnginePageIndex().pageOf(near.surah, near.ayah)).toBe(7);
      await openChrome();
      await jumpToSimilar(near);
      await screen.rerender(chromeReaderAt(7, MushafVersion.V4));
      expect(marked(7, near)).toBe(true);
      expect(screen.queryByRole("button", { name: /^Back to / })).toBeNull();
    });

    it("says the ayah it lands on in Arabic", async () => {
      const say = jest.mocked(AccessibilityInfo.announceForAccessibilityWithOptions);
      await i18n.changeLanguage("ar");
      try {
        say.mockClear();
        await openChrome();
        await jumpToSimilar();
        expect(say.mock.calls.map(([line]) => line)).toContain("سورة آل عمران، الآية ٢٠");
      } finally {
        await i18n.changeLanguage("en");
      }
    });

    it("takes the way back to the ayah it left, and marks that ayah", async () => {
      const say = jest.mocked(AccessibilityInfo.announceForAccessibilityWithOptions);
      await openChrome();
      await jumpToSimilar();
      const stored = storedPageFor(getEnginePageIndex(), toPage(), MushafVersion.V4);
      await screen.rerender(chromeReaderAt(stored, MushafVersion.V4));
      say.mockClear();

      await userEvent.press(screen.getByRole("button", back()));
      expect(onPageChange).toHaveBeenLastCalledWith(7, 7, PAGE_ARRIVAL.TURN);
      await screen.rerender(chromeReaderAt(7, MushafVersion.V4));
      expect(marked(7, FROM)).toBe(true);
      expect(say.mock.calls.map(([line]) => line)).toContain(ayahSaid(FROM));
      expect(screen.queryByRole("button", back())).toBeNull();
    });

    it("takes the mark and the way back away after a while, as the slider's", async () => {
      await openChrome();
      jest.useFakeTimers({ doNotFake: ["Date"] });
      try {
        await jumpToSimilar();
        const stored = storedPageFor(getEnginePageIndex(), toPage(), MushafVersion.V4);
        await screen.rerender(chromeReaderAt(stored, MushafVersion.V4));
        expect(marked(toPage(), TO)).toBe(true);
        await act(() => jest.advanceTimersByTime(LANDING_MARK_MS - 1));
        expect(marked(toPage(), TO)).toBe(true);
        await act(() => jest.advanceTimersByTime(1));
        expect(marked(toPage(), TO)).toBe(false);
        expect(screen.getByRole("button", back())).toBeOnTheScreen();
        await act(() => jest.advanceTimersByTime(BACK_PILL_MS - LANDING_MARK_MS));
        expect(screen.queryByRole("button", back())).toBeNull();
      } finally {
        jest.useRealTimers();
      }
    });

    it("fades the mark in, and shows it at once with Reduce Motion on", async () => {
      await openChrome();
      await jumpToSimilar();
      const stored = storedPageFor(getEnginePageIndex(), toPage(), MushafVersion.V4);
      await screen.rerender(chromeReaderAt(stored, MushafVersion.V4));
      const mark = () => bandsOn(toPage()).find((b) => b.target === `${TO.surah}:${TO.ayah}`);
      expect(mark()?.style.transitionMs).toBeGreaterThan(0);

      mockReduceMotion = true;
      await screen.rerender(chromeReaderAt(stored, MushafVersion.V4));
      expect(mark()?.style.transitionMs).toBe(0);
    });

    it("lands on the ayah's line in Continuous, and the way back on the line it left", async () => {
      useQuranStore.setState({ scrollDirection: ScrollDirection.VERTICAL });
      await openChrome();
      mockJumpTo.mockClear();
      // Every page's rows: another ayah on its first line and 2:40 on its
      // fifth; lines are 52 pt apart.
      qvpApi.ayahs.mockResolvedValue([
        { surah: 9, ayah: 9, firstWord: 0, nWords: 2 },
        { ...FROM, firstWord: 40, nWords: 2 },
      ]);
      qvpApi.wordBoundsView.mockImplementation(async (word = 0) => ({
        x0: 10,
        y0: 40 + Math.floor(word / 10) * 52,
        x1: 60,
        y1: 80 + Math.floor(word / 10) * 52,
      }));
      await jumpToSimilar();
      const stored = storedPageFor(getEnginePageIndex(), toPage(), MushafVersion.V4);
      expect(onPageChange).toHaveBeenLastCalledWith(stored, toPage(), PAGE_ARRIVAL.TURN);
      await screen.rerender(chromeReaderAt(stored, MushafVersion.V4));
      // Page 52 here holds no row for the ayah, so the jump rests at its top.
      const slot = mockAutoScroll.mock.calls[0][0].initialOffset / 6;
      await waitFor(() => expect(mockJumpTo).toHaveBeenLastCalledWith((toPage() - 1) * slot));
      expect(screen.getByRole("button", back())).toBeOnTheScreen();

      // The page answers only when let: until then the landing is neither marked nor said.
      const waiting: (() => void)[] = [];
      const lines = qvpApi.wordBoundsView.getMockImplementation()!;
      qvpApi.wordBoundsView.mockImplementation(
        (word) => new Promise((done) => waiting.push(() => done(lines(word))))
      );
      const say = jest.mocked(AccessibilityInfo.announceForAccessibilityWithOptions);
      say.mockClear();
      // Fake time, so the page's slowness is not taken for one that never answers.
      jest.useFakeTimers({ doNotFake: ["Date"] });
      try {
        const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
        await user.press(screen.getByRole("button", back()));
        await screen.rerender(chromeReaderAt(7, MushafVersion.V4));
        expect(marked(7, FROM)).toBe(false);
        expect(say.mock.calls.map(([line]) => line)).not.toContain(ayahSaid(FROM));

        qvpApi.wordBoundsView.mockImplementation(lines);
        await act(async () => waiting.forEach((answer) => answer()));
        await waitFor(() => expect(mockJumpTo).toHaveBeenLastCalledWith(6 * slot + 4 * 52));
        expect(marked(7, FROM)).toBe(true);
      } finally {
        jest.useRealTimers();
      }
      expect(say.mock.calls.map(([line]) => line)).toContain(ayahSaid(FROM));
    });

    it("keeps the way back with a screen reader until the next turn", async () => {
      mockScreenReader = true;
      await openChrome();
      jest.useFakeTimers({ doNotFake: ["Date"] });
      try {
        await jumpToSimilar();
        const stored = storedPageFor(getEnginePageIndex(), toPage(), MushafVersion.V4);
        await screen.rerender(chromeReaderAt(stored, MushafVersion.V4));
        await act(() => jest.advanceTimersByTime(BACK_PILL_MS));
        expect(screen.getByRole("button", back())).toBeOnTheScreen();

        await slide(1);
        expect(screen.queryByRole("button", back())).toBeNull();
      } finally {
        jest.useRealTimers();
      }
    });
  });

  // Another tab or Home keeps the reader mounted; the glide must not move the
  // hidden column, and coming back leaves it paused.
  it("pauses the glide when the reader leaves, and stays paused on return", async () => {
    useQuranReaderStore.setState({ view: ReaderView.SIMPLE });
    useQuranStore.setState({ scrollDirection: ScrollDirection.VERTICAL });
    mockState.status = DownloadStatus.COMPLETE;
    await renderLaidOut(chromeReaderAt(7, MushafVersion.V4));
    await fireEvent.press(
      screen.getByRole("button", { name: i18n.t("a11y.quran.autoScrollPlay") })
    );
    expect(mockAutoScroll).toHaveBeenLastCalledWith(expect.objectContaining({ playing: true }));

    mockFocused = false;
    try {
      const before = mockAutoScroll.mock.calls.length;
      await screen.rerender(chromeReaderAt(7, MushafVersion.V4));
      const away = mockAutoScroll.mock.calls.slice(before);
      expect(away.length).toBeGreaterThan(0);
      expect(away.every(([params]) => !params.playing)).toBe(true);
    } finally {
      mockFocused = true;
    }
    await screen.rerender(chromeReaderAt(7, MushafVersion.V4));
    expect(mockAutoScroll).toHaveBeenLastCalledWith(expect.objectContaining({ playing: false }));
    expect(
      screen.getByRole("button", { name: i18n.t("a11y.quran.autoScrollPlay") })
    ).toBeOnTheScreen();
  });

  it("opens no ayah sheet in Continuous for a touch that scrolled, and opens for a new one", async () => {
    useQuranStore.setState({ scrollDirection: ScrollDirection.VERTICAL });
    await openChrome();
    qvpApi.hitTestView.mockResolvedValue(engineHit({ isExact: false }));
    const playAyah = { name: i18n.t("quran.listen.playAyah") };
    mockTouchScrolled = true;
    try {
      await longPressPage(7);
      expect(screen.queryByRole("button", playAyah)).toBeNull();
    } finally {
      mockTouchScrolled = false;
    }
    await longPressPage(7);
    expect(await screen.findByRole("button", playAyah)).toBeOnTheScreen();
  });

  describe("in Continuous, while the reader's finger or its coast moves the column", () => {
    const openColumn = async () => {
      useQuranStore.setState({ scrollDirection: ScrollDirection.VERTICAL });
      mockState.status = DownloadStatus.COMPLETE;
      await renderLaidOut(chromeReaderAt(7, MushafVersion.V4));
    };
    // The column one page further down, as the list reports it.
    const coastTo = async (page: number) => {
      await act(async () => mockLive.offset.set((mockLive.start / 6) * (page - 1)));
      await screen.rerender(chromeReaderAt(page, MushafVersion.V4));
    };
    const back = { name: i18n.t("quran.goto.backToRecitation") };

    it("lands the way back to the recitation pressed mid-coast, and holds again for the next drag", async () => {
      await openColumn();
      await act(async () => mockMoving.set(true));
      const { recited, stored } = await recitePage9();
      expect(onPageChange).not.toHaveBeenCalledWith(stored, stored, PAGE_ARRIVAL.TURN);
      await coastTo(8);

      await userEvent.press(screen.getByRole("button", back));
      expect(onPageChange).toHaveBeenLastCalledWith(stored, stored, PAGE_ARRIVAL.TURN);
      await screen.rerender(chromeReaderAt(stored, MushafVersion.V4));
      expect(mockJumpTo).toHaveBeenLastCalledWith((mockLive.start / 6) * (stored - 1));
      expect(screen.queryByRole("button", back)).toBeNull();

      // A drag begun after the landing holds the follow again.
      await act(async () => mockMoving.set(true));
      const later = getEnginePageIndex().firstAyahOn(10);
      if (!later || later.surah !== recited.surah) throw new Error("Page 10 goes on the surah");
      onPageChange.mockClear();
      await act(async () =>
        useQuranAudioStore.setState(
          playState({ surah: recited.surah, fromAyah: later.ayah, toAyah: later.ayah + 5 })
        )
      );
      expect(onPageChange).not.toHaveBeenCalled();
      await act(async () => useQuranAudioStore.getState().resetPlayback());
    });
  });

  it("says where the footer's turner lands", async () => {
    mockState.status = DownloadStatus.COMPLETE;
    mockScreenReader = true;
    const say = jest.mocked(AccessibilityInfo.announceForAccessibilityWithOptions);
    say.mockClear();
    const said = () => say.mock.calls.map(([line]) => line).filter((l) => l === pageSaid(8));
    await renderLaidOut(chromeReaderAt(7, MushafVersion.V4));
    const [turner] = screen.container.queryAll(
      (n) => typeof n.type === "string" && n.props.nativeID === pageA11yId(7, PAGE_A11Y_PART.TURNER)
    );
    await fireEvent(turner, "accessibilityAction", { nativeEvent: { actionName: "increment" } });
    expect(onPageChange).toHaveBeenLastCalledWith(8, 8, PAGE_ARRIVAL.TURN);
    await screen.rerender(chromeReaderAt(8, MushafVersion.V4));
    expect(said()).toEqual([pageSaid(8)]);
  });

  it("says the way back again on a second return to the same page", async () => {
    const say = jest.mocked(AccessibilityInfo.announceForAccessibilityWithOptions);
    say.mockClear();
    const said = () => say.mock.calls.filter(([line]) => line === pageSaid(7));
    const leaveAndReturn = async () => {
      await slide(40);
      await screen.rerender(chromeReaderAt(47, MushafVersion.V4));
      await userEvent.press(
        screen.getByRole("button", { name: i18n.t("quran.goto.back", { page: "7" }) })
      );
      await screen.rerender(chromeReaderAt(7, MushafVersion.V4));
    };
    await openChrome();
    await tapPage();

    await leaveAndReturn();
    await leaveAndReturn();

    expect(said()).toEqual([
      [pageSaid(7), { queue: true }],
      [pageSaid(7), { queue: true }],
    ]);
  });

  // Each line keeps its own key, so equal counts still say both.
  it("says a hide step and a way back's landing that share a count", async () => {
    const error = jest.spyOn(console, "error");
    const say = jest.mocked(AccessibilityInfo.announceForAccessibilityWithOptions);
    say.mockClear();
    const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockClear();
    const first = getEnginePageIndex().firstAyahOn(7);
    if (!first) throw new Error("The fixture prints no ayah on page 7");
    qvpApi.words.mockResolvedValue([
      { index: 0, ...first, word: 1 },
      { index: 1, ...first, word: 2 },
    ]);
    await openChrome();
    await tapPage();
    await slide(40);
    await screen.rerender(chromeReaderAt(47, MushafVersion.V4));
    await userEvent.press(
      screen.getByRole("button", { name: i18n.t("quran.goto.back", { page: "7" }) })
    );
    await screen.rerender(chromeReaderAt(7, MushafVersion.V4));
    const hide = i18n.t("quran.hideAyahs.title");
    if (!screen.queryByRole("button", { name: hide })) await tapPage();
    await userEvent.press(screen.getByRole("button", { name: hide }));
    await waitFor(() => expect(screen.getByTestId("qvp-page-view").props.mask).not.toBeNull());

    await userEvent.press(screen.getByRole("button", { name: i18n.t("quran.hideAyahs.nextWord") }));

    const wordSaid = i18n.t("a11y.quran.hideWordShown", { ayah: String(first.ayah), word: "1" });
    expect(announce.mock.calls.filter(([line]) => line === wordSaid)).toHaveLength(1);
    expect(say.mock.calls.filter(([line]) => line === pageSaid(7))).toHaveLength(1);
    const sameKey = error.mock.calls.filter(([line]) => String(line).includes("same key"));
    expect(sameKey).toEqual([]);
    error.mockRestore();
  });

  const startReading = () =>
    screen.queryByRole("button", { name: i18n.t("quran.reader.view.start") });

  it("opens the Simple view's ayah sheet from a press in the Simple view", async () => {
    mockState.status = DownloadStatus.COMPLETE;
    useQuranReaderStore.setState({ view: ReaderView.SIMPLE });
    qvpApi.hitTestView.mockResolvedValue(engineHit({ isExact: false }));
    await renderReader(true, MushafVersion.V4, true);

    await longPressPage(Number(/(\d+)\.qvp$/.exec(pageInHand())?.[1]));
    const more = { name: i18n.t("quran.ayahSheet.more") };
    expect(await screen.findByRole("button", more)).toBeOnTheScreen();
  });

  it("keeps the Simple bars out of the box the page is sized from", async () => {
    mockState.status = DownloadStatus.COMPLETE;
    useQuranReaderStore.setState({ view: ReaderView.SIMPLE });
    await renderLaidOut(chromeReaderAt(7, MushafVersion.V4));

    const frame = screen.getByTestId(ENGINE_READER_PART.FRAME);
    expect(screen.getByTestId(SIMPLE_CHROME_PART.TOP_BAR)).toBeOnTheScreen();
    expect(screen.getByTestId(SIMPLE_CHROME_PART.BOTTOM_BAR)).toBeOnTheScreen();
    expect(within(frame).queryByTestId(SIMPLE_CHROME_PART.TOP_BAR)).toBeNull();
    expect(within(frame).getByTestId("qvp-page-view")).toBeOnTheScreen();
    expect(screen.queryByTestId(FULL_CHROME_PART.PAGE)).toBeNull();
  });

  it("draws the page only for the saved view, once it is read", async () => {
    mockState.status = DownloadStatus.COMPLETE;
    useQuranReaderStore.setState({ view: ReaderView.SIMPLE });
    let read = false;
    let finished = () => {};
    const persist = useQuranReaderStore.persist;
    const hasHydrated = jest.spyOn(persist, "hasHydrated").mockImplementation(() => read);
    const onFinish = jest.spyOn(persist, "onFinishHydration").mockImplementation((listener) => {
      finished = () => listener(useQuranReaderStore.getState());
      return () => {};
    });
    try {
      await renderLaidOut(chromeReaderAt(7, MushafVersion.V4));
      // The page size waits on the same read, so no guessed view sizes a page.
      expect(screen.queryAllByTestId(ENGINE_PAGE_FOOT)).toEqual([]);

      await act(async () => {
        read = true;
        finished();
      });
      expect(screen.getAllByTestId(ENGINE_PAGE_FOOT).length).toBeGreaterThan(0);
      expect(screen.getByTestId(SIMPLE_CHROME_PART.TOP_BAR)).toBeOnTheScreen();
    } finally {
      hasHydrated.mockRestore();
      onFinish.mockRestore();
    }
  });

  it("asks for a view over the page on the first open, and reads in the one kept", async () => {
    mockState.status = DownloadStatus.COMPLETE;
    useQuranReaderStore.setState({ view: null });
    await renderLaidOut(chromeReaderAt(7, MushafVersion.V4));
    // The page is drawn behind the chooser, out of a screen reader's reach.
    const hidden = { includeHiddenElements: true };
    expect(screen.getAllByTestId("qvp-page-view", hidden).length).toBeGreaterThan(0);
    expect(screen.queryAllByTestId("qvp-page-view")).toEqual([]);

    await userEvent
      .setup()
      .press(screen.getByRole("button", { name: i18n.t("quran.reader.view.start") }));

    expect(useQuranReaderStore.getState().view).not.toBeNull();
    expect(startReading()).toBeNull();
  });

  it("draws no bars until the kept view is read", async () => {
    mockState.status = DownloadStatus.COMPLETE;
    // The largest app text suggests Simple; the reader kept Full, read from
    // disk after the first draw.
    usePreferencesStore.setState({ textSize: TextSize.MAX });
    useQuranReaderStore.setState({ view: null });
    const hold = holdHydration(useQuranReaderStore);
    try {
      await renderLaidOut(chromeReaderAt(7, MushafVersion.V4));
      expect(screen.queryByTestId(SIMPLE_CHROME_PART.TOP_BAR)).toBeNull();
      expect(screen.queryByTestId(FULL_CHROME_PART.PAGE)).toBeNull();

      await act(async () => {
        useQuranReaderStore.setState({ view: ReaderView.FULL });
        hold.land();
      });

      expect(screen.getByTestId(FULL_CHROME_PART.PAGE)).toBeOnTheScreen();
      expect(screen.queryByTestId(SIMPLE_CHROME_PART.TOP_BAR)).toBeNull();
    } finally {
      hold.restore();
      usePreferencesStore.setState({ textSize: TextSize.DEFAULT });
    }
  });

  it("tells the screen the view question is open until a view is kept", async () => {
    mockState.status = DownloadStatus.COMPLETE;
    useQuranReaderStore.setState({ view: null });
    const onViewPendingChange = jest.fn();
    await renderLaidOut(chromeReaderAt(7, MushafVersion.V4, onViewPendingChange));
    expect(onViewPendingChange).toHaveBeenLastCalledWith(true);

    await userEvent
      .setup()
      .press(screen.getByRole("button", { name: i18n.t("quran.reader.view.start") }));

    expect(onViewPendingChange).toHaveBeenLastCalledWith(false);
    await act(async () => screen.unmount());
    expect(onViewPendingChange).toHaveBeenLastCalledWith(null);
  });

  it("asks for no view where the screen draws its own bars", async () => {
    mockState.status = DownloadStatus.COMPLETE;
    useQuranReaderStore.setState({ view: null });
    await renderReader(true, MushafVersion.V4, true);

    expect(startReading()).toBeNull();
  });
});

// The host elements from the root down to `node`.
const hostPathTo = (node: HostElement) => {
  const path: HostElement[] = [];
  for (let at: HostElement | null = node; at; at = at.parent) {
    if (typeof at.type === "string") path.unshift(at);
  }
  return path;
};

// Whether `upper` draws over `lower`: under their nearest shared parent, the
// branch with the higher zIndex wins, then the later one.
const drawsOver = (upper: HostElement, lower: HostElement) => {
  const up = hostPathTo(upper);
  const low = hostPathTo(lower);
  let split = 0;
  while (up[split] === low[split]) split += 1;
  const zOf = (node: HostElement) => styleOf(node)?.zIndex ?? 0;
  const [a, b] = [up[split], low[split]];
  if (zOf(a) !== zOf(b)) return zOf(a) > zOf(b);
  const order = hostNodesIn(up[split - 1]);
  return order.indexOf(a) > order.indexOf(b);
};

describe("EngineReader on an iPad held sideways", () => {
  const t = i18n.t.bind(i18n);
  const pageWidth = () =>
    StyleSheet.flatten(screen.getAllByTestId("qvp-page-view")[0].props.style).width;

  beforeEach(() => {
    mockState.status = DownloadStatus.COMPLETE;
    mockIpad = true;
    useQuranReaderStore.setState({ pageSize: null });
  });
  afterEach(() => {
    mockIpad = false;
  });

  it("opens the facing page a pinch set the text size on", async () => {
    useQuranReaderStore.setState({ pageSize: EnginePageSize.WHOLE });
    await renderWithTheme(readerAt(7, true, MushafVersion.V4, true));
    await layOutFrame(IPAD_LANDSCAPE);
    const all = { includeHiddenElements: true };
    const views = screen.getAllByTestId("qvp-page-view", all);
    const facing = views.findIndex((view) => String(view.props.pageUri).includes("008"));
    await touchPage(8);
    await act(async () =>
      views[facing].props.onZoomChanged({ mode: "stepped", step: 1, zoom: 1.4 })
    );
    await waitFor(() => expect(useQuranReaderStore.getState().pageTextStep).toBe(1));
    expect(onPageChange.mock.lastCall?.[0]).toBe(8);
  });

  it("stays at the larger text size from one page to the next", async () => {
    useQuranReaderStore.setState({ pageSize: EnginePageSize.WHOLE, pageTextStep: 1 });
    await renderWithTheme(readerAt(7, true, MushafVersion.V4, true));
    await layOutFrame(IPAD_LANDSCAPE);
    // The screen's own layout shows two pages here.
    expect(screen.getAllByTestId("qvp-page-view")).toHaveLength(1);
    const width = pageWidth();
    await screen.rerender(readerAt(8, true, MushafVersion.V4, true));
    expect(screen.getAllByTestId("qvp-page-view")).toHaveLength(1);
    expect(pageWidth()).toBe(width);
  });

  // Larger text shows one page, whatever the screen's own layout is.
  it("turns to the facing page with the recitation at a larger text size", async () => {
    useQuranReaderStore.setState({ pageSize: EnginePageSize.WHOLE, pageTextStep: 1 });
    await renderWithTheme(readerAt(7, true, MushafVersion.V4, true));
    await layOutFrame(IPAD_LANDSCAPE);
    const recited = getEnginePageIndex().firstAyahOn(8);
    if (!recited) throw new Error("The fixture prints no ayah on page 8");
    await act(async () =>
      useQuranAudioStore.setState(
        playState({ surah: recited.surah, fromAyah: recited.ayah, toAyah: recited.ayah + 2 })
      )
    );
    expect(onPageChange.mock.lastCall?.[0]).toBe(8);
    await act(async () => useQuranAudioStore.getState().resetPlayback());
  });

  it("waits for the stored pick, asks over the whole page, and draws the larger page on Larger", async () => {
    const hold = holdHydration(useQuranReaderStore);
    try {
      await renderWithTheme(readerAt(41, true, MushafVersion.V4, true));
      await layOutFrame(IPAD_LANDSCAPE);
      expect(screen.queryAllByTestId("qvp-page-view")).toHaveLength(0);

      await act(async () => hold.land());
      expect(screen.getByTestId(ENGINE_PAGE_SIZE_CHOICE.CARD)).toBeTruthy();
      const whole = pageWidth();

      await userEvent
        .setup()
        .press(screen.getByRole("radio", { name: t("quran.engine.pageSize.larger") }));
      expect(pageWidth()).toBeGreaterThan(whole);
    } finally {
      hold.restore();
    }
  });
  it.each([
    ["", false],
    [" while a screen reader holds the bars up", true],
  ])("asks for the page size over Simple's bars%s", async (_case, reader) => {
    mockScreenReader = reader;
    useQuranReaderStore.setState({ view: ReaderView.SIMPLE });
    try {
      await renderWithTheme(
        <EngineReader
          enabled
          currentPage={41}
          version={MushafVersion.V4}
          fontSize={24}
          legacyInstalled
          onPageChange={onPageChange}
          onTap={onTap}
          chrome={{ onBack: jest.fn(), tray: {} }}>
          <Text>{"today's reader"}</Text>
        </EngineReader>
      );
      await layOutFrame(IPAD_LANDSCAPE);

      const card = screen.getByTestId(ENGINE_PAGE_SIZE_CHOICE.CARD);
      for (const bar of [SIMPLE_CHROME_PART.TOP_BAR, SIMPLE_CHROME_PART.BOTTOM_BAR]) {
        expect([bar, drawsOver(card, screen.getByTestId(bar))]).toEqual([bar, true]);
      }
    } finally {
      mockScreenReader = false;
    }
  });

  it("asks for the view once the page size is picked", async () => {
    useQuranReaderStore.setState({ view: null });
    await renderWithTheme(
      <EngineReader
        enabled
        currentPage={41}
        version={MushafVersion.V4}
        fontSize={24}
        legacyInstalled
        onPageChange={onPageChange}
        onTap={onTap}
        chrome={{ onBack: jest.fn(), tray: {} }}>
        <Text>{"today's reader"}</Text>
      </EngineReader>
    );
    await layOutFrame(IPAD_LANDSCAPE);
    const start = () => screen.queryByRole("button", { name: t("quran.reader.view.start") });
    expect(screen.getByTestId(ENGINE_PAGE_SIZE_CHOICE.CARD)).toBeTruthy();
    expect(start()).toBeNull();

    await act(() => useQuranReaderStore.getState().setPageSize(EnginePageSize.WHOLE));

    expect(useQuranReaderStore.getState().view).toBeNull();

    expect(start()).toBeOnTheScreen();
  });
});

describe("EngineReader colours and reading", () => {
  it("paints the page in the colour picked, on Auto too", async () => {
    mockState.status = DownloadStatus.COMPLETE;
    useQuranReaderStore.setState({ pageTone: PageTone.WHITE });
    await renderLaidOut(readerAt(7, true, MushafVersion.V4, true));

    const [page] = screen.getAllByTestId("qvp-page-view", { includeHiddenElements: true });
    expect(page.props.paperColor).toBe("#FFFFFF");
    expect(page.props.defaultInk).toBe("#1A1A1A");
  });

  it("reads the saved place as text when Text is the reading choice", async () => {
    mockState.status = DownloadStatus.COMPLETE;
    useQuranStore.setState({ readerMode: ReaderViewMode.TEXT });
    await renderLaidOut(readerAt(7, true, MushafVersion.V4, true));

    expect(screen.getByText("text 7")).toBeTruthy();
    expect(screen.queryByTestId("qvp-page-view", { includeHiddenElements: true })).toBeNull();
    expect(screen.queryByText(i18n.t("quran.engine.notDownloaded"))).toBeNull();
  });

  it("reads text in the colour picked, on Auto too", async () => {
    mockState.status = DownloadStatus.COMPLETE;
    useQuranReaderStore.setState({ pageTone: PageTone.WHITE });
    useQuranStore.setState({ readerMode: ReaderViewMode.TEXT });
    await renderLaidOut(readerAt(7, true, MushafVersion.V4, true));

    expect(screen.getByTestId(`text-theme-${QuranTheme.LIGHT}`)).toBeTruthy();
  });

  it("draws a dark V4 page at Night without the dark image pages", async () => {
    mockState.status = DownloadStatus.COMPLETE;
    useQuranStore.setState({
      quranTheme: QuranTheme.NEDAA_DARK,
      quranThemeOverride: true,
      versionDownloads: {},
    });
    await renderLaidOut(readerAt(7, true, MushafVersion.V4, true));

    const [page] = screen.getAllByTestId("qvp-page-view", { includeHiddenElements: true });
    expect(page.props.paperColor).toBe(NIGHT_PAPER);
  });
});
