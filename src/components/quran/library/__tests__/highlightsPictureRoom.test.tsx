import { act, fireEvent, screen } from "@testing-library/react-native";
import { View } from "react-native";

import QuranLibraryScreen from "@/app/quran-library";
import ReaderLibraryDrawer from "@/components/quran/ReaderLibraryDrawer";
import { QURAN_LIBRARY_TAB } from "@/constants/Quran";
import { AppDirection } from "@/enums/app";
import { HighlightColor } from "@/enums/quran";
import { useQuranStore } from "@/stores/quran";
import { useHighlightStore } from "@/stores/quranHighlights";
import { styleOf } from "@/test-helpers/text";
import { renderWithTheme } from "@/test-helpers/theme";
import { PHONE, WINDOW_ROWS, setWindow } from "@/test-helpers/window";
import { YOGA_ERRATA, layOutHost } from "@/test-helpers/yogaPlacement";

jest.mock("expo-router", () => ({
  useRouter: () => ({ back: jest.fn() }),
  useLocalSearchParams: () => ({}),
}));
jest.mock("react-native-reanimated", () => ({
  __esModule: true,
  ...jest.requireActual("@/test-helpers/reanimatedMock"),
  Extrapolation: { CLAMP: "clamp" },
}));
jest.mock("react-native-safe-area-context", () =>
  jest.requireActual("@/test-helpers/safeAreaMock")
);
jest.mock(
  "expo-sqlite/kv-store",
  () => jest.requireActual("@/test-helpers/memoryKvStore").memoryKvStoreModule
);
jest.mock("@/services/quran-engine/engineAtlas", () =>
  jest.requireActual("@/test-helpers/engineAtlasMock")
);
jest.mock("@/services/quran-content-db", () => ({
  QuranContentDB: { getAyah: async () => ({ text: "" }) },
}));
// The other tabs stay out of the tree.
jest.mock("@/app/quran-browse", () => ({ BrowseIndex: () => null }));
jest.mock("@/components/quran/library/BookmarksTab", () => ({ BookmarksTab: () => null }));
jest.mock("@/components/quran/library/KhatmahTab", () => ({ KhatmahTab: () => null }));
jest.mock("@/components/quran/library/GuideTab", () => ({ GuideTab: () => null }));
jest.mock("@/components/quran/library/RemindersTab", () => ({ RemindersTab: () => null }));
// The picture stands as the width it is given.
jest.mock("@/components/quran/AyahImage", () => {
  const { View: MockView } = jest.requireActual("react-native");
  return {
    __esModule: true,
    default: ({ maxWidth }: { maxWidth: number }) => (
      <MockView testID="picture" accessibilityValue={{ now: maxWidth }} />
    ),
  };
});

const ROOT = "root";

const SURFACES = {
  route: QuranLibraryScreen,
  drawer: () => (
    <ReaderLibraryDrawer>
      <View />
    </ReaderLibraryDrawer>
  ),
};
type Surface = keyof typeof SURFACES;

const ROWS = WINDOW_ROWS.flatMap((window) =>
  (Object.keys(SURFACES) as Surface[]).map((surface) => ({ window, surface }))
);

const picture = () => screen.getByTestId("picture", { includeHiddenElements: true });
const pictureWidth = () => picture().props.accessibilityValue.now as number;

/** The card's inner width, from the rendered tree. */
const cardRoom = async (width: number) => {
  const layout = await layOutHost(screen.getByTestId(ROOT), {
    width,
    direction: AppDirection.LTR,
    errata: YOGA_ERRATA.REACT_NATIVE,
  });
  let list = picture().parent!;
  while (!list.props.contentContainerStyle) list = list.parent!;
  // The test ScrollView leaves its content padding out of the layout.
  const { padding } = list.props.contentContainerStyle as { padding: number };
  return layout.span(picture().parent!).width - 2 * padding;
};

const renderSurface = async (surface: Surface) => {
  const Screen = SURFACES[surface];
  await renderWithTheme(
    <View testID={ROOT} style={{ flex: 1 }}>
      <Screen />
    </View>
  );
};

describe("a highlighted ayah's picture", () => {
  beforeEach(() => {
    useQuranStore.setState({ libraryTab: QURAN_LIBRARY_TAB.HIGHLIGHTS });
    useHighlightStore.setState({
      highlights: [{ surah: 2, ayah: 282, page: 48, color: HighlightColor.RED, createdAt: 1 }],
    });
  });
  afterEach(() => setWindow(PHONE));

  it.each(ROWS)(
    "fits its card in the $surface on $window.name $window.orientation ($window.width x $window.height)",
    async ({ window, surface }) => {
      await setWindow(window);
      await renderSurface(surface);
      const room = await cardRoom(window.width);
      await act(() =>
        fireEvent(picture().parent!, "layout", { nativeEvent: { layout: { width: room } } })
      );

      // The picture keeps the window's gutters where they fit the card.
      const fromWindow = window.width - 80;
      expect(pictureWidth()).toBe(fromWindow <= room ? fromWindow : room);
    }
  );

  it("keeps the phone's width on the route", async () => {
    await renderSurface("route");
    await act(() =>
      fireEvent(picture().parent!, "layout", {
        nativeEvent: { layout: { width: PHONE.width - 54 } },
      })
    );

    expect(pictureWidth()).toBe(PHONE.width - 80);
    expect(styleOf(picture().parent!)?.width).toBeUndefined();
  });
});
