import { act, fireEvent, screen, userEvent } from "@testing-library/react-native";
import type { ComponentProps, ReactNode } from "react";

import QuranScreen from "@/app/(tabs)/quran";
import { FULL_CHROME_PART, type ChromeActions } from "@/components/quran/engine/chrome/FullChrome";
import { AUDIO_PLAYER_CONTROL_SIZE } from "@/constants/AudioPlayer";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { QURAN_LIBRARY_TAB, QURAN_SCREEN_ID, QURAN_THEME_COLORS } from "@/constants/Quran";
import {
  DownloadStatus,
  MushafVersion,
  QuranTheme,
  ReaderViewMode,
  type QuranThemeType,
} from "@/enums/quran";
import { TrayItem } from "@/enums/quranReader";
import { AppMode } from "@/enums/app";
import i18n from "@/localization/i18n";
import { usePreferencesStore } from "@/stores/preferences";
import { useQuranStore } from "@/stores/quran";
import { useQuranReaderStore } from "@/stores/quranReader";
import { renderWithTheme } from "@/test-helpers/theme";
import { TAP_SETTLE_MS } from "@/utils/readerGestures";

const mockRouter = {
  navigate: jest.fn(),
  back: jest.fn(),
  canGoBack: () => true,
  replace: jest.fn(),
  push: jest.fn(),
};
jest.mock("expo-router", () => ({ useIsFocused: () => true, useRouter: () => mockRouter }));
jest.mock("react-native-safe-area-context", () =>
  jest.requireActual("@/test-helpers/safeAreaMock")
);
jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("@/hooks/useHaptic", () => jest.requireActual("@/test-helpers/hapticMock"));
jest.mock("@/hooks/useQuranContentDbReady", () => ({
  useQuranContentDbReady: () => ({ state: "ready", retry: jest.fn() }),
}));
jest.mock("@/hooks/useReadAlongWord", () => ({ useReadAlongWord: () => undefined }));
jest.mock("@/hooks/useStopReaderAudioOnLeave", () => ({
  useStopReaderAudioOnLeave: () => undefined,
}));
jest.mock("@/screenshot-mode/useScreenshotSeed", () => ({ useScreenshotSeed: () => null }));
jest.mock("@/services/quran-content-db", () => ({
  QuranContentDB: { openQuranDb: async () => ({ getAllAsync: async () => [] }) },
}));
jest.mock("@/services/quran-engine/engineAtlas", () =>
  jest.requireActual("@/test-helpers/engineAtlasMock")
);
jest.mock("@/hooks/useScreenReader", () => ({ useScreenReader: () => false }));
jest.mock("@/components/quran/sheets/ReaderBottomSheet", () => ({
  __esModule: true,
  default: ({ open, children }: { open?: boolean; children: ReactNode }) =>
    open === false ? null : children,
}));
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
  return {
    __esModule: true,
    default: forwardRef(({ children }: { children: ReactNode }, ref: unknown) => {
      useImperativeHandle(ref, () => ({ open: mockOpenSearch }));
      return children;
    }),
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
jest.mock("@/components/quran/QuranReader", () => {
  const { Pressable } = jest.requireActual("react-native");
  return {
    __esModule: true,
    default: ({ onTap }: { onTap: () => void }) => (
      <Pressable accessibilityRole="button" accessibilityLabel="today's page" onPress={onTap} />
    ),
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
jest.mock("@/components/quran/engine/EngineReader", () => {
  const { Pressable: MockPressable } = jest.requireActual("react-native");
  const { useEffect: mockUseEffect } = jest.requireActual("react");
  const MockReport = ({ chrome }: { chrome?: ChromeActions }) => {
    mockUseEffect(() => {
      chrome?.onPaperChange?.(mockEnginePaper);
      return () => chrome?.onPaperChange?.(null);
    }, [chrome]);
    return null;
  };
  const { default: MockFullChrome } = jest.requireActual(
    "@/components/quran/engine/chrome/FullChrome"
  );
  return {
    __esModule: true,
    default: (props: MockEngineProps) => {
      if (!props.enabled) return props.children;
      mockEngineProps = props;
      return (
        <>
          <MockReport chrome={props.chrome} />
          <MockFullChrome
            page={props.currentPage}
            quranTheme="light"
            onTurn={props.onPageChange}
            onGoTo={props.onPageChange}
            actions={props.chrome}>
            {(onTap: () => void) => (
              <MockPressable testID="engine-page" accessibilityRole="button" onPress={onTap} />
            )}
          </MockFullChrome>
        </>
      );
    },
  };
});

// Parts of the screen these tests do not look at.
jest.mock("@/components/quran/VersionSelectionScreen", () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock("@/components/quran/DownloadProgressScreen", () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock("@/components/quran/PageSlider", () => ({ __esModule: true, default: () => null }));
jest.mock("@/components/quran/engine/chrome/ReaderReciterChoice", () => ({
  ReaderReciterChoice: () => null,
}));
jest.mock("@/components/quran/AutoScrollControl", () => ({
  __esModule: true,
  default: () => null,
}));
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
  return { __esModule: true, default: () => <Text>{"reader settings"}</Text> };
});
jest.mock("@/components/quran/engine/settings/EngineSettingsSheet", () => {
  const { Text } = jest.requireActual("react-native");
  return {
    __esModule: true,
    default: ({ open }: { open: boolean }) => (open ? <Text>{"engine settings"}</Text> : null),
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
jest.mock("@/components/quran/TextSizeControl", () => ({ __esModule: true, default: () => null }));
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

const openReader = async (
  engine: boolean,
  version: MushafVersion = MushafVersion.V1,
  guideSeen = true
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
  await renderWithTheme(<QuranScreen />);
};

beforeEach(() => {
  mockEngineProps = null;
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

  it("is made over today's pages standing in under the engine's download row", async () => {
    mockEnginePaper = null;
    await openReader(true, MushafVersion.V4);
    expect(screen.getByTestId("dark-offer")).toBeTruthy();
  });
});
