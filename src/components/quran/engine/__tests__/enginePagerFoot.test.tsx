import { screen, waitFor } from "@testing-library/react-native";
import { Platform, StyleSheet } from "react-native";

import EnginePager from "@/components/quran/engine/EnginePager";
import { HIZB_MEDALLION_PART, PAGE_NUMBER_PART } from "@/constants/Quran";
import { PlatformType } from "@/enums/app";
import { MushafVersion, SpreadPreference } from "@/enums/quran";
import { EngineDivision, EnginePageSize, PageTone, ReaderView } from "@/enums/quranReader";
import i18n from "@/localization/i18n";
import { qvpApi, resetQvpApi } from "@/test-helpers/qvpMock";
import { renderWithTheme } from "@/test-helpers/theme";
import { engineThemeFor } from "@/utils/engineTheme";
import { resolveReaderLayout } from "@/utils/readerSpread";

const HOME_INDICATOR = 34;
const NAVIGATION_BAR = 48;
let mockBottom = HOME_INDICATOR;
jest.mock("react-native-safe-area-context", () => ({
  ...jest.requireActual("react-native-safe-area-context"),
  useSafeAreaInsets: () => ({ top: 0, bottom: mockBottom, left: 0, right: 0 }),
}));
jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("@quran.ws/qvp-react-native", () => jest.requireActual("@/test-helpers/qvpMock"));
jest.mock("@/services/quran-engine/engineAtlas", () =>
  jest.requireActual("@/test-helpers/engineAtlasMock")
);
jest.mock("@/components/quran/PageHeader", () => ({ __esModule: true, default: () => null }));

const PHONE = { width: 430, height: 839 };
const PAGE = 5;
const uri = (page: number) => `file:///e/${String(page).padStart(3, "0")}.qvp`;

const openHizbPage = async (view: ReaderView) => {
  await renderWithTheme(
    <EnginePager
      page={PAGE}
      frame={PHONE}
      pageSize={EnginePageSize.WHOLE}
      layout={resolveReaderLayout({ ...PHONE, spreadPreference: SpreadPreference.OFF })}
      view={view}
      pageUri={uri}
      wordsUri={uri}
      colors={engineThemeFor({ tone: PageTone.NEDAA, scheme: "light" })}
      dress={null}
      version={MushafVersion.V4}
      tone={PageTone.NEDAA}
      scheme="light"
      onPageChange={jest.fn()}
    />
  );
  const plaques = { includeHiddenElements: true };
  await waitFor(() =>
    expect(screen.getAllByTestId(PAGE_NUMBER_PART.PLAQUE, plaques).length).toBeGreaterThan(0)
  );
  return screen.getByLabelText(i18n.t("a11y.quran.page", { page: PAGE })).props.style.transform[0]
    .translateY;
};

beforeEach(() => {
  mockBottom = HOME_INDICATOR;
  resetQvpApi();
  qvpApi.divisions.mockResolvedValue([{ division: EngineDivision.RUBU_AL_HIZB, number: 1 }]);
});

afterEach(() => jest.restoreAllMocks());

describe("the number of a page that opens a hizb quarter", () => {
  // Neither view keeps a bar at the foot, so both give the number the same room.
  it.each(Object.values(ReaderView))("drops into the home indicator's room in %s", async (view) => {
    expect(await openHizbPage(view)).toBeGreaterThan(0);
  });
});

describe("the foot of a page that opens a hizb quarter", () => {
  const hidden = { includeHiddenElements: true };
  const first = (testID: string) =>
    StyleSheet.flatten(screen.getAllByTestId(testID, hidden)[0].props.style);
  const footOf = async (os: "ios" | "android", bottom: number, view: ReaderView) => {
    jest.replaceProperty(Platform, "OS", os);
    mockBottom = bottom;
    await openHizbPage(view);
    const plaque = first(PAGE_NUMBER_PART.PLAQUE);
    return {
      page: first("qvp-page-view").height,
      plaque: first(HIZB_MEDALLION_PART.ART).height,
      above: plaque.bottom,
      in: plaque.left ?? plaque.right,
    };
  };

  // Written out in points, so a change to any shared figure shows here.
  it.each(Object.values(ReaderView))("hangs the plaque on iOS in %s", async (view) => {
    expect(await footOf(PlatformType.IOS, HOME_INDICATOR, view)).toEqual({
      page: 751,
      plaque: 62,
      above: 10,
      in: 44,
    });
  });

  // The page gives the 24 pt the plaque cannot take from the navigation bar.
  it.each(Object.values(ReaderView))("stands it above Android's bar in %s", async (view) => {
    expect(await footOf(PlatformType.ANDROID, NAVIGATION_BAR, view)).toEqual({
      page: 713,
      plaque: 62,
      above: NAVIGATION_BAR,
      in: 20,
    });
  });

  it("keeps the plaque's size on Android with no bar at the foot", async () => {
    expect(await footOf(PlatformType.ANDROID, 0, ReaderView.FULL)).toMatchObject({
      plaque: 62,
      above: 0,
    });
  });
});
