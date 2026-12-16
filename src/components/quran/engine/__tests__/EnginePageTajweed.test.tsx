import { act, renderHook, screen, waitFor } from "@testing-library/react-native";

import EnginePage from "@/components/quran/engine/EnginePage";
import { ENGINE_BAND, ENGINE_HIGHLIGHT_MODE } from "@/constants/QuranEngine";
import { TAJWEED_BODY_PART, TAJWEED_FAMILY, type TajweedEntry } from "@/constants/tajweedFamilies";
import { MushafVersion } from "@/enums/quran";
import { EngineScheme, PageTone, RecitedWordLook } from "@/enums/quranReader";
import { useQuranReaderStore } from "@/stores/quranReader";
import { useBandUnderInk } from "@/stores/recitedWordBand";
import { qvpApi, resetQvpApi } from "@/test-helpers/qvpMock";
import { renderWithTheme } from "@/test-helpers/theme";
import { tajweedPaletteFor } from "@/utils/engineTajweed";
import { engineThemeFor, type EngineLook } from "@/utils/engineTheme";
import type { RecitedWord } from "@/utils/recitationFollow";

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
type MockData = {
  letters: string | undefined;
  entries: TajweedEntry[];
  tajweed: boolean;
  version: string | null;
};
const mockData: MockData = { letters: LETTERS, entries: ENTRIES, tajweed: true, version: "v0.7.0" };
// Told when the installed data changes, as the service tells its readers.
const mockListeners = new Set<() => void>();
jest.mock("@/services/quran-engine/engineData", () => ({
  EngineData: {
    lettersUri: () => mockData.letters,
    hasTajweed: () => mockData.tajweed,
    snapshot: () => ({ dataVersion: mockData.version }),
    subscribe: (listener: () => void) => {
      mockListeners.add(listener);
      return () => void mockListeners.delete(listener);
    },
    tajweedEntries: () => mockData.entries,
  },
}));

const look: EngineLook = { tone: PageTone.NEDAA, scheme: EngineScheme.LIGHT };

const page = (at: EngineLook = look, recitedWord: RecitedWord | null = null) => (
  <EnginePage
    page={50}
    pageUri="file:///doc/quran/engine/v0.7.0/050.qvp"
    wordsUri="file:///doc/quran/engine/v0.7.0/050.words.json"
    colors={engineThemeFor(at)}
    dress={null}
    version={MushafVersion.V4}
    scheme={at.scheme}
    tone={at.tone}
    box={{ w: 430, h: 766 }}
    fill={{ fillHeight: true }}
    side="single"
    recitedWord={recitedWord}
  />
);

const renderPage = () => renderWithTheme(page());

const pageView = () => screen.getByTestId("qvp-page-view");

beforeEach(() => {
  resetQvpApi();
  qvpApi.words.mockResolvedValue([
    { index: 0, wordKey: "3:10:1" },
    { index: 1, wordKey: "3:10:2" },
  ]);
  mockData.letters = LETTERS;
  mockData.tajweed = true;
  mockData.version = "v0.7.0";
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

  it("draws one ink, without a crash, when the engine refuses the layer", async () => {
    useQuranReaderStore.setState({ tajweedColours: true });
    qvpApi.hasLetters.mockResolvedValue(false);
    qvpApi.attachLetters.mockResolvedValue(false);
    await renderPage();

    await waitFor(() => expect(qvpApi.attachLetters).toHaveBeenCalledWith(LETTERS));
    expect(pageView().props.styles).toBeUndefined();
    expect(qvpApi.words).not.toHaveBeenCalled();
  });

  it("colours a page whose layer came after the page loaded", async () => {
    useQuranReaderStore.setState({ tajweedColours: true });
    qvpApi.hasLetters.mockResolvedValue(false);
    await renderPage();

    await waitFor(() => expect(pageView().props.styles).toHaveLength(2));
  });

  it("draws one ink when the installed pages carry no tajweed set", async () => {
    useQuranReaderStore.setState({ tajweedColours: true });
    mockData.tajweed = false;
    await renderPage();

    expect(pageView().props.lettersUri).toBeUndefined();
    expect(pageView().props.styles).toBeUndefined();
  });

  it("recolours a new page colour without reading the words again", async () => {
    useQuranReaderStore.setState({ tajweedColours: true });
    const view = await renderPage();
    await waitFor(() => expect(pageView().props.styles).toHaveLength(2));
    const reads = qvpApi.words.mock.calls.length;

    const night = { tone: PageTone.NEDAA, scheme: EngineScheme.DARK };
    await view.rerender(page(night));

    const palette = tajweedPaletteFor(night);
    await waitFor(() =>
      expect(pageView().props.styles[0].color).toBe(palette[TAJWEED_FAMILY.GREEN])
    );
    expect(qvpApi.words.mock.calls.length).toBe(reads);
  });

  it("takes the new version's layer once a data update lands", async () => {
    useQuranReaderStore.setState({ tajweedColours: true });
    await renderPage();
    expect(pageView().props.lettersUri).toBe(LETTERS);

    const next = "file:///doc/quran/engine/v0.8.0/050.qvl";
    mockData.letters = next;
    mockData.version = "v0.8.0";
    await act(() => mockListeners.forEach((listener) => listener()));

    expect(pageView().props.lettersUri).toBe(next);
  });
});

describe("EnginePage marking a coloured recited word over tajweed", () => {
  // The fixture's page 50 opens on 3:1; its letter layer is this test's own.
  const RECITED_LETTERS = "file:///doc/quran/engine/v0.7.0/050.recited.qvl";
  const recited: RecitedWord = { ayah: { surah: 3, ayah: 1 }, index: 1 };
  const recitation = () =>
    (pageView().props.highlights as { id: string; style?: { mode?: string } }[]).find((h) =>
      h.id.startsWith(ENGINE_BAND.RECITATION)
    );

  beforeEach(() => {
    mockData.letters = RECITED_LETTERS;
    mockData.entries = [["3:1:1", 0, TAJWEED_BODY_PART, TAJWEED_FAMILY.GREEN]];
    qvpApi.words.mockResolvedValue([
      { index: 0, wordKey: "3:1:1", ayahKey: "3:1", word: 1 },
      { index: 1, wordKey: "3:1:2", ayahKey: "3:1", word: 2 },
    ]);
    useQuranReaderStore.setState({
      tajweedColours: true,
      recitedWordLook: RecitedWordLook.COLOURED,
    });
  });

  afterEach(() => {
    mockData.entries = ENTRIES;
  });

  it("tells the player sheet while the band is kept under the word's ink", async () => {
    const shaded = await renderHook(() => useBandUnderInk());
    const view = await renderWithTheme(page(look, recited));

    await waitFor(() => expect(recitation()?.style?.mode).toBe(ENGINE_HIGHLIGHT_MODE.BOTH));
    expect(shaded.result.current).toBe(true);

    await view.unmount();
    expect(shaded.result.current).toBe(false);
  });

  it("tells it nothing when the engine refuses the letter layer", async () => {
    qvpApi.hasLetters.mockResolvedValue(false);
    qvpApi.attachLetters.mockResolvedValue(false);
    const shaded = await renderHook(() => useBandUnderInk());
    await renderWithTheme(page(look, recited));

    await waitFor(() => expect(qvpApi.attachLetters).toHaveBeenCalledWith(RECITED_LETTERS));
    await waitFor(() => expect(recitation()?.style?.mode).toBe(ENGINE_HIGHLIGHT_MODE.INK));
    expect(shaded.result.current).toBe(false);
  });
});
