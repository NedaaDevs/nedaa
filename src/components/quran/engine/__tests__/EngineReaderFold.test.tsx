import { StyleSheet, Text, type ViewStyle } from "react-native";
import { act, fireEvent, screen, userEvent } from "@testing-library/react-native";
import type { EdgeInsets } from "react-native-safe-area-context";

import * as EnginePageModule from "@/components/quran/engine/EnginePage";
import EngineReader from "@/components/quran/engine/EngineReader";
// Loaded here, since the reader requires it only at the first press.
import "@/components/quran/engine/sheet/EnginePressSheet";
import "@/components/quran/sheets/ShareImageSheet";
import { ACTIONSHEET_PART } from "@/components/ui/actionsheet";
import { DownloadStatus, MushafVersion, ShareCardStyle } from "@/enums/quran";
import { FoldProvider } from "@/hooks/useFold";
import i18n from "@/localization/i18n";
import { useQuranStore } from "@/stores/quran";
import { getEnginePageIndex } from "@/test-helpers/engineAtlasMock";
import { longPressPage } from "@/test-helpers/ayahPress";
import { modalProps } from "@/test-helpers/bottomSheetMock";
import { engineHit, qvpApi, resetQvpApi } from "@/test-helpers/qvpMock";
import { division, reportRegions, resetRegions } from "@/test-helpers/reservedRegionsMock";
import { renderWithTheme } from "@/test-helpers/theme";
import { PHONE, WINDOWS, setWindow } from "@/test-helpers/window";
import { localizedSurahName } from "@/utils/surahName";

jest.mock("@gorhom/bottom-sheet", () => jest.requireActual("@/test-helpers/bottomSheetMock"));
jest.mock("react-native-reserved-regions", () =>
  jest.requireActual("@/test-helpers/reservedRegionsMock")
);
jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
let mockInsets: EdgeInsets = { top: 0, right: 0, bottom: 0, left: 0 };
jest.mock("react-native-safe-area-context", () => {
  const actual = jest.requireActual("react-native-safe-area-context");
  const { use } = jest.requireActual("react");
  return {
    ...actual,
    useSafeAreaInsets: () => use(actual.SafeAreaInsetsContext) ?? mockInsets,
  };
});
jest.mock("@quran.ws/qvp-react-native", () => jest.requireActual("@/test-helpers/qvpMock"));
jest.mock("@/services/quran-engine/engineAtlas", () =>
  jest.requireActual("@/test-helpers/engineAtlasMock")
);
jest.mock("@/services/quran-engine/engineSupport", () => ({ canRunEngine: () => false }));
const mockIdle = DownloadStatus.IDLE;
jest.mock("@/hooks/useEngineData", () => ({
  useEngineInstall: () => ({ state: { status: mockIdle } }),
}));
jest.mock("@/hooks/useEngineOrnaments", () => ({
  useEngineOrnaments: () => null,
  useOrnamentsInstalled: () => false,
}));
jest.mock("expo-clipboard", () => ({ setStringAsync: jest.fn(async () => true) }));
jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn() }), useSegments: () => [] }));
jest.mock("@/services/quran-content-db", () => ({
  QuranContentDB: {
    getAyah: async () => ({ text: "نص", page: 42 }),
    getMutashabihatGroupForAyah: async () => null,
  },
}));
jest.mock("@/services/quran-audio/quranAudioPlayer", () => ({
  quranAudioPlayer: { canRepeat: async () => false },
}));
// The body's pager alone, laid out for the window, as a fold lays it out again.
const mockPressOpen = jest.fn();
jest.mock("@/components/quran/engine/EngineReaderBody", () => {
  const { useWindowDimensions } = jest.requireActual("react-native");
  const { default: Pager } = jest.requireActual("@/components/quran/engine/EnginePager");
  const { EnginePageSize, EngineScheme, PageTone } = jest.requireActual("@/enums/quranReader");
  const { engineThemeFor } = jest.requireActual("@/utils/engineTheme");
  const { useEngineReaderLayout } = jest.requireActual("@/hooks/useEngineReaderLayout");
  const look = { tone: PageTone.NEDAA, scheme: EngineScheme.LIGHT };
  const colors = engineThemeFor(look);
  const uri = (page: number) => `file:///e/${page}.qvp`;
  const MockBody = ({ currentPage }: { currentPage: number }) => {
    const { width, height } = useWindowDimensions();
    const layout = useEngineReaderLayout();
    return (
      <Pager
        {...look}
        page={currentPage}
        frame={{ width, height }}
        pageSize={EnginePageSize.WHOLE}
        layout={layout}
        pageUri={uri}
        wordsUri={uri}
        colors={colors}
        dress={null}
        version="v4"
        onPageChange={jest.fn()}
        onPressOpen={mockPressOpen}
      />
    );
  };
  return { __esModule: true, default: MockBody };
});

const t = i18n.t.bind(i18n);
const { duoInner, duoOuter } = WINDOWS;
const OPEN = { width: duoInner.height, height: duoInner.width };
const STRIP = 84;
const NONE: EdgeInsets = { top: 0, right: 0, bottom: 0, left: 0 };
const PRESSED = getEnginePageIndex().pageOf(2, 255) ?? -1;
// The two pages of the spread that holds the pressed ayah: right, then left.
const RIGHT_PAGE = PRESSED % 2 === 1 ? PRESSED : PRESSED - 1;
const LEFT_PAGE = RIGHT_PAGE + 1;
const TITLE = t("quran.ayahSheet.title", { surah: localizedSurahName(2), ayah: "255" });
const HIDDEN = { includeHiddenElements: true } as const;

const reader = (currentPage: number) => (
  <FoldProvider>
    <EngineReader
      enabled
      currentPage={currentPage}
      version={MushafVersion.V4}
      fontSize={24}
      legacyInstalled
      onPageChange={jest.fn()}
      onTap={jest.fn()}>
      <Text>classic</Text>
    </EngineReader>
  </FoldProvider>
);

const openSheet = async (page: number) => {
  await longPressPage(page, 100, 300);
  expect(await screen.findByText(TITLE)).toBeOnTheScreen();
};
const press = (key: string) => userEvent.press(screen.getByRole("button", { name: t(key) }));

const sheetStyle = (): ViewStyle => StyleSheet.flatten(modalProps.mock.lastCall?.[0].style) ?? {};

/** How far above its foot a dialog is drawn. */
const drawnLift = () => Math.abs(Number(sheetStyle().marginTop ?? 0));

/** Where the sheet stands across the window. */
const span = () => {
  const { marginStart, marginEnd } = sheetStyle();
  return { left: Number(marginStart), right: OPEN.width - Number(marginEnd) };
};

beforeEach(() => {
  resetQvpApi();
  mockPressOpen.mockClear();
  mockInsets = NONE;
  useQuranStore.setState({ shareStyle: ShareCardStyle.TEXT });
  qvpApi.hitTestView.mockResolvedValue(engineHit({ isExact: false }));
});
afterEach(async () => {
  resetRegions();
  await setWindow(PHONE);
});

describe("an ayah's sheets across a fold", () => {
  it.each([
    { name: "opened", from: duoOuter, to: OPEN },
    { name: "closed", from: OPEN, to: duoOuter },
  ])("keeps the ayah sheet as the phone is $name", async ({ from, to }) => {
    await setWindow(from);
    await renderWithTheme(reader(PRESSED));
    await openSheet(PRESSED);
    await setWindow(to);
    expect(screen.getByText(TITLE)).toBeOnTheScreen();
    expect(mockPressOpen).toHaveBeenLastCalledWith(PRESSED, true);
  });

  it("keeps the share image sheet and the choices made in it", async () => {
    await setWindow(duoOuter);
    await renderWithTheme(reader(PRESSED));
    await openSheet(PRESSED);
    await press("quran.action.share");
    await press("quran.action.shareImage");
    const story = () => screen.getByRole("radio", { name: t("quran.share.sizeStory"), ...HIDDEN });
    await userEvent.press(story());
    expect(story()).toBeChecked();
    await setWindow(OPEN);
    expect(story()).toBeChecked();
  });

  it("draws only the pressed page again as its sheet opens and closes", async () => {
    const draws = jest.spyOn(EnginePageModule, "default");
    await setWindow(duoOuter);
    await renderWithTheme(reader(PRESSED));
    const before = draws.mock.calls.length;
    await openSheet(PRESSED);
    await act(() => fireEvent.press(screen.getByTestId(ACTIONSHEET_PART.SCRIM)));
    const pages = draws.mock.calls.slice(before).map(([props]) => props.page);
    draws.mockRestore();
    expect(screen.queryByText(TITLE)).toBeNull();
    expect(new Set(pages)).toEqual(new Set([PRESSED]));
  });

  it("closes the sheet when the reader goes to a page far from it", async () => {
    await setWindow(duoOuter);
    await renderWithTheme(reader(PRESSED));
    await openSheet(PRESSED);
    await screen.rerender(reader(PRESSED + 100));
    expect(screen.queryByText(TITLE)).toBeNull();
  });
});

describe("the ayah sheet over two pages", () => {
  it.each([
    { page: RIGHT_PAGE, side: "right", over: "left" },
    { page: LEFT_PAGE, side: "left", over: "right" },
  ])("stands in the $over half for an ayah on the $side page", async ({ page, over }) => {
    await setWindow(OPEN);
    await renderWithTheme(reader(page));
    await openSheet(page);
    const { left, right } = span();
    const middle = OPEN.width / 2;
    // Clear of the camera strip too, which reports no inset with the bars away.
    if (over === "left") {
      expect(right).toBeLessThan(middle);
      expect(left).toBeGreaterThan(STRIP);
    } else {
      expect(left).toBeGreaterThan(middle);
      expect(OPEN.width - right).toBeGreaterThan(STRIP);
    }
  });

  it("takes its full height there", async () => {
    await setWindow(OPEN);
    await renderWithTheme(reader(RIGHT_PAGE));
    await openSheet(RIGHT_PAGE);
    const [height] = modalProps.mock.lastCall?.[0].snapPoints ?? [];
    expect(Number(height)).toBeGreaterThan(OPEN.height * 0.8);
  });

  it("stays centred where half the window is too narrow for it", async () => {
    await setWindow(duoInner);
    await renderWithTheme(reader(RIGHT_PAGE));
    await openSheet(RIGHT_PAGE);
    const { marginStart, marginEnd } = sheetStyle();
    expect(marginStart).toBe(marginEnd);
  });
});

describe("the ayah sheet on a half-open phone", () => {
  const BOOK = { x: 455.5, y: 0, width: 40, height: OPEN.height };
  const TABLE = { x: 0, y: 455.5, width: duoInner.width, height: 40 };

  it.each([
    { page: RIGHT_PAGE, over: "left" },
    { page: LEFT_PAGE, over: "right" },
  ])("moves clear of an upright fold in the $over half, at one width", async ({ page, over }) => {
    await setWindow(OPEN);
    await renderWithTheme(reader(page));
    await openSheet(page);
    const flat = span();
    await reportRegions([division(BOOK)]);
    const { left, right } = span();
    if (over === "left") expect(right).toBeLessThanOrEqual(BOOK.x);
    else expect(left).toBeGreaterThanOrEqual(BOOK.x + BOOK.width);
    expect(right - left).toBe(flat.right - flat.left);
    await reportRegions([]);
    expect(span()).toEqual(flat);
  });

  it("stands below a level fold, and goes back as the phone opens flat", async () => {
    await setWindow(duoInner);
    await renderWithTheme(reader(RIGHT_PAGE));
    await openSheet(RIGHT_PAGE);
    const flat = modalProps.mock.lastCall?.[0].snapPoints;
    await reportRegions([division(TABLE)]);
    const { snapPoints = [], bottomInset = 0 } = modalProps.mock.lastCall?.[0] ?? {};
    const top = duoInner.height - bottomInset - Number(snapPoints[0]);
    expect(top).toBeGreaterThanOrEqual(TABLE.y + TABLE.height);
    expect(drawnLift()).toBe(0);
    await reportRegions([]);
    expect(modalProps.mock.lastCall?.[0].snapPoints).toEqual(flat);
  });

  it("takes one half for a single page too, however narrow", async () => {
    const { pixelFold } = WINDOWS;
    await setWindow(pixelFold);
    await renderWithTheme(reader(RIGHT_PAGE));
    await openSheet(RIGHT_PAGE);
    await reportRegions([division({ x: 350.5, y: 0, width: 0, height: pixelFold.height })]);
    const { marginStart, marginEnd } = sheetStyle();
    expect(pixelFold.width - Number(marginEnd)).toBeLessThan(350.5);
    expect(Number(marginStart)).toBeGreaterThan(0);
  });
});
