import { screen, waitFor } from "@testing-library/react-native";

import EnginePage from "@/components/quran/engine/EnginePage";
import { TAJWEED_BODY_PART, TAJWEED_FAMILY, type TajweedEntry } from "@/constants/tajweedFamilies";
import { MushafVersion } from "@/enums/quran";
import { EngineScheme, PageTone } from "@/enums/quranReader";
import { useQuranReaderStore } from "@/stores/quranReader";
import { qvpApi, resetQvpApi } from "@/test-helpers/qvpMock";
import { renderWithTheme } from "@/test-helpers/theme";
import { readerDress } from "@/utils/engineDress";
import { tajweedPaletteFor } from "@/utils/engineTajweed";
import { engineThemeFor } from "@/utils/engineTheme";

jest.mock("@quran.ws/qvp-react-native", () => jest.requireActual("@/test-helpers/qvpMock"));
jest.mock("@/services/quran-engine/engineAtlas", () =>
  jest.requireActual("@/test-helpers/engineAtlasMock")
);
jest.mock("@/components/quran/PageNumber", () => ({ __esModule: true, default: () => null }));
jest.mock(
  "expo-sqlite/kv-store",
  () => jest.requireActual("@/test-helpers/memoryKvStore").memoryKvStoreModule
);

const LETTERS = "file:///doc/quran/engine/v0.7.0/050.qvl";
const ENTRIES: TajweedEntry[] = [
  ["3:10:1", 0, TAJWEED_BODY_PART, TAJWEED_FAMILY.GREEN],
  ["3:10:2", 1, 0, TAJWEED_FAMILY.SILENT],
];
const mockData = { letters: LETTERS as string | undefined, entries: ENTRIES };
jest.mock("@/services/quran-engine/engineData", () => ({
  EngineData: {
    lettersUri: () => mockData.letters,
    tajweedEntries: () => mockData.entries,
  },
}));

const look = { tone: PageTone.NEDAA, scheme: EngineScheme.LIGHT };
const colors = engineThemeFor(look);
const SET = { id: 3, list: [], count: 0 } as never;

const renderPage = () =>
  renderWithTheme(
    <EnginePage
      page={50}
      pageUri="file:///doc/quran/engine/v0.7.0/050.qvp"
      wordsUri="file:///doc/quran/engine/v0.7.0/050.words.json"
      colors={colors}
      dress={readerDress(SET, colors.ornamentInk)}
      version={MushafVersion.V4}
      scheme={look.scheme}
      tone={look.tone}
      box={{ w: 430, h: 766 }}
      fill={{ fillHeight: true }}
      side="single"
    />
  );

const pageView = () => screen.getByTestId("qvp-page-view");

beforeEach(() => {
  resetQvpApi();
  qvpApi.words.mockResolvedValue([
    { index: 0, wordKey: "3:10:1" },
    { index: 1, wordKey: "3:10:2" },
  ]);
  mockData.letters = LETTERS;
});

describe("EnginePage tajweed", () => {
  it("draws the page's rules in the page colour's palette when on", async () => {
    useQuranReaderStore.setState({ tajweedColours: true });
    await renderPage();

    expect(pageView()).toHaveProp("lettersUri", LETTERS);
    await waitFor(() => expect(pageView().props.styles).toHaveLength(2));
    const palette = tajweedPaletteFor(look);
    expect(pageView().props.styles.map((r: { color: string }) => r.color)).toEqual([
      palette[TAJWEED_FAMILY.GREEN],
      palette[TAJWEED_FAMILY.SILENT],
    ]);
  });

  it("draws one ink when off", async () => {
    useQuranReaderStore.setState({ tajweedColours: false });
    await renderPage();

    expect(pageView().props.lettersUri).toBeUndefined();
    expect(pageView().props.styles).toBeUndefined();
    expect(qvpApi.words).not.toHaveBeenCalled();
  });

  it("draws one ink where the data has no letter layer", async () => {
    useQuranReaderStore.setState({ tajweedColours: true });
    mockData.letters = undefined;
    await renderPage();

    expect(pageView().props.styles).toBeUndefined();
    expect(qvpApi.words).not.toHaveBeenCalled();
  });
});
