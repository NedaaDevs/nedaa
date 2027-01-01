import { act, fireEvent, screen, userEvent } from "@testing-library/react-native";
import { BackHandler, StyleSheet } from "react-native";
import { SafeAreaFrameContext } from "react-native-safe-area-context";
import type { ComponentProps, ForwardedRef, ReactNode } from "react";

import QuranScreen from "@/app/(tabs)/quran";
import { FULL_CHROME_PART, type ChromeActions } from "@/components/quran/engine/chrome/FullChrome";
import { ReaderTopEdge, screenTopEdgeId } from "@/components/navigation/screen-edge";
import { AUDIO_PLAYER_CONTROL_SIZE } from "@/constants/AudioPlayer";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import {
  QURAN_LIBRARY_TAB,
  QURAN_SCREEN_ID,
  QURAN_THEME_COLORS,
  SIZE_HINT_MS,
} from "@/constants/Quran";
import {
  DownloadStatus,
  MushafVersion,
  QuranDbReadyState,
  QuranTheme,
  ReaderViewMode,
  type QuranThemeType,
} from "@/enums/quran";
import { ENGINE_READER_PART } from "@/components/quran/engine/EngineReaderBody";
import { TRAY_PART } from "@/components/quran/engine/chrome/Tray";
import { READER_PANEL_PART } from "@/components/quran/sheets/ReaderBottomSheet";
import { BOTTOM_SHEET_PART } from "@/test-helpers/bottomSheetMock";
import { FOLD, PHONE, WINDOWS, setWindow } from "@/test-helpers/window";
import * as readerSpread from "@/utils/readerSpread";
import * as enginePageBox from "@/utils/enginePageBox";
import { EngineMushaf, EnginePageSize, ReaderView, TrayItem } from "@/enums/quranReader";
import { AppMode } from "@/enums/app";
import i18n from "@/localization/i18n";
import { usePreferencesStore } from "@/stores/preferences";
import { useBookmarkStore } from "@/stores/quranBookmarks";
import { useQuranStore } from "@/stores/quran";
import { useQuranReaderStore } from "@/stores/quranReader";
import { QuranDownload } from "@/services/quran-download";
import { QuranRevealContext } from "@/contexts/QuranRevealContext";
import { androidBack } from "@/test-helpers/backHandler";
import { holdHydration } from "@/test-helpers/hydration";
import { fixtureAtlas } from "@/test-helpers/engineAtlasMock";
import { renderWithTheme } from "@/test-helpers/theme";
import { engineOpensAt, pageIndexFromAtlas } from "@/utils/mushafAddress";
import { PAGE_TAP_PART, TAP_SETTLE_MS } from "@/utils/readerGestures";

// Whether this phone runs the engine; a 32-bit x86 Android one does not.
const mockRuns = { engine: true };
jest.mock("@/services/quran-engine/engineSupport", () => {
  const { useQuranReaderStore: store } = jest.requireActual("@/stores/quranReader");
  return {
    canRunEngine: () => mockRuns.engine,
    useEngineOn: () =>
      store((state: { engineEnabled: boolean }) => state.engineEnabled) && mockRuns.engine,
  };
});

const mockRouter = {
  navigate: jest.fn(),
  back: jest.fn(),
  canGoBack: () => true,
  replace: jest.fn(),
  push: jest.fn(),
};
let mockFocused = true;
jest.mock("expo-router", () => ({
  useIsFocused: () => mockFocused,
  useRouter: () => mockRouter,
}));
const PROOF_INSETS = { top: 12, right: 8, bottom: 16, left: 4 };
jest.mock("react-native-safe-area-context", () => {
  const mock = jest.requireActual("@/test-helpers/safeAreaMock");
  return {
    ...mock,
    useSafeAreaInsets: () => (mockRealPanels ? PROOF_INSETS : mock.useSafeAreaInsets()),
  };
});
jest.mock("react-native-reanimated", () => {
  const mock = jest.requireActual("@/test-helpers/reanimatedMock");
  const { FlatList } = jest.requireActual("react-native");
  return {
    ...mock,
    __esModule: true,
    default: { ...mock.default, FlatList },
    Extrapolation: { CLAMP: "clamp" },
    SlideInDown: mock.FadeIn,
    SlideOutDown: mock.FadeOut,
  };
});
jest.mock("@/hooks/useHaptic", () => jest.requireActual("@/test-helpers/hapticMock"));
let mockRealPanels = false;
let mockSimpleView = false;
jest.mock("@gorhom/bottom-sheet", () => jest.requireActual("@/test-helpers/bottomSheetMock"));
jest.mock("@quran.ws/qvp-react-native", () => jest.requireActual("@/test-helpers/qvpMock"));

jest.mock("expo-network", () => ({
  ...jest.requireActual("expo-network"),
  useNetworkState: () => ({ isConnected: true, isInternetReachable: true }),
}));
const mockEngineData = {
  status: DownloadStatus.COMPLETE,
  mushaf: EngineMushaf.MADINAH_1441,
};
jest.mock("@/services/quran-engine/engineData", () => ({
  EngineData: {
    pageUri: (page: number) => `file:///page-${page}.qvp`,
    ornamentsUri: () => "",
    hasTajweed: () => false,
    snapshot: () => mockEngineData,
    chosenSnapshot: () => mockEngineData,
    of: () => ({ snapshot: () => mockEngineData }),
    subscribe: () => () => {},
    status: async () => mockEngineData,
    suspend: jest.fn(),
  },
}));

const CLASSIC_PROOF_FRAME = "classic-proof-frame";
let mockClassicFrame: { width: number; height: number } | null;
const mockClassicBox = jest.fn();
jest.mock("@/components/quran/QuranPage", () => ({
  __esModule: true,
  default: ({ page, width }: { page: number; width: number }) => {
    mockClassicBox({ page, width });
    return null;
  },
}));
const mockContentDb: { state: QuranDbReadyState; showGate: boolean } = {
  state: QuranDbReadyState.READY,
  showGate: false,
};
jest.mock("@/hooks/useQuranContentDbReady", () => ({
  useQuranContentDbReady: () => ({ ...mockContentDb, retry: jest.fn() }),
}));
jest.mock("@/hooks/useReadAlongWord", () => ({ useReadAlongWord: () => undefined }));
jest.mock("@/hooks/useStopReaderAudioOnLeave", () => ({
  useStopReaderAudioOnLeave: () => undefined,
}));
jest.mock("@/screenshot-mode/useScreenshotSeed", () => ({ useScreenshotSeed: () => null }));
jest.mock("@/services/quran-content-db", () => ({
  QuranContentDB: {
    getAyahsForPage: async () => [],
    openQuranDb: async () => ({ getAllAsync: async () => [] }),
    getAllSurahs: async () => [],
  },
}));
jest.mock("@/services/quran-engine/engineAtlas", () =>
  jest.requireActual("@/test-helpers/engineAtlasMock")
);
jest.mock("@/hooks/useScreenReader", () => ({ useScreenReader: () => false }));
jest.mock("@/app/quran-browse", () => ({ BrowseIndex: () => null }));
// Every status bar as a line of text, so a test can count them and read one.
jest.mock("expo-status-bar", () => {
  const { Text: MockText } = jest.requireActual("react-native");
  return {
    StatusBar: ({ hidden, style }: { hidden?: boolean; style?: string }) => (
      <MockText testID="status-bar" accessibilityHint={style}>
        {hidden ? "hidden" : "shown"}
      </MockText>
    ),
  };
});
jest.mock("react-native/Libraries/Components/StatusBar/StatusBar", () => {
  const { Text: MockText } = jest.requireActual("react-native");
  return {
    __esModule: true,
    default: ({ hidden }: { hidden?: boolean }) => (
      <MockText testID="status-bar">{hidden ? "hidden" : "shown"}</MockText>
    ),
  };
});
jest.mock("@/services/quran-download", () => ({
  QuranDownload: { ensureOrnamentsInstalled: jest.fn(), cancel: jest.fn() },
}));

// The search and library wrappers hand the route their open handles.
const mockOpenSearch = jest.fn();
const mockOpenLibrary = jest.fn();
jest.mock("@/components/quran/QuranSearchOverlay", () => {
  const { forwardRef, useImperativeHandle } = jest.requireActual("react");
  const { default: Actual } = jest.requireActual("@/components/quran/QuranSearchOverlay");
  const Stub = forwardRef(
    (
      { children }: { children: ReactNode },
      ref: ForwardedRef<import("@/components/quran/QuranSearchOverlay").QuranSearchHandle>
    ) => {
      useImperativeHandle(ref, () => ({ open: mockOpenSearch }));
      return children;
    }
  );
  return {
    __esModule: true,
    default: (props: ComponentProps<typeof Actual>) =>
      mockRealPanels ? <Actual {...props} /> : <Stub {...props} />,
  };
});
jest.mock("@/components/quran/ReaderLibraryDrawer", () => {
  const { forwardRef, useImperativeHandle } = jest.requireActual("react");
  return {
    __esModule: true,
    default: forwardRef(({ children }: { children: ReactNode }, ref: unknown) => {
      useImperativeHandle(ref, () => ({ open: mockOpenLibrary }));
      return children;
    }),
  };
});

// Today's page: a tap target that reports through the route's handler.
// Today's reader reports the page it opens on, as its scrolling list does.
type MockClassicProps = {
  currentPage: number;
  readerMode: ReaderViewMode;
  onTap: () => void;
  onPageChange: (page: number) => void;
};
let mockClassicProps: MockClassicProps | null = null;
jest.mock("@/components/quran/QuranReader", () => {
  const { Pressable, View } = jest.requireActual("react-native");
  const { useEffect: mockUseEffect } = jest.requireActual("react");
  const { default: Actual } = jest.requireActual("@/components/quran/QuranReader");
  const { useMeasuredFrame } = jest.requireActual("@/hooks/useMeasuredFrame");
  const MeasuredClassic = (props: MockClassicProps) => {
    const { frame, onLayout } = useMeasuredFrame();
    mockClassicFrame = frame;
    return (
      <View testID={CLASSIC_PROOF_FRAME} onLayout={onLayout} style={{ flex: 1 }}>
        <Actual {...props} />
      </View>
    );
  };
  const Stub = (props: MockClassicProps) => {
    mockUseEffect(() => {
      props.onPageChange(props.currentPage);
    }, []);
    return (
      <Pressable
        accessibilityRole="button"
        accessibilityLabel="today's page"
        onPress={props.onTap}
      />
    );
  };
  return {
    __esModule: true,
    default: (props: MockClassicProps) => {
      mockClassicProps = props;
      return mockRealPanels ? <MeasuredClassic {...props} /> : <Stub {...props} />;
    },
  };
});

// The engine surface: the real bars over a tap target, with what the route
// hands it kept for the test to read.
type MockEngineProps = {
  enabled: boolean;
  children: ReactNode;
  currentPage: number;
  chrome?: ChromeActions;
  onTap: () => void;
  onPageChange: (page: number) => void;
};
let mockEngineProps: MockEngineProps | null = null;
// The paper the engine reports it paints; null while today's pages stand in.
let mockEnginePaper: QuranThemeType | null = null;
// The engine's data is not in: today's pages stand in for its own.
let mockFallsBack = false;
// Whether the engine reports that it draws text; null while today's pages stand in.
let mockEngineText: boolean | null = false;
jest.mock("@/components/quran/engine/EngineReader", () => {
  const { Pressable: MockPressable } = jest.requireActual("react-native");
  const { useEffect: mockUseEffect, useEffectEvent: mockUseEffectEvent } =
    jest.requireActual("react");
  const MockReport = ({ chrome }: { chrome?: ChromeActions }) => {
    // As the reader does: on a change of paper, and null as it leaves.
    const paper = mockEnginePaper;
    const reportPaper = mockUseEffectEvent((value: QuranThemeType | null) =>
      chrome?.onPaperChange?.(value)
    );
    mockUseEffect(() => reportPaper(paper), [paper]);
    mockUseEffect(() => () => reportPaper(null), []);
    const text = mockEngineText;
    mockUseEffect(() => {
      chrome?.onTextShownChange?.(text);
      return () => chrome?.onTextShownChange?.(null);
    }, [chrome, text]);
    return null;
  };
  const { default: MockFullChrome } = jest.requireActual(
    "@/components/quran/engine/chrome/FullChrome"
  );
  const { default: MockSimpleChrome } = jest.requireActual(
    "@/components/quran/engine/chrome/SimpleChrome"
  );
  return {
    __esModule: true,
    default: (props: MockEngineProps) => {
      if (!props.enabled || mockFallsBack) return props.children;
      if (mockRealPanels) {
        const { default: Actual } = jest.requireActual("@/components/quran/engine/EngineReader");
        return <Actual {...props} />;
      }
      mockEngineProps = props;
      const MockChrome = mockSimpleView ? MockSimpleChrome : MockFullChrome;
      return (
        <>
          <MockReport chrome={props.chrome} />
          <MockChrome
            page={props.currentPage}
            quranTheme="light"
            onTurn={props.onPageChange}
            onGoTo={props.onPageChange}
            actions={props.chrome}>
            {(onTap: () => void) => (
              <MockPressable testID="engine-page" accessibilityRole="button" onPress={onTap} />
            )}
          </MockChrome>
        </>
      );
    },
  };
});

// Parts of the screen these tests do not look at.
jest.mock("@/components/quran/VersionSelectionScreen", () => {
  const { Pressable: MockPressable } = jest.requireActual("react-native");
  return {
    __esModule: true,
    default: ({ onBack }: { onBack: () => void }) => (
      <MockPressable
        testID="version-picker"
        accessibilityRole="button"
        accessibilityLabel="picker back"
        onPress={onBack}
      />
    ),
  };
});
jest.mock("@/components/quran/DownloadProgressScreen", () => {
  const { Pressable: MockPressable } = jest.requireActual("react-native");
  return {
    __esModule: true,
    default: ({ onBack }: { onBack: () => void }) => (
      <MockPressable
        testID="download-progress"
        accessibilityRole="button"
        accessibilityLabel="download back"
        onPress={onBack}
      />
    ),
  };
});
jest.mock("@/components/quran/PageSlider", () => ({ __esModule: true, default: () => null }));
jest.mock("@/components/quran/engine/chrome/ReaderReciterChoice", () => {
  const { Text: MockText } = jest.requireActual("react-native");
  const { useThemeName } = jest.requireActual("tamagui");
  // Names the scheme the chooser's sheet is drawn in.
  const MockChoice = () => <MockText testID="reciter-choice">{useThemeName()}</MockText>;
  return { ReaderReciterChoice: MockChoice };
});
jest.mock("@/components/quran/AutoScrollControl", () => {
  const { Text: MockText } = jest.requireActual("react-native");
  return {
    __esModule: true,
    default: ({ visible }: { visible: boolean }) => (
      <MockText testID="auto-scroll">{visible ? "shown" : "hidden"}</MockText>
    ),
  };
});
// The player sheet's reader rows load the player, which needs native modules.
jest.mock("@/services/quran-audio/quranAudioPlayer", () => ({
  quranAudioPlayer: { canRepeat: async () => false },
}));
jest.mock("@/components/quran/ReaderAudioControl", () => {
  const { Text: MockText } = jest.requireActual("react-native");
  return {
    __esModule: true,
    default: ({ visible, quranTheme }: { visible: boolean; quranTheme: string }) => (
      <MockText testID="audio" accessibilityHint={quranTheme}>
        {visible ? "shown" : "hidden"}
      </MockText>
    ),
  };
});
// The tray's player, as a handle the screen opens. It draws the bars it
// hosts, as the real player does, with its row in the tray.
const mockOpenPlayer = jest.fn(() => false);
const mockPlayerSize = jest.fn();
jest.mock("@/components/audio/AudioPlayer", () => {
  const { useImperativeHandle } = jest.requireActual<typeof import("react")>("react");
  const { View: MockView } = jest.requireActual("react-native");
  return {
    AudioPlayer: ({
      ref,
      children,
      controlSize,
    }: ComponentProps<typeof import("@/components/audio/AudioPlayer").AudioPlayer>) => {
      useImperativeHandle(ref, () => ({ open: mockOpenPlayer, close: () => {} }));
      mockPlayerSize(controlSize);
      // Nothing plays here: no row, and open() reports no sheet.
      return children ? children({ bar: null, shows: false }) : <MockView />;
    },
  };
});
jest.mock("@/components/quran/QuranSettingsSheet", () => {
  const { Text } = jest.requireActual("react-native");
  return {
    __esModule: true,
    default: (
      props: ComponentProps<typeof import("@/components/quran/QuranSettingsSheet").default>
    ) => {
      if (mockRealPanels) {
        const { default: Actual } = jest.requireActual("@/components/quran/QuranSettingsSheet");
        return <Actual {...props} />;
      }
      return (
        <>
          <Text>{"reader settings"}</Text>
          {props.onDownloadMore ? <Text>{"download more"}</Text> : null}
        </>
      );
    },
  };
});
jest.mock("@/components/quran/engine/settings/EngineSettingsSheet", () => {
  const { Text } = jest.requireActual("react-native");
  return {
    __esModule: true,
    default: (
      props: ComponentProps<
        typeof import("@/components/quran/engine/settings/EngineSettingsSheet").default
      >
    ) => {
      if (mockRealPanels) {
        const { default: Actual } = jest.requireActual(
          "@/components/quran/engine/settings/EngineSettingsSheet"
        );
        return <Actual {...props} />;
      }
      return props.open ? <Text>{"engine settings"}</Text> : null;
    },
  };
});
jest.mock("@/components/quran/DownloadBanner", () => {
  const { Text: MockText } = jest.requireActual("react-native");
  const { useThemeName } = jest.requireActual("tamagui");
  // Names the scheme it is drawn in.
  const MockBanner = () => <MockText testID="download-banner">{useThemeName()}</MockText>;
  return { __esModule: true, default: MockBanner };
});
jest.mock("@/components/quran/DarkOfferBanner", () => {
  const { Text: MockText } = jest.requireActual("react-native");
  return { __esModule: true, default: () => <MockText testID="dark-offer" /> };
});
// The size control keeps its place while hidden, so a test can tell hidden
// from not there.
const MOCK_SIZE_CONTROL = { ID: "text-size", SHOWN: "shown", HIDDEN: "hidden" } as const;
jest.mock("@/components/quran/TextSizeControl", () => {
  const { Text: MockText } = jest.requireActual("react-native");
  return {
    __esModule: true,
    default: ({ visible }: { visible: boolean }) => (
      <MockText testID={MOCK_SIZE_CONTROL.ID}>
        {visible ? MOCK_SIZE_CONTROL.SHOWN : MOCK_SIZE_CONTROL.HIDDEN}
      </MockText>
    ),
  };
});
jest.mock("@/components/quran/HighlightLegend", () => ({ __esModule: true, default: () => null }));
jest.mock("@/components/quran/SurahInfoCard", () => ({ __esModule: true, default: () => null }));
// The ayah sheet shows the theme it is given, so a test can read it.
jest.mock("@/components/quran/sheets/AyahActionSheet", () => {
  const { Text: MockText } = jest.requireActual("react-native");
  return {
    __esModule: true,
    default: ({ quranTheme }: { quranTheme: string }) => (
      <MockText testID="ayah-sheet-theme">{quranTheme}</MockText>
    ),
  };
});
jest.mock("@/components/quran/sheets/QuranIntroSheet", () => {
  const { Text: MockText } = jest.requireActual("react-native");
  return { __esModule: true, default: () => <MockText testID="intro-sheet" /> };
});
jest.mock("@/components/quran/sheets/GuideSheet", () => ({
  __esModule: true,
  default: () => null,
}));

const todayIndexLabel = () => i18n.t("quran.library.title");
// The name today's page mock gives itself.
const todayPage = () => screen.getByRole("button", { name: "today's page" });
const sizeControl = () => screen.queryByTestId(MOCK_SIZE_CONTROL.ID);
const tajweedGuide = () =>
  screen.queryByRole("button", { name: i18n.t("quran.guide.category.tajweed") });

const openReader = async (
  engine: boolean,
  version: MushafVersion = MushafVersion.V1,
  guideSeen = true,
  reader = <QuranScreen />
) => {
  useQuranStore.setState({
    onboardingComplete: true,
    selectedVersion: version,
    currentVersion: version,
    readerMode: ReaderViewMode.MADINAH,
    hasSeenQuranGuide: guideSeen,
    versionDownloads: {
      [version]: { status: DownloadStatus.COMPLETE, progress: 1 },
    },
  });
  useQuranReaderStore.setState({ engineEnabled: engine });
  await renderWithTheme(reader);
};

beforeEach(() => {
  mockContentDb.state = QuranDbReadyState.READY;
  mockContentDb.showGate = false;
  mockEngineProps = null;
  mockClassicProps = null;
  mockFallsBack = false;
  mockSimpleView = false;
  mockEngineText = false;
  mockRuns.engine = true;
  mockFocused = true;
  // The line about counting has its own tests below; elsewhere it was shown.
  useQuranReaderStore.setState({ usageNoteSeen: true, hideStatusBar: true });
  mockEnginePaper = QuranTheme.NEDAA_DARK;
  usePreferencesStore.setState({ largeControls: false });
  jest.clearAllMocks();
});

afterEach(() => {
  jest.restoreAllMocks();
});

// The bars read the clock they start with, so it is held from the first render.
const holdClock = () => jest.spyOn(Date, "now").mockReturnValue(0);

/** A tap on the engine page, once it has settled. */
const tapEnginePage = async () => {
  jest.mocked(Date.now).mockReturnValue(TAP_SETTLE_MS);
  await fireEvent.press(screen.getByTestId("engine-page"));
};

const statusBar = () => screen.getByTestId("status-bar");

it("paints Sepia paper with no loading content during the DB gate delay", async () => {
  mockContentDb.state = QuranDbReadyState.LOADING;
  const { quranTheme, quranThemeOverride } = useQuranStore.getState();
  useQuranStore.setState({ quranTheme: QuranTheme.SEPIA, quranThemeOverride: true });
  try {
    await openReader(true);

    const paper = screen.getByTestId(QURAN_SCREEN_ID);
    expect(paper).toHaveStyle({
      backgroundColor: QURAN_THEME_COLORS[QuranTheme.SEPIA].background,
    });
    expect(paper).toBeEmptyElement();
  } finally {
    await screen.unmount();
    useQuranStore.setState({ quranTheme, quranThemeOverride });
  }
});

describe("the band behind the status bar", () => {
  const NIGHT = { quranTheme: QuranTheme.NEDAA_DARK, quranThemeOverride: true };
  const AUTO = { quranTheme: QuranTheme.SEPIA, quranThemeOverride: false };
  const colourOf = (id: string) =>
    StyleSheet.flatten(screen.getByTestId(id).props.style).backgroundColor;

  const { quranTheme, quranThemeOverride } = useQuranStore.getState();
  afterEach(() => act(async () => useQuranStore.setState({ quranTheme, quranThemeOverride })));

  // V4 without its dark pages: the Classic reader shows a Night pick on Sepia.
  it.each([
    { name: "Night over a V4 pick", saved: NIGHT, painted: QuranTheme.NEDAA_DARK },
    { name: "a Sepia page in Auto", saved: AUTO, painted: QuranTheme.SEPIA },
    { name: "a White page in Auto", saved: AUTO, painted: QuranTheme.LIGHT },
    { name: "today's pages standing in", saved: NIGHT, painted: null },
  ])("is the page's paper: $name", async ({ saved, painted }) => {
    useQuranStore.setState(saved);
    mockEnginePaper = painted;
    await openReader(
      true,
      MushafVersion.V4,
      true,
      <SafeAreaFrameContext value={{ x: 0, y: 0, width: 402, height: 874 }}>
        <ReaderTopEdge>
          <QuranScreen />
        </ReaderTopEdge>
      </SafeAreaFrameContext>
    );

    const band = colourOf(screenTopEdgeId(BACK_DESTINATION.QURAN.route));
    expect(band).toBe(QURAN_THEME_COLORS[painted ?? QuranTheme.SEPIA].background);
    expect(band).toBe(colourOf(QURAN_SCREEN_ID));
  });
});

describe("the engine's place across today's reader", () => {
  const place = { page: 121, stored: 121, version: MushafVersion.V1 };
  const classicTurn = (page: number) => act(() => mockClassicProps?.onPageChange(page));

  beforeEach(() => useQuranStore.setState({ currentPage: 121, enginePlace: place }));
  afterEach(() => useQuranStore.setState({ enginePlace: null }));

  it("keeps the engine's place when today's reader opens on its page", async () => {
    await openReader(false);
    expect(useQuranStore.getState().enginePlace).toEqual(place);
  });

  it("lets go of it once today's reader turns away, even back to the page", async () => {
    await openReader(false);
    await classicTurn(122);
    await classicTurn(121);
    expect(useQuranStore.getState().currentPage).toBe(121);
    expect(useQuranStore.getState().enginePlace).toBeNull();
  });
});

describe("the reader's walkthrough on the first open", () => {
  it("follows the engine's view question", async () => {
    await openReader(true, MushafVersion.V4, false);
    expect(screen.queryByTestId("intro-sheet")).toBeNull();

    await act(() => mockEngineProps?.chrome?.onViewPendingChange?.(true));
    expect(screen.queryByTestId("intro-sheet")).toBeNull();

    await act(() => mockEngineProps?.chrome?.onViewPendingChange?.(false));
    expect(screen.getByTestId("intro-sheet")).toBeOnTheScreen();
  });

  it("opens at once in today's reader", async () => {
    await openReader(false, MushafVersion.V4, false);
    expect(screen.getByTestId("intro-sheet")).toBeOnTheScreen();
  });
});

describe("the reader's bars", () => {
  it("passes the saved control size to the engine's player", async () => {
    await openReader(true);
    expect(mockPlayerSize).toHaveBeenLastCalledWith(undefined);

    await act(() => usePreferencesStore.getState().setLargeControls(true));
    expect(mockPlayerSize).toHaveBeenLastCalledWith(AUDIO_PLAYER_CONTROL_SIZE.LARGE);
  });

  it("toggles today's bars on a tap on today's page", async () => {
    const user = userEvent.setup();
    await openReader(false);
    expect(screen.queryByLabelText(todayIndexLabel())).toBeNull();

    await user.press(todayPage());
    expect(screen.getByLabelText(todayIndexLabel())).toBeOnTheScreen();

    await user.press(todayPage());
    expect(screen.queryByLabelText(todayIndexLabel())).toBeNull();
  });

  it("gives the engine page its own bars, wired to the route's screens", async () => {
    await openReader(true);
    expect(screen.queryByLabelText(todayIndexLabel())).toBeNull();
    expect(screen.queryByText("reader settings")).toBeNull();
    const chrome = mockEngineProps?.chrome;

    await act(() => {
      chrome?.onBack();
      chrome?.onSearch?.();
      chrome?.tray[TrayItem.INDEX]?.();
      chrome?.tray[TrayItem.SETTINGS]?.();
    });

    expect(mockRouter.navigate).toHaveBeenCalledWith(BACK_DESTINATION.HOME.href);
    expect(mockOpenSearch).toHaveBeenCalledTimes(1);
    expect(mockOpenLibrary).toHaveBeenCalledWith(QURAN_LIBRARY_TAB.INDEX);
    expect(screen.getByText("engine settings")).toBeOnTheScreen();
    expect(screen.queryByText("reader settings")).toBeNull();
    expect(screen.queryByLabelText(todayIndexLabel())).toBeNull();
  });

  it("keeps one status bar, shown with the engine bars across a page turn", async () => {
    holdClock();
    await openReader(true);
    expect(statusBar()).toHaveTextContent("hidden");

    await tapEnginePage();
    expect(screen.getAllByTestId("status-bar")).toHaveLength(1);
    expect(statusBar()).toHaveTextContent("shown");

    await act(() => mockEngineProps?.onPageChange(8));

    expect(screen.getAllByTestId("status-bar")).toHaveLength(1);
    expect(statusBar()).toHaveTextContent("shown");
  });

  // Simple opens with its bars up.
  it("hides and shows the status bar with the Simple view's bars", async () => {
    mockSimpleView = true;
    holdClock();
    await openReader(true);
    expect(statusBar()).toHaveTextContent("shown");

    await tapEnginePage();
    expect(statusBar()).toHaveTextContent("hidden");

    jest.mocked(Date.now).mockReturnValue(3 * TAP_SETTLE_MS);
    await fireEvent.press(screen.getByTestId("engine-page"));
    expect(statusBar()).toHaveTextContent("shown");
  });

  it.each([
    { view: "Simple", simple: true },
    { view: "Full", simple: false },
  ])("keeps the status bar in the $view view with hiding off", async ({ simple }) => {
    useQuranReaderStore.setState({ hideStatusBar: false });
    mockSimpleView = simple;
    holdClock();
    await openReader(true);
    expect(statusBar()).toHaveTextContent("shown");

    await tapEnginePage();
    expect(statusBar()).toHaveTextContent("shown");
  });

  it("hides the Classic reader's status bar whatever the new reader's choice", async () => {
    useQuranReaderStore.setState({ hideStatusBar: false });
    await openReader(false);
    expect(statusBar()).toHaveTextContent("hidden");
  });

  it("puts the classic audio control in the expanded bottom bar", async () => {
    await setWindow(WINDOWS.pixelFold);
    try {
      await openReader(false);
      await fireEvent.press(todayPage());

      const audio = screen.getByTestId("audio");
      const index = screen.getByRole("button", { name: i18n.t("quran.library.title") });
      const bottomBar = index.parent?.parent;
      expect(bottomBar).toHaveStyle({ position: "absolute", bottom: 0 });
      expect(bottomBar).toContainElement(audio);
    } finally {
      await setWindow(PHONE);
    }
  });

  it("leaves today's audio control out while the engine's bars own the page", async () => {
    holdClock();
    await openReader(true);
    expect(screen.queryByTestId("audio")).toBeNull();

    await tapEnginePage();

    expect(screen.queryByTestId("audio")).toBeNull();
    await act(async () => mockEngineProps?.chrome?.openPlayer?.());
    expect(mockOpenPlayer).toHaveBeenCalledTimes(1);
  });

  it("puts today's bars away when the engine takes the page", async () => {
    const user = userEvent.setup();
    await openReader(false);
    await user.press(todayPage());
    expect(statusBar()).toHaveTextContent("shown");

    await act(() => useQuranReaderStore.setState({ engineEnabled: true }));

    expect(screen.queryByLabelText(todayIndexLabel())).toBeNull();
    expect(statusBar()).toHaveTextContent("hidden");
    expect(screen.queryByTestId("audio")).toBeNull();
  });

  it("with the engine off, keeps today's bars driving the status bar and audio", async () => {
    const user = userEvent.setup();
    await openReader(false);
    expect(screen.queryByTestId(FULL_CHROME_PART.PAGE)).toBeNull();
    expect(statusBar()).toHaveTextContent("hidden");
    expect(screen.getByTestId("audio")).toHaveTextContent("hidden");

    await user.press(todayPage());

    expect(statusBar()).toHaveTextContent("shown");
    expect(screen.getByTestId("audio")).toHaveTextContent("shown");

    await user.press(screen.getByLabelText(i18n.t("quran.settings.title")));
    expect(screen.getByText("reader settings")).toBeOnTheScreen();
    expect(screen.queryByText("engine settings")).toBeNull();
  });
});

// A V4 dark pick without its dark pages: today's reader falls back to Sepia,
// the engine draws Night.
describe("QuranScreen status bar text on a dark V4 pick", () => {
  beforeEach(() => {
    useQuranStore.setState({ quranTheme: QuranTheme.NEDAA_DARK, quranThemeOverride: true });
  });

  it("is light over the engine's Night page", async () => {
    await openReader(true, MushafVersion.V4);
    expect(statusBar().props.accessibilityHint).toBe("light");
  });

  it("stays dark over today's Sepia page with the engine off", async () => {
    await openReader(false, MushafVersion.V4);
    expect(statusBar().props.accessibilityHint).toBe("dark");
  });

  it("dresses the ayah sheet in the engine's Night page", async () => {
    await openReader(true, MushafVersion.V4);
    expect(screen.getByTestId("ayah-sheet-theme")).toHaveTextContent(QuranTheme.NEDAA_DARK);
  });

  it("dresses the ayah sheet in today's Sepia page with the engine off", async () => {
    await openReader(false, MushafVersion.V4);
    expect(screen.getByTestId("ayah-sheet-theme")).toHaveTextContent(QuranTheme.SEPIA);
  });

  it("dresses today's audio control in today's Sepia page with the engine off", async () => {
    await openReader(false, MushafVersion.V4);
    expect(screen.getByTestId("audio")).toHaveProp("accessibilityHint", QuranTheme.SEPIA);
  });

  // The engine is on but its pages are not in, so today's Sepia page shows.
  it("follows today's Sepia page while the engine has no page to paint", async () => {
    mockEnginePaper = null;
    await openReader(true, MushafVersion.V4);
    expect(statusBar()).toHaveProp("accessibilityHint", "dark");
    expect(screen.getByTestId("ayah-sheet-theme")).toHaveTextContent(QuranTheme.SEPIA);
    expect(screen.getByTestId(QURAN_SCREEN_ID)).toHaveStyle({
      backgroundColor: QURAN_THEME_COLORS[QuranTheme.SEPIA].background,
    });
  });

  it("draws the top banners in the engine's Night on a light phone", async () => {
    await openReader(true, MushafVersion.V4);
    expect(screen.getByTestId("download-banner")).toHaveTextContent(AppMode.DARK);
  });

  it("leaves the top banners in the phone's scheme over today's page", async () => {
    mockEnginePaper = null;
    await openReader(true, MushafVersion.V4);
    expect(screen.getByTestId("download-banner")).toHaveTextContent(AppMode.LIGHT);
  });

  it("draws the reciter chooser in the engine's Night on a light phone", async () => {
    await openReader(true, MushafVersion.V4);
    expect(screen.getByTestId("reciter-choice")).toHaveTextContent(AppMode.DARK);
  });

  it("paints the screen behind the page in the engine's Night", async () => {
    await openReader(true, MushafVersion.V4);
    expect(screen.getByTestId(QURAN_SCREEN_ID)).toHaveStyle({
      backgroundColor: QURAN_THEME_COLORS[QuranTheme.NEDAA_DARK].background,
    });
  });
});

// The offer downloads dark images, which only today's image pages draw.
describe("the dark page offer", () => {
  beforeEach(() => {
    useQuranStore.setState({ quranTheme: QuranTheme.NEDAA_DARK, quranThemeOverride: true });
    useQuranStore.setState({ darkOfferDismissed: {} });
  });

  it("is not made over the engine's pages", async () => {
    await openReader(true, MushafVersion.V4);
    expect(screen.queryByTestId("dark-offer")).toBeNull();
  });

  it("is made over today's pages with the engine off", async () => {
    await openReader(false, MushafVersion.V4);
    expect(screen.getByTestId("dark-offer")).toBeTruthy();
  });

  // Those pages give way to the engine's once its data is in.
  it("is not made over today's pages standing in for the engine's", async () => {
    mockEnginePaper = null;
    await openReader(true, MushafVersion.V4);
    expect(screen.queryByTestId("dark-offer")).toBeNull();
  });
});

// The new reader deleted Classic's edition, then Classic turned on.
describe("Classic after its edition was deleted in the new reader", () => {
  const place = { page: 120, stored: 121, version: MushafVersion.V1 };
  const onV2 = { ...place, version: MushafVersion.V2 };
  const deletedV1 = (left: MushafVersion[]) => {
    useQuranStore.setState({
      onboardingComplete: true,
      selectedVersion: null,
      currentVersion: MushafVersion.V1,
      currentPage: 121,
      enginePlace: place,
      classicEditionGone: true,
      readerMode: ReaderViewMode.MADINAH,
      hasSeenQuranGuide: true,
      versionDownloads: Object.fromEntries(
        left.map((version) => [version, { status: DownloadStatus.COMPLETE, progress: 1 }])
      ),
    });
    useQuranReaderStore.setState({ engineEnabled: false });
  };
  const kept = () => {
    const { currentPage, enginePlace } = useQuranStore.getState();
    return { currentPage, enginePlace };
  };
  afterEach(() => act(async () => useQuranStore.setState({ enginePlace: null })));

  // V2 chosen, V1 read from the Library, then V1 deleted in the new reader.
  it("leaves a deleted edition in hand while the chosen one is on the phone", async () => {
    deletedV1([MushafVersion.V2]);
    useQuranStore.setState({ selectedVersion: MushafVersion.V2 });
    await renderWithTheme(<QuranScreen />);

    expect(useQuranStore.getState()).toMatchObject({
      currentVersion: MushafVersion.V2,
      classicEditionGone: false,
    });
    expect(mockClassicProps?.currentPage).toBe(121);
    expect(kept()).toEqual({ currentPage: 121, enginePlace: onV2 });
  });

  it("reads an edition still on the phone, at the same place", async () => {
    deletedV1([MushafVersion.V2]);
    const bookmarks = useBookmarkStore.getState().bookmarks;
    await renderWithTheme(<QuranScreen />);

    expect(useQuranStore.getState().currentVersion).toBe(MushafVersion.V2);
    expect(mockClassicProps?.currentPage).toBe(121);
    expect(kept()).toEqual({ currentPage: 121, enginePlace: onV2 });
    expect(useBookmarkStore.getState().bookmarks).toBe(bookmarks);
  });

  it("goes back to the engine's own page when Classic turned none", async () => {
    deletedV1([MushafVersion.V4]);
    const index = pageIndexFromAtlas(fixtureAtlas);
    const engineOpens = () => {
      const { currentPage, currentVersion, enginePlace } = useQuranStore.getState();
      return engineOpensAt(index, currentPage, currentVersion, enginePlace);
    };
    useQuranReaderStore.setState({ engineEnabled: true });
    await renderWithTheme(<QuranScreen />);
    expect(screen.getByTestId("engine-page")).toBeOnTheScreen();
    expect(engineOpens()).toBe(120);

    await act(async () => useQuranReaderStore.setState({ engineEnabled: false }));
    expect(todayPage()).toBeOnTheScreen();
    expect(useQuranStore.getState().currentVersion).toBe(MushafVersion.V4);

    await act(async () => useQuranReaderStore.setState({ engineEnabled: true }));
    expect(screen.getByTestId("engine-page")).toBeOnTheScreen();
    expect(engineOpens()).toBe(120);
  });

  // Text pages chosen at the start, then Mushaf in Classic: nothing deleted.
  it("asks for an edition without settling where nothing was deleted", async () => {
    deletedV1([]);
    useQuranStore.setState({ classicEditionGone: false, currentVersion: MushafVersion.V4 });
    await renderWithTheme(<QuranScreen />);

    expect(screen.getByTestId("version-picker")).toBeOnTheScreen();
    expect(mockClassicProps).toBeNull();
    expect(useQuranStore.getState()).toMatchObject({
      onboardingComplete: true,
      currentVersion: MushafVersion.V4,
    });
  });

  it("opens its picker when no edition is left, keeping the place", async () => {
    deletedV1([]);
    const bookmarks = useBookmarkStore.getState().bookmarks;
    await renderWithTheme(<QuranScreen />);

    expect(screen.getByTestId("version-picker")).toBeOnTheScreen();
    expect(mockClassicProps).toBeNull();
    expect(kept()).toEqual({ currentPage: 121, enginePlace: place });
    expect(useBookmarkStore.getState().bookmarks).toBe(bookmarks);
  });
});

describe("which screen opens with the new reader on", () => {
  const install = (engine: boolean) => {
    useQuranStore.setState({
      onboardingComplete: false,
      selectedVersion: null,
      currentVersion: MushafVersion.V4,
      readerMode: ReaderViewMode.MADINAH,
      hasSeenQuranGuide: true,
      versionDownloads: {},
    });
    useQuranReaderStore.setState({ engineEnabled: engine });
  };

  it("opens a new install in the reader, with no edition picker", async () => {
    install(true);
    await renderWithTheme(<QuranScreen />);
    expect(screen.queryByTestId("version-picker")).toBeNull();
    expect(mockEngineProps).not.toBeNull();
  });

  it("asks a new install in the Classic reader for its edition", async () => {
    install(false);
    await renderWithTheme(<QuranScreen />);
    expect(screen.getByTestId("version-picker")).toBeOnTheScreen();
  });

  // Text Mode, then Pages from the new reader's shared Reading row.
  const classicPagesWithoutEdition = () => {
    install(false);
    useQuranStore.setState({ onboardingComplete: true, readerMode: ReaderViewMode.MADINAH });
  };

  it("asks the Classic reader for an edition when Pages has none to draw", async () => {
    classicPagesWithoutEdition();
    await renderWithTheme(<QuranScreen />);
    expect(screen.getByTestId("version-picker")).toBeOnTheScreen();
  });

  it("leads Android's back from that picker to the new reader", async () => {
    const back = androidBack();
    classicPagesWithoutEdition();
    await renderWithTheme(<QuranScreen />);
    expect(await back()).toBe(true);
    expect(useQuranReaderStore.getState().engineEnabled).toBe(true);
    expect(screen.queryByTestId("version-picker")).toBeNull();
  });

  it("keeps Classic on its pages when the edition in hand is on the phone", async () => {
    classicPagesWithoutEdition();
    useQuranStore.setState({
      versionDownloads: { [MushafVersion.V4]: { status: DownloadStatus.COMPLETE, progress: null } },
    });
    await renderWithTheme(<QuranScreen />);
    expect(screen.queryByTestId("version-picker")).toBeNull();
  });

  it("opens the reader for an edition whose pages are not on the phone", async () => {
    install(true);
    useQuranStore.setState({ onboardingComplete: true, selectedVersion: MushafVersion.V2 });
    await renderWithTheme(<QuranScreen />);
    expect(screen.queryByTestId("version-picker")).toBeNull();
    expect(mockEngineProps).not.toBeNull();
  });

  // Its own settings: no Classic sheet, edition list or second download.
  it("opens the new reader's settings while today's pages stand in", async () => {
    mockFallsBack = true;
    await openReader(true, MushafVersion.V2);
    await userEvent.press(todayPage());
    await userEvent.press(screen.getByRole("button", { name: i18n.t("quran.settings.title") }));
    expect(screen.getByText("engine settings")).toBeOnTheScreen();
    expect(screen.queryByText("reader settings")).toBeNull();
  });

  it("leads the Classic reader's edition picker back to the new reader", async () => {
    install(false);
    await renderWithTheme(<QuranScreen />);
    await userEvent.press(screen.getByRole("button", { name: "picker back" }));
    expect(useQuranReaderStore.getState().engineEnabled).toBe(true);
    expect(screen.queryByTestId("version-picker")).toBeNull();
    expect(mockEngineProps).not.toBeNull();
    expect(mockRouter.back).not.toHaveBeenCalled();
  });

  it("leaves the tab from the picker on a phone the new reader cannot run on", async () => {
    mockRuns.engine = false;
    install(true);
    await renderWithTheme(<QuranScreen />);
    expect(mockEngineProps).toBeNull();
    await userEvent.press(screen.getByRole("button", { name: "picker back" }));
    expect(mockRouter.back).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("version-picker")).toBeOnTheScreen();
  });

  it("leads Android's back in the edition picker to the new reader", async () => {
    const back = androidBack();
    install(false);
    await renderWithTheme(<QuranScreen />);
    expect(await back()).toBe(true);
    expect(useQuranReaderStore.getState().engineEnabled).toBe(true);
    expect(screen.queryByTestId("version-picker")).toBeNull();
    expect(mockRouter.back).not.toHaveBeenCalled();
  });

  it("leaves Android's back in the picker alone where the new reader cannot run", async () => {
    mockRuns.engine = false;
    const back = androidBack();
    install(true);
    await renderWithTheme(<QuranScreen />);
    expect(await back()).toBe(false);
    expect(screen.getByTestId("version-picker")).toBeOnTheScreen();
  });

  it.each([
    [
      "its Back",
      async () => userEvent.press(screen.getByRole("button", { name: "download back" })),
    ],
    ["Android's back", async (back: () => Promise<boolean>) => expect(await back()).toBe(true)],
  ])("leads the download screen's back to the new reader, by %s", async (_name, press) => {
    const back = androidBack();
    install(false);
    useQuranStore.setState({
      onboardingComplete: true,
      selectedVersion: MushafVersion.V2,
      versionDownloads: {
        [MushafVersion.V2]: { status: DownloadStatus.DOWNLOADING, progress: null },
      },
    });
    await renderWithTheme(<QuranScreen />);
    expect(screen.getByTestId("download-progress")).toBeOnTheScreen();
    await press(back);
    expect(useQuranReaderStore.getState().engineEnabled).toBe(true);
    expect(screen.queryByTestId("download-progress")).toBeNull();
    expect(mockRouter.back).not.toHaveBeenCalled();
  });

  // The new reader failing to draw shows Classic; with no edition on the phone,
  // Classic's text pages, which need none.
  it("falls back to Classic's text pages where no edition is on the phone", async () => {
    install(true);
    mockFallsBack = true;
    await renderWithTheme(<QuranScreen />);
    expect(mockClassicProps?.readerMode).toBe(ReaderViewMode.TEXT);
    expect(useQuranStore.getState().readerMode).toBe(ReaderViewMode.MADINAH);
  });

  it("shows the text size for a while as the text pages stand in, then with the bars", async () => {
    jest.useFakeTimers();
    try {
      install(true);
      mockFallsBack = true;
      await renderWithTheme(<QuranScreen />);
      expect(sizeControl()).toHaveTextContent(MOCK_SIZE_CONTROL.SHOWN);
      await act(() => jest.advanceTimersByTime(SIZE_HINT_MS));
      expect(sizeControl()).toHaveTextContent(MOCK_SIZE_CONTROL.HIDDEN);

      await fireEvent.press(todayPage());
      expect(sizeControl()).toHaveTextContent(MOCK_SIZE_CONTROL.SHOWN);
      expect(useQuranStore.getState().readerMode).toBe(ReaderViewMode.MADINAH);
    } finally {
      jest.useRealTimers();
    }
  });

  it("offers no text size on Classic's own pages", async () => {
    mockFallsBack = true;
    await openReader(true, MushafVersion.V2);
    await userEvent.press(todayPage());
    expect(sizeControl()).toBeNull();
  });

  it("offers no text size on the engine's pages, bars up or away", async () => {
    install(true);
    holdClock();
    await renderWithTheme(<QuranScreen />);
    expect(sizeControl()).toBeNull();
    await tapEnginePage();
    expect(sizeControl()).toBeNull();
  });

  // No bars show over the blank ground, or over the engine's stand-in text.
  it.each([
    ["no text size while the engine's ground is blank", false],
    ["the text size on the engine's stand-in text", true],
  ])("offers %s", async (_name, text) => {
    install(true);
    mockEngineText = text;
    await renderWithTheme(<QuranScreen />);
    await act(() => mockEngineProps?.chrome?.onShownChange?.(null));
    expect(sizeControl() !== null).toBe(text);
  });

  it("offers the colours' guide on coloured pages, not on the text that stands in", async () => {
    mockFallsBack = true;
    await openReader(true, MushafVersion.V4);
    await userEvent.press(todayPage());
    expect(tajweedGuide()).toBeOnTheScreen();
    await screen.unmount();

    install(true);
    await renderWithTheme(<QuranScreen />);
    await userEvent.press(todayPage());
    expect(screen.getByLabelText(todayIndexLabel())).toBeOnTheScreen();
    expect(tajweedGuide()).toBeNull();
  });

  it("falls back to Classic's pages as read where the edition is on the phone", async () => {
    mockFallsBack = true;
    await openReader(true, MushafVersion.V2);
    expect(mockClassicProps?.readerMode).toBe(ReaderViewMode.MADINAH);
  });

  // The choice defaults to on until it loads, so neither reader shows first.
  it("waits for a Classic reader's choice before either reader shows", async () => {
    const hold = holdHydration(useQuranReaderStore);
    try {
      useQuranReaderStore.setState({ engineEnabled: true });
      await openReader(true);
      expect(mockEngineProps).toBeNull();
      expect(mockClassicProps).toBeNull();
      expect(screen.getByTestId(QURAN_SCREEN_ID)).toBeOnTheScreen();

      await act(() => {
        useQuranReaderStore.setState({ engineEnabled: false });
        hold.land();
      });
      expect(mockEngineProps).toBeNull();
      expect(mockClassicProps).not.toBeNull();
    } finally {
      hold.restore();
    }
  });

  it("fetches ornaments only for an edition on the phone", async () => {
    install(true);
    await renderWithTheme(<QuranScreen />);
    expect(QuranDownload.ensureOrnamentsInstalled).not.toHaveBeenCalled();
    await screen.unmount();

    await openReader(true, MushafVersion.V2);
    expect(QuranDownload.ensureOrnamentsInstalled).toHaveBeenCalledWith(MushafVersion.V2);
  });

  it("offers further editions in the Classic reader", async () => {
    await openReader(false, MushafVersion.V2);
    await userEvent.press(todayPage());
    await userEvent.press(screen.getByRole("button", { name: i18n.t("quran.settings.title") }));
    expect(screen.getByText("download more")).toBeOnTheScreen();
  });
});

describe("the line about counting", () => {
  const openPicker = async () => {
    useQuranStore.setState({ onboardingComplete: false, selectedVersion: null });
    useQuranReaderStore.setState({ engineEnabled: false });
    return renderWithTheme(<QuranScreen />);
  };
  const openDownload = async () => {
    useQuranStore.setState({
      onboardingComplete: true,
      selectedVersion: MushafVersion.V2,
      currentVersion: MushafVersion.V2,
      readerMode: ReaderViewMode.MADINAH,
      versionDownloads: {
        [MushafVersion.V2]: { status: DownloadStatus.DOWNLOADING, progress: null },
      },
    });
    useQuranReaderStore.setState({ engineEnabled: false });
    return renderWithTheme(<QuranScreen />);
  };

  // Onboarding's last step carries it; the Quran tab never does.
  it.each([
    ["the new reader", () => openReader(true)],
    ["the Classic reader", () => openReader(false)],
    ["the edition picker", openPicker],
    ["the download screen", openDownload],
  ])("is not in %s, even when never shown", async (_, open) => {
    useQuranReaderStore.setState({ usageNoteSeen: false });
    usePreferencesStore.setState({ shareUsageStats: true });

    await open();

    expect(screen.queryByText(i18n.t("onboarding.complete.usage"))).toBeNull();
    expect(useQuranReaderStore.getState().usageNoteSeen).toBe(false);
  });
});

describe("reader bar tools beside the page", () => {
  const frameAt = (testID: string, width: number, height: number) =>
    fireEvent(screen.getByTestId(testID), "layout", { nativeEvent: { layout: { width, height } } });

  const openBars = async (engine: boolean) => {
    if (engine) {
      const { tapPagePart } = jest.requireActual("@/test-helpers/pageTap");
      await act(() => tapPagePart(1, PAGE_TAP_PART.BODY));
    } else {
      await act(() => mockClassicProps?.onTap());
    }
  };

  const settingsButton = (engine: boolean) =>
    engine
      ? screen.getByTestId(`${TRAY_PART.ACTIONS}-${TrayItem.SETTINGS}`)
      : screen.getByRole("button", { name: i18n.t("quran.settings.title") });

  beforeEach(() => {
    mockRealPanels = true;
    useQuranStore.setState({ currentPage: 1 });
    useQuranReaderStore.setState({
      usageNoteSeen: true,
      view: ReaderView.FULL,
      pageSize: EnginePageSize.WHOLE,
    });
  });

  afterEach(async () => {
    mockRealPanels = false;
    await setWindow(PHONE);
  });

  const expandedWindows = [
    FOLD,
    { width: 924, height: 1198 },
    { width: 1198, height: 924 },
    WINDOWS.ipad11,
  ];

  it.each(expandedWindows.flatMap((window) => [false, true].map((engine) => ({ window, engine }))))(
    "keeps resolver inputs, measured frame and page size through both tools ($window.width x $window.height, engine=$engine)",
    async ({ window, engine }) => {
      await setWindow(window);
      const resolveLayout = jest.spyOn(readerSpread, "resolveReaderLayout");
      const canvasFrame = jest.spyOn(readerSpread, "canvasFrame");
      const enginePlace = jest.spyOn(enginePageBox, "enginePagePlace");
      const engineFrame = jest.spyOn(enginePageBox, "enginePageFrame");
      const frameID = engine ? ENGINE_READER_PART.FRAME : CLASSIC_PROOF_FRAME;
      const measured = { width: window.width - 20, height: window.height - 30 };
      await openReader(engine);
      await frameAt(frameID, measured.width, measured.height);
      await openBars(engine);

      const snapshot = () => {
        const layoutCall = resolveLayout.mock.lastCall?.[0];
        const layout = resolveLayout.mock.results.at(-1)?.value;
        expect(layoutCall).toMatchObject(window);
        if (engine) {
          const placed = enginePlace.mock.calls.findLastIndex(
            ([input]) =>
              input.frame.width === measured.width && input.frame.height === measured.height
          );
          const placement = enginePlace.mock.calls[placed];
          // The measured frame's own page: the bars size one from the window too.
          const place = Object.entries(enginePlace.mock.results[placed]?.value ?? {});
          const sized = engineFrame.mock.calls.findLastIndex(([input]) =>
            place.every(([key, value]) => Reflect.get(input, key) === value)
          );
          const page = engineFrame.mock.results[sized]?.value;
          expect(placement?.[0]).toMatchObject({
            frame: measured,
            bottomInset: PROOF_INSETS.bottom,
          });
          expect(page?.view.w).toBeGreaterThan(0);
          return { layoutCall, layout, placement, page };
        }
        const canvas = canvasFrame.mock.lastCall?.[0];
        const page = mockClassicBox.mock.calls.findLast(([input]) => input.page === 1)?.[0];
        expect(canvas).toMatchObject({ width: window.width, screenHeight: window.height });
        expect(mockClassicFrame).toEqual(measured);
        expect(page?.width).toBeGreaterThan(0);
        return { layoutCall, layout, canvas, page, frame: mockClassicFrame };
      };

      const before = snapshot();
      const surfaces = [];
      for (const tool of ["settings", "search"] as const) {
        expect(screen.queryByTestId(READER_PANEL_PART.SURFACE)).toBeNull();
        const opener =
          tool === "settings"
            ? settingsButton(engine)
            : screen.getByRole("button", {
                name: i18n.t(engine ? "a11y.quran.chromeSearch" : "quran.search.placeholder"),
              });
        await fireEvent.press(opener);
        const surface = screen.getByTestId(READER_PANEL_PART.SURFACE);
        expect(surface).toBeVisible();
        surfaces.push(StyleSheet.flatten(surface.props.style).backgroundColor);
        const close = screen.getByRole("button", { name: i18n.t("common.close") });
        expect(close).toBeVisible();
        expect(StyleSheet.flatten(close.props.style)).toMatchObject({
          minHeight: 44,
          minWidth: 44,
        });
        expect(snapshot()).toEqual(before);
        expect(screen.getByTestId(frameID)).toBeOnTheScreen();
        if (tool === "settings") await fireEvent.press(close);
        else
          await fireEvent.press(
            screen.getByTestId(READER_PANEL_PART.BACKDROP, { includeHiddenElements: true })
          );
        expect(screen.queryByTestId(READER_PANEL_PART.SURFACE)).toBeNull();
        expect(snapshot()).toEqual(before);
      }
      expect(surfaces[0]).toBeDefined();
      expect(surfaces[1]).toBe(surfaces[0]);
    }
  );

  it.each([
    { window: PHONE, expanded: false, engine: false },
    { window: PHONE, expanded: false, engine: true },
    { window: FOLD, expanded: true, engine: false },
    { window: FOLD, expanded: true, engine: true },
  ])(
    "closes reader tools on Back (expanded=$expanded, engine=$engine)",
    async ({ window, expanded, engine }) => {
      const back = androidBack();
      await setWindow(window);
      await openReader(engine);
      if (engine) await frameAt(ENGINE_READER_PART.FRAME, window.width, window.height);
      await openBars(engine);

      const closeOnBack = async () => {
        if (expanded) {
          // Android delivers Back to the native Modal while it is visible.
          await fireEvent(screen.getByTestId(READER_PANEL_PART.SURFACE), "requestClose");
        } else {
          expect(await back()).toBe(true);
        }
        expect(screen.queryByTestId(READER_PANEL_PART.SURFACE)).toBeNull();
        expect(screen.getByTestId(QURAN_SCREEN_ID)).toBeOnTheScreen();
        expect(await back()).toBe(false);
      };

      expect(await back()).toBe(false);
      await fireEvent.press(settingsButton(engine));
      expect(screen.getByRole("header", { name: i18n.t("quran.settings.title") })).toBeVisible();
      await closeOnBack();
      expect(screen.queryByRole("header", { name: i18n.t("quran.settings.title") })).toBeNull();

      if (!expanded) await openBars(engine);
      await fireEvent.press(
        screen.getByRole("button", {
          name: i18n.t(engine ? "a11y.quran.chromeSearch" : "quran.search.placeholder"),
        })
      );
      const searchInput = () => screen.getByPlaceholderText(i18n.t("quran.search.placeholder"));
      await fireEvent.changeText(searchInput(), "test");
      expect(searchInput()).toHaveProp("value", "test");
      await closeOnBack();
      expect(searchInput()).toHaveProp("value", "");
    }
  );

  // Classic's compact sheet shares the page's layers, so controls left up
  // would draw over it.
  describe("across a fold with Classic's settings open", () => {
    // The open sheet is modal, so what it covers counts as hidden.
    const covered = { includeHiddenElements: true };
    const barsUp = () =>
      screen.queryAllByRole("button", { name: i18n.t("quran.settings.title"), ...covered }).length >
      0;
    const controls = () => [
      barsUp() ? "shown" : "hidden",
      ...["audio", "auto-scroll", MOCK_SIZE_CONTROL.ID].map(
        (id) => screen.getByTestId(id, covered).props.children
      ),
    ];
    const ALL_SHOWN = Array(4).fill("shown");
    const ALL_HIDDEN = Array(4).fill("hidden");
    const settingsTitle = () =>
      screen.queryByRole("header", { name: i18n.t("quran.settings.title") });

    const openSettingsAt = async (window: { width: number; height: number }) => {
      await setWindow(window);
      await openReader(false);
      // Text on the page brings the size control.
      await act(() => useQuranStore.setState({ readerMode: ReaderViewMode.TEXT }));
      await openBars(false);
      expect(controls()).toEqual(ALL_SHOWN);
      await fireEvent.press(settingsButton(false));
      expect(settingsTitle()).toBeVisible();
    };

    it("hides every control under the sheet once folded, and brings them back unfolded", async () => {
      await openSettingsAt(FOLD);
      expect(controls()).toEqual(ALL_SHOWN);

      await setWindow(PHONE);
      expect(settingsTitle()).toBeVisible();
      expect(controls()).toEqual(ALL_HIDDEN);

      await setWindow(FOLD);
      expect(settingsTitle()).toBeVisible();
      expect(controls()).toEqual(ALL_SHOWN);
    });

    it("gives the controls back when the sheet closes after the fold", async () => {
      const back = androidBack();
      await openSettingsAt(FOLD);
      await setWindow(PHONE);

      expect(await back()).toBe(true);
      expect(settingsTitle()).toBeNull();
      expect(controls()).toEqual(ALL_SHOWN);
    });

    it("hides every control when the settings open folded", async () => {
      await openSettingsAt(PHONE);
      expect(controls()).toEqual(ALL_HIDDEN);
    });
  });

  it.each([false, true])("keeps compact settings sheets (engine=%s)", async (engine) => {
    await openReader(engine);
    if (engine) await frameAt(ENGINE_READER_PART.FRAME, PHONE.width, PHONE.height);
    await openBars(engine);
    await fireEvent.press(settingsButton(engine));
    expect(screen.queryByTestId(READER_PANEL_PART.SURFACE)).toBeNull();
    if (engine) {
      expect(screen.getByTestId(BOTTOM_SHEET_PART.HANDLE)).toBeVisible();
      await fireEvent.press(screen.getByTestId(BOTTOM_SHEET_PART.BACKDROP));
      expect(screen.queryByTestId(BOTTOM_SHEET_PART.HANDLE)).toBeNull();
    } else {
      expect(screen.getByRole("header", { name: i18n.t("quran.settings.title") })).toBeVisible();
      const close = screen.getAllByRole("button", { name: i18n.t("common.close") }).at(-1)!;
      await fireEvent.press(close);
      expect(screen.queryByRole("header", { name: i18n.t("quran.settings.title") })).toBeNull();
    }
  });
});

describe("Android's back in the reader", () => {
  const close = jest.fn();
  const reader = () => (
    <QuranRevealContext value={{ open: jest.fn(), close, drawn: jest.fn() }}>
      <QuranScreen />
    </QuranRevealContext>
  );
  const installed = () => {
    useQuranStore.setState({ onboardingComplete: true, hasSeenQuranGuide: true });
    useQuranReaderStore.setState({ engineEnabled: true });
  };

  it("leaves by the reader's own way out, and only while it is in front", async () => {
    installed();
    const back = androidBack();
    const view = await renderWithTheme(reader());
    mockFocused = false;
    await view.rerender(reader());
    expect(await back()).toBe(false);
    mockFocused = true;
    await view.rerender(reader());
    expect(await back()).toBe(true);
    expect(close).toHaveBeenCalledTimes(1);
  });

  it("lets a drawer opened before the screen came back close first", async () => {
    installed();
    const back = androidBack();
    const view = await renderWithTheme(reader());
    const drawer = jest.fn(() => true);
    BackHandler.addEventListener("hardwareBackPress", drawer);
    mockFocused = false;
    await view.rerender(reader());
    mockFocused = true;
    await view.rerender(reader());
    await back();
    expect(drawer).toHaveBeenCalledTimes(1);
    expect(close).not.toHaveBeenCalled();
  });
});
