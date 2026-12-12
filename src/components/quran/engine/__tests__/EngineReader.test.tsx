import { act, fireEvent, screen, userEvent } from "@testing-library/react-native";
import type { ReactElement } from "react";
import { StyleSheet, Text } from "react-native";
import { State } from "react-native-gesture-handler";
import { fireGestureHandler, getByGestureTestId } from "react-native-gesture-handler/jest-utils";

import EngineReader from "@/components/quran/engine/EngineReader";
import { ENGINE_PAGE_SIZE_CHOICE } from "@/components/quran/engine/EnginePageSizeChoice";
import {
  ENGINE_READER_PART,
  ENGINE_TEXT_GESTURE,
} from "@/components/quran/engine/EngineReaderBody";
import { DownloadStatus, MushafVersion, QuranTheme } from "@/enums/quran";
import i18n from "@/localization/i18n";
import { useQuranReaderStore } from "@/stores/quranReader";
import { holdHydration } from "@/test-helpers/hydration";
import { renderWithTheme } from "@/test-helpers/theme";

jest.mock("@quran.ws/qvp-react-native", () => jest.requireActual("@/test-helpers/qvpMock"));
jest.mock("react-native-safe-area-context", () =>
  jest.requireActual("@/test-helpers/safeAreaMock")
);
jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("@/hooks/useHaptic", () => jest.requireActual("@/test-helpers/hapticMock"));
jest.mock("@/components/quran/PageNumber", () => ({ __esModule: true, default: () => null }));
jest.mock("@/components/quran/TextPage", () => {
  const { Text: MockText } = jest.requireActual("react-native");
  return {
    __esModule: true,
    default: ({ page }: { page: number }) => <MockText>{`text ${page}`}</MockText>,
  };
});

const mockState = {
  status: DownloadStatus.IDLE as DownloadStatus,
  progress: 0,
  dataVersion: "v1",
  held: false,
  byReader: false,
};
jest.mock("@/services/quran-engine/engineData", () => ({
  EngineData: {
    pageUri: (page: number) => `file:///v1/${String(page).padStart(3, "0")}.qvp`,
    wordsUri: () => "",
  },
}));
jest.mock("@/services/quran-engine/engineAtlas", () =>
  jest.requireActual("@/test-helpers/engineAtlasMock")
);
// The device the reader lays out for: the test's iPad, or the jest window.
const IPAD_LANDSCAPE = { width: 1194, height: 810 };
let mockIpad = false;
jest.mock("@/hooks/useEngineReaderLayout", () => {
  const actual = jest.requireActual("@/hooks/useEngineReaderLayout");
  return {
    ...actual,
    useEngineReaderLayout: () =>
      mockIpad ? actual.engineReaderLayout(IPAD_LANDSCAPE, true) : actual.useEngineReaderLayout(),
  };
});
jest.mock("@/hooks/useEngineOrnaments", () => ({ useEngineOrnaments: () => null }));
jest.mock("@/hooks/useEngineData", () => ({
  useEngineData: () => ({
    state: mockState,
    sizeBytes: 40 * 1024 * 1024,
    spendsMobileData: true,
    offline: false,
    resumesOnline: false,
    download: jest.fn(),
    pause: jest.fn(),
    remove: jest.fn(),
  }),
}));

const onPageChange = jest.fn();
const onTap = jest.fn();

const readerAt = (
  page: number,
  enabled: boolean,
  version: MushafVersion,
  legacyInstalled: boolean
) => (
  <EngineReader
    enabled={enabled}
    currentPage={page}
    version={version}
    quranTheme={QuranTheme.NEDAA_LIGHT}
    fontSize={24}
    legacyInstalled={legacyInstalled}
    onPageChange={onPageChange}
    onTap={onTap}>
    <Text>{"today's reader"}</Text>
  </EngineReader>
);

const PHONE = { width: 430, height: 839 };

// Lays out the reader's frame, as the device does once it is on screen.
const layOutFrame = async (size = PHONE) => {
  const frame = screen.queryByTestId(ENGINE_READER_PART.FRAME);
  if (!frame) return;
  await fireEvent(frame, "layout", { nativeEvent: { layout: { x: 0, y: 0, ...size } } });
};

const renderLaidOut = async (ui: ReactElement) => {
  const view = await renderWithTheme(ui);
  await layOutFrame();
  return view;
};

const renderReader = (enabled: boolean, version: MushafVersion, legacyInstalled: boolean) =>
  renderLaidOut(readerAt(7, enabled, version, legacyInstalled));

// The page in hand; its neighbours are hidden from assistive tech.
const pageInHand = () => screen.getByTestId("qvp-page-view").props.pageUri as string;

const swipe = (id: string) =>
  act(() =>
    fireGestureHandler(getByGestureTestId(id), [{ state: State.BEGAN }, { state: State.END }])
  );

beforeEach(() => {
  mockState.status = DownloadStatus.IDLE;
  onPageChange.mockClear();
  onTap.mockClear();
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

  it("reads the page as text, and says so, when no pages are on the phone", async () => {
    await renderReader(true, MushafVersion.V1, true);
    expect(screen.getByText("text 7")).toBeTruthy();
    expect(screen.getByText(i18n.t("quran.engine.notDownloaded"))).toBeTruthy();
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

  it("saves a V1 page that opens where the reader turned to", async () => {
    mockState.status = DownloadStatus.COMPLETE;
    // V1 page 121 opens on engine page 120.
    await renderLaidOut(readerAt(121, true, MushafVersion.V1, true));
    expect(pageInHand()).toBe("file:///v1/120.qvp");

    const view = screen.getByTestId("qvp-page-view");
    await act(() => view.props.onSwipe({ pages: 1 }));
    expect(onPageChange).toHaveBeenCalledWith(122);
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

  it("turns a text page by swipe and opens the controls by tap", async () => {
    await renderReader(true, MushafVersion.V1, true);
    await swipe(ENGINE_TEXT_GESTURE.NEXT);
    expect(onPageChange).toHaveBeenLastCalledWith(8);
    await swipe(ENGINE_TEXT_GESTURE.PREVIOUS);
    expect(onPageChange).toHaveBeenLastCalledWith(6);
    await swipe(ENGINE_TEXT_GESTURE.TAP);
    expect(onTap).toHaveBeenCalled();
  });
});

describe("EngineReader on an iPad held sideways", () => {
  const t = i18n.t.bind(i18n);
  const pageWidth = () =>
    (StyleSheet.flatten(screen.getAllByTestId("qvp-page-view")[0].props.style) as { width: number })
      .width;

  beforeEach(() => {
    mockState.status = DownloadStatus.COMPLETE;
    mockIpad = true;
    useQuranReaderStore.setState({ pageSize: null });
  });
  afterEach(() => {
    mockIpad = false;
  });

  it("waits for the stored pick, asks over the larger page, and draws the whole page on Whole", async () => {
    const hold = holdHydration(useQuranReaderStore);
    try {
      await renderWithTheme(readerAt(41, true, MushafVersion.V4, true));
      await layOutFrame(IPAD_LANDSCAPE);
      expect(screen.queryAllByTestId("qvp-page-view")).toHaveLength(0);

      await act(async () => hold.land());
      expect(screen.getByTestId(ENGINE_PAGE_SIZE_CHOICE.CARD)).toBeTruthy();
      const larger = pageWidth();

      await userEvent
        .setup()
        .press(screen.getByRole("radio", { name: t("quran.engine.pageSize.whole") }));
      expect(pageWidth()).toBeLessThan(larger);
    } finally {
      hold.restore();
    }
  });
});
