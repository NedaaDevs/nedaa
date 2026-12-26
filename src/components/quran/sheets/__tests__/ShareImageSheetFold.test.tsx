import { StyleSheet, type ViewStyle } from "react-native";
import { screen } from "@testing-library/react-native";
import type { EdgeInsets } from "react-native-safe-area-context";

import type { ComponentProps } from "react";
import ShareImageSheet from "@/components/quran/sheets/ShareImageSheet";
import { EXPANDED_WIDTH } from "@/constants/ExpandedWidth";
import { DIALOG_HALF } from "@/components/ui/actionsheet/presentation";
import { DownloadStatus, MushafVersion, QuranTheme, ShareCardStyle } from "@/enums/quran";
import { FoldProvider } from "@/hooks/useFold";
import { useQuranStore } from "@/stores/quran";
import { modalProps, sheetScrollerOf } from "@/test-helpers/bottomSheetMock";
import { division, reportRegions, resetRegions } from "@/test-helpers/reservedRegionsMock";
import { renderWithTheme } from "@/test-helpers/theme";
import { PHONE, WINDOWS, setWindow } from "@/test-helpers/window";
import { SHARE_VERSES } from "@/utils/__tests__/fixtures/shareVerses";

jest.mock("@gorhom/bottom-sheet", () => jest.requireActual("@/test-helpers/bottomSheetMock"));
jest.mock("react-native-reserved-regions", () =>
  jest.requireActual("@/test-helpers/reservedRegionsMock")
);
jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
let mockInsets: EdgeInsets = { top: 0, right: 0, bottom: 0, left: 0 };
jest.mock("react-native-safe-area-context", () => ({
  ...jest.requireActual("react-native-safe-area-context"),
  useSafeAreaInsets: () => mockInsets,
}));
jest.mock("@quran.ws/qvp-react-native", () => jest.requireActual("@/test-helpers/qvpMock"));
jest.mock("@/services/quran-engine/engineAtlas", () =>
  jest.requireActual("@/test-helpers/engineAtlasMock")
);
jest.mock("@/services/quran-engine/engineSupport", () => ({ canRunEngine: () => false }));
jest.mock("@/hooks/useEngineData", () => ({
  useEngineInstall: () => ({ state: { status: mockIdle } }),
}));
const mockIdle = DownloadStatus.IDLE;
jest.mock("@/hooks/useEngineOrnaments", () => ({
  useOrnamentsInstalled: () => false,
  useEngineOrnaments: () => null,
}));
jest.mock("@/components/quran/AyahImage", () => ({ __esModule: true, default: () => null }));

const SIDE = 44;
const FOOT = 34;
const { duoInner } = WINDOWS;
const TURNED = { width: duoInner.height, height: duoInner.width };
const NONE: EdgeInsets = { top: 0, right: 0, bottom: 0, left: 0 };
const POSTURES = [
  { name: "open", window: TURNED, insets: { ...NONE, right: SIDE, bottom: FOOT } },
  { name: "open, column at the left", window: TURNED, insets: { ...NONE, left: SIDE } },
  { name: "open, no inset reported", window: TURNED, insets: NONE },
  { name: "open rotated", window: duoInner, insets: { ...NONE, top: SIDE, bottom: FOOT } },
  { name: "closed", window: WINDOWS.duoOuter, insets: { ...NONE, right: SIDE } },
];

const show = (foldHalf?: ComponentProps<typeof ShareImageSheet>["foldHalf"]) =>
  renderWithTheme(
    <FoldProvider>
      <ShareImageSheet
        surah={SHARE_VERSES.short.surah}
        ayah={SHARE_VERSES.short.ayah}
        version={MushafVersion.V4}
        page={1}
        text={SHARE_VERSES.short.text}
        surahName="Al-Baqarah"
        ayahRef="1"
        quranTheme={QuranTheme.SEPIA}
        imageAvailable={false}
        foldHalf={foldHalf}
        onClose={jest.fn()}
      />
    </FoldProvider>
  );

const share = () => screen.getByRole("button", { name: /^Share/ });
const sheetStyle = (): ViewStyle => StyleSheet.flatten(modalProps.mock.lastCall?.[0].style) ?? {};

beforeEach(() => useQuranStore.setState({ shareStyle: ShareCardStyle.TEXT }));
afterEach(async () => {
  mockInsets = NONE;
  resetRegions();
  await setWindow(PHONE);
});

describe.each(POSTURES)("the share image sheet, $name", ({ window, insets }) => {
  beforeEach(async () => {
    mockInsets = insets;
    await setWindow(window);
    await show();
  });

  it("is at most a dialog wide, centred between the side insets", () => {
    const left = Number(sheetStyle().marginStart);
    const right = Number(sheetStyle().marginEnd);
    const room = window.width - insets.left - insets.right;
    expect(window.width - left - right).toBe(Math.min(room, EXPANDED_WIDTH.DIALOG));
    expect(left - insets.left).toBe(right - insets.right);
  });

  it("pins Share below the scrolled options, above the bottom inset", () => {
    expect(sheetScrollerOf(screen.getAllByRole("radio")[0])).not.toBeNull();
    expect(sheetScrollerOf(share())).toBeNull();
    const foot = StyleSheet.flatten(share().parent?.props.style);
    expect(foot?.paddingBottom).toBeGreaterThan(insets.bottom);
  });
});

describe("the share image sheet on a half-open phone", () => {
  const BOOK = { x: 455.5, y: 0, width: 40, height: TURNED.height };
  const TABLE = { x: 0, y: 455.5, width: duoInner.width, height: 40 };

  it.each([DIALOG_HALF.LEFT, DIALOG_HALF.RIGHT])(
    "keeps to the %s of an upright fold, with Share in reach",
    async (half) => {
      mockInsets = { ...NONE, right: SIDE, bottom: FOOT };
      await setWindow(TURNED);
      await show(half);
      const flat = sheetStyle();
      await reportRegions([division(BOOK)]);
      const left = Number(sheetStyle().marginStart);
      const right = TURNED.width - Number(sheetStyle().marginEnd);
      if (half === DIALOG_HALF.LEFT) expect(right).toBeLessThanOrEqual(BOOK.x);
      else expect(left).toBeGreaterThanOrEqual(BOOK.x + BOOK.width);
      expect(left).toBeGreaterThan(0);
      expect(right).toBeLessThan(TURNED.width - SIDE);
      expect(share()).toBeOnTheScreen();
      await reportRegions([]);
      expect(sheetStyle()).toEqual(flat);
    }
  );

  it("stands below a level fold", async () => {
    await setWindow(duoInner);
    await show();
    await reportRegions([division(TABLE)]);
    const [height] = modalProps.mock.lastCall?.[0].snapPoints ?? [];
    expect(duoInner.height - Number(height)).toBeGreaterThanOrEqual(TABLE.y + TABLE.height);
    expect(share()).toBeOnTheScreen();
  });
});
