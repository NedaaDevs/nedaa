import { screen, waitFor } from "@testing-library/react-native";

import EnginePager from "@/components/quran/engine/EnginePager";
import { PAGE_NUMBER_PART } from "@/constants/Quran";
import { MushafVersion, SpreadPreference } from "@/enums/quran";
import { EngineDivision, EnginePageSize, PageTone, ReaderView } from "@/enums/quranReader";
import i18n from "@/localization/i18n";
import { qvpApi, resetQvpApi } from "@/test-helpers/qvpMock";
import { renderWithTheme } from "@/test-helpers/theme";
import { engineThemeFor } from "@/utils/engineTheme";
import { resolveReaderLayout } from "@/utils/readerSpread";

const HOME_INDICATOR = 34;
jest.mock("react-native-safe-area-context", () => ({
  ...jest.requireActual("react-native-safe-area-context"),
  useSafeAreaInsets: () => ({ top: 0, bottom: HOME_INDICATOR, left: 0, right: 0 }),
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
  resetQvpApi();
  qvpApi.divisions.mockResolvedValue([{ division: EngineDivision.RUBU_AL_HIZB, number: 1 }]);
});

describe("the number of a page that opens a hizb quarter", () => {
  // Neither view keeps a bar at the foot, so both give the number the same room.
  it.each(Object.values(ReaderView))("drops into the home indicator's room in %s", async (view) => {
    expect(await openHizbPage(view)).toBeGreaterThan(0);
  });
});
