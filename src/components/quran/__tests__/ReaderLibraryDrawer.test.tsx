import { act, screen } from "@testing-library/react-native";
import { View } from "react-native";
import { createRef } from "react";

import ReaderLibraryDrawer, {
  LIBRARY_DRAWER_ID,
  type ReaderLibraryDrawerHandle,
} from "@/components/quran/ReaderLibraryDrawer";
import { EXPANDED_WIDTH } from "@/components/ui/expanded";
import { AppDirection } from "@/enums/app";
import { renderWithTheme } from "@/test-helpers/theme";
import { PHONE, WINDOWS, setWindow } from "@/test-helpers/window";
import { YOGA_ERRATA, layOutHost } from "@/test-helpers/yogaPlacement";

let mockInsets = { top: 0, right: 0, bottom: 0, left: 0 };

jest.mock("react-native-reanimated", () => ({
  __esModule: true,
  ...jest.requireActual("@/test-helpers/reanimatedMock"),
  Extrapolation: { CLAMP: "clamp" },
}));
jest.mock("react-native-safe-area-context", () => ({
  ...jest.requireActual("react-native-safe-area-context"),
  useSafeAreaInsets: () => mockInsets,
}));
jest.mock(
  "expo-sqlite/kv-store",
  () => jest.requireActual("@/test-helpers/memoryKvStore").memoryKvStoreModule
);
// The tabs stay out of the tree.
jest.mock("@/app/quran-browse", () => ({ BrowseIndex: () => null }));
jest.mock("@/components/quran/library/BookmarksTab", () => ({ BookmarksTab: () => null }));
jest.mock("@/components/quran/library/HighlightsTab", () => ({ HighlightsTab: () => null }));
jest.mock("@/components/quran/library/KhatmahTab", () => ({ KhatmahTab: () => null }));
jest.mock("@/components/quran/library/GuideTab", () => ({ GuideTab: () => null }));
jest.mock("@/components/quran/library/RemindersTab", () => ({ RemindersTab: () => null }));

const ROOT = "root";

// A window's drawer: a share of the window, held at the cap.
const ROWS = [
  { name: "phone", ...WINDOWS.phone, drawer: 338 },
  { name: "Duo closed", ...WINDOWS.duoOuter, drawer: 419 },
  { name: "open foldable", width: WINDOWS.foldEmulator.height, height: 674, drawer: 420 },
  { name: "open foldable, turned", ...WINDOWS.foldEmulator, drawer: 420 },
  { name: "Duo inner, turned", width: WINDOWS.duoInner.height, height: 669, drawer: 420 },
  { name: "Duo inner", ...WINDOWS.duoInner, drawer: 420 },
  { name: "iPad", width: 1210, height: 834, drawer: 420 },
] as const;

const DIRECTIONS = [
  { name: "LTR", isRTL: false, direction: AppDirection.LTR },
  { name: "RTL", isRTL: true, direction: AppDirection.RTL },
] as const;

const showDrawer = async (isRTL: boolean) => {
  const handle = createRef<ReaderLibraryDrawerHandle>();
  await renderWithTheme(
    <View testID={ROOT} style={{ flex: 1 }}>
      <ReaderLibraryDrawer ref={handle}>
        <View />
      </ReaderLibraryDrawer>
    </View>,
    { isRTL }
  );
  await act(() => handle.current?.open());
};

const placeDrawer = async (width: number, direction: AppDirection) => {
  const layout = await layOutHost(screen.getByTestId(ROOT), {
    width,
    direction,
    errata: YOGA_ERRATA.REACT_NATIVE,
  });
  return layout.span(screen.getByTestId(LIBRARY_DRAWER_ID, { includeHiddenElements: true }));
};

describe("the reader's library drawer", () => {
  beforeEach(() => {
    mockInsets = { top: 0, right: 0, bottom: 0, left: 0 };
  });
  afterEach(() => setWindow(PHONE));

  it.each(ROWS.flatMap((row) => DIRECTIONS.map((dir) => ({ row, dir }))))(
    "is $row.drawer wide on $row.name ($row.width x $row.height), $dir.name, at its start edge",
    async ({ row, dir }) => {
      await setWindow(row);
      await showDrawer(dir.isRTL);
      const span = await placeDrawer(row.width, dir.direction);

      expect(span.width).toBe(row.drawer);
      expect(span.width).toBeLessThanOrEqual(EXPANDED_WIDTH.TAB_BAR);
      expect(span.left).toBe(dir.isRTL ? row.width - row.drawer : 0);
    }
  );

  it.each(DIRECTIONS)(
    "keeps a 390 wide phone at 90 percent, $name",
    async ({ isRTL, direction }) => {
      await setWindow({ width: 390, height: 844 });
      await showDrawer(isRTL);

      expect((await placeDrawer(390, direction)).width).toBe(351);
    }
  );

  it.each(DIRECTIONS)(
    "takes its share from the room the side insets leave, $name",
    async ({ isRTL, direction }) => {
      mockInsets = { top: 0, right: 48, bottom: 0, left: 48 };
      await setWindow(WINDOWS.duoOuter);
      await showDrawer(isRTL);

      expect((await placeDrawer(WINDOWS.duoOuter.width, direction)).width).toBe(333);
    }
  );
});
