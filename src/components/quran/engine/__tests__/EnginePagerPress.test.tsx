import { screen, userEvent } from "@testing-library/react-native";

import EnginePager from "@/components/quran/engine/EnginePager";
import { MushafVersion, RevelationPlace, SpreadPreference } from "@/enums/quran";
import { EnginePageSize, EngineScheme, PageTone, ReaderView } from "@/enums/quranReader";
import i18n from "@/localization/i18n";
import { QuranContentDB } from "@/services/quran-content-db";
import { getEnginePageIndex } from "@/test-helpers/engineAtlasMock";
import { longPressPage } from "@/test-helpers/ayahPress";
import { similarGroup } from "@/test-helpers/mutashabihat";
import type { AyahJump } from "@/components/quran/engine/sheet/pagePress";
import { DECORATION, NONE, engineHit, qvpApi, resetQvpApi } from "@/test-helpers/qvpMock";
import { renderWithTheme } from "@/test-helpers/theme";
import { engineThemeFor } from "@/utils/engineTheme";
import { resolveReaderLayout } from "@/utils/readerSpread";
import { localizedSurahName } from "@/utils/surahName";

jest.mock("@gorhom/bottom-sheet", () => jest.requireActual("@/test-helpers/bottomSheetMock"));
jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock(
  "react-native-safe-area-context",
  () => jest.requireActual("react-native-safe-area-context/jest/mock").default
);
jest.mock("@quran.ws/qvp-react-native", () => jest.requireActual("@/test-helpers/qvpMock"));
jest.mock("@/services/quran-engine/engineAtlas", () =>
  jest.requireActual("@/test-helpers/engineAtlasMock")
);
jest.mock("expo-clipboard", () => ({ setStringAsync: jest.fn(async () => true) }));
jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock("@/services/quran-content-db", () => ({
  QuranContentDB: {
    getAyah: jest.fn(),
    getMutashabihatGroupForAyah: jest.fn(),
    getSurah: jest.fn(),
  },
}));
// Similar verses has its own suite; here, that its jump reaches the reader.
jest.mock("@/components/quran/sheets/AyahSubView", () => {
  const { Pressable, Text: MockText } = jest.requireActual("react-native");
  return {
    __esModule: true,
    default: ({ onGoTo }: { onGoTo: (surah: number, ayah: number, page: number) => void }) => (
      <Pressable accessibilityRole="button" onPress={() => onGoTo(3, 7, 999)}>
        <MockText testID="sub-view">similar</MockText>
      </Pressable>
    ),
  };
});
jest.mock("@/services/quran-audio/quranAudioPlayer", () => ({
  quranAudioPlayer: {
    playAyah: jest.fn(async () => {}),
    playFromHere: jest.fn(async () => {}),
    canRepeat: async () => false,
  },
}));

const PHONE = { width: 430, height: 839 };
const PAGE = getEnginePageIndex().pageOf(2, 255) ?? -1;
const t = i18n.t.bind(i18n);

const uri = (page: number) => `file:///e/${String(page).padStart(3, "0")}.qvp`;

const renderPager = (
  onPageChange = jest.fn(),
  view?: ReaderView,
  onAyahJump?: (jump: AyahJump) => void
) =>
  renderWithTheme(
    <EnginePager
      page={PAGE}
      frame={PHONE}
      pageSize={EnginePageSize.WHOLE}
      layout={resolveReaderLayout({ ...PHONE, spreadPreference: SpreadPreference.AUTO })}
      pageUri={uri}
      wordsUri={(p) => uri(p).replace(".qvp", ".words.json")}
      colors={engineThemeFor({ tone: PageTone.NEDAA, scheme: EngineScheme.LIGHT })}
      dress={null}
      version={MushafVersion.V4}
      tone={PageTone.NEDAA}
      scheme={EngineScheme.LIGHT}
      onPageChange={onPageChange}
      onAyahJump={onAyahJump}
      view={view}
    />
  );

// Off the word's ink, so the sheet opens on the ayah alone.
const hit = (over: Partial<Record<string, unknown>> = {}) => engineHit({ isExact: false, ...over });

// Each mounted page has its own press; this one is the page in hand.
const longPress = () => longPressPage(PAGE, 100, 300);

beforeEach(() => {
  resetQvpApi();
  jest.clearAllMocks();
  jest.mocked(QuranContentDB.getAyah).mockResolvedValue({ text: "نص", page: 42 });
  jest.mocked(QuranContentDB.getMutashabihatGroupForAyah).mockResolvedValue(null);
  jest.mocked(QuranContentDB.getSurah).mockResolvedValue({
    number: 3,
    nameArabic: "آل عمران",
    nameTransliterated: "Al-Imran",
    revelationPlace: RevelationPlace.MADINAH,
    revelationOrder: 89,
    ayahCount: 200,
    bismillahPre: true,
    pageStart: 50,
    pageEnd: 76,
  });
});

describe("EnginePager long-press", () => {
  it("opens the ayah sheet for the ayah under the finger", async () => {
    qvpApi.hitTestView.mockResolvedValue(hit({}));
    await renderPager();
    await longPress();
    const title = t("quran.ayahSheet.title", { surah: localizedSurahName(2), ayah: "255" });
    expect(await screen.findByText(title)).toBeOnTheScreen();
  });

  it("opens the Simple view's four rows in the Simple view", async () => {
    qvpApi.hitTestView.mockResolvedValue(hit({}));
    await renderPager(jest.fn(), ReaderView.SIMPLE);
    await longPress();
    expect(
      await screen.findByRole("button", { name: t("quran.ayahSheet.more") })
    ).toBeOnTheScreen();
    const rows = ["quran.listen.playFromHere", "quran.ayahSheet.bookmark", "quran.action.copy"];
    for (const key of [...rows, "quran.action.share"]) {
      expect(screen.getByRole("button", { name: t(key) })).toBeOnTheScreen();
    }
    expect(screen.queryByRole("button", { name: t("quran.listen.playAyah") })).toBeNull();
  });

  it("opens the surah card on a surah band", async () => {
    qvpApi.decorations.mockResolvedValue([
      { index: 4, decoration: DECORATION.SURAH_NAME, surah: 3, ayah: 0 },
    ]);
    qvpApi.hitTestView.mockResolvedValue(
      hit({ word: NONE, decoration: 4, wordKey: null, ayahKey: null })
    );
    await renderPager();
    await longPress();
    expect(await screen.findByText(localizedSurahName(3))).toBeOnTheScreen();
    expect(QuranContentDB.getSurah).toHaveBeenCalledWith(3);
  });

  it("says when the surah cannot be read, and reads it again from Try again", async () => {
    qvpApi.decorations.mockResolvedValue([
      { index: 4, decoration: DECORATION.SURAH_NAME, surah: 3, ayah: 0 },
    ]);
    qvpApi.hitTestView.mockResolvedValue(
      hit({ word: NONE, decoration: 4, wordKey: null, ayahKey: null })
    );
    jest.mocked(QuranContentDB.getSurah).mockRejectedValueOnce(new Error("no db"));
    await renderPager();
    await longPress();
    expect(await screen.findByText(t("quran.db.error"))).toBeOnTheScreen();
    await userEvent.press(screen.getByRole("button", { name: t("quran.db.retry") }));
    expect(await screen.findByText(localizedSurahName(3))).toBeOnTheScreen();
  });

  it("turns the reader to the page a similar verse is on", async () => {
    jest.mocked(QuranContentDB.getMutashabihatGroupForAyah).mockResolvedValue(similarGroup(2));
    qvpApi.hitTestView.mockResolvedValue(hit({}));
    const onPageChange = jest.fn();
    await renderPager(onPageChange);
    await longPress();
    await userEvent.press(
      await screen.findByRole("button", { name: new RegExp(`^${t("quran.mutashabihat.row")}`) })
    );
    await userEvent.press(screen.getByTestId("sub-view"));
    expect(onPageChange).toHaveBeenCalledWith(getEnginePageIndex().pageOf(3, 7));
  });

  it("hands the reader the ayah a similar-verse jump leaves and the one it reaches", async () => {
    jest.mocked(QuranContentDB.getMutashabihatGroupForAyah).mockResolvedValue(similarGroup(2));
    qvpApi.hitTestView.mockResolvedValue(hit({}));
    const onPageChange = jest.fn();
    const onAyahJump = jest.fn();
    await renderPager(onPageChange, undefined, onAyahJump);
    await longPress();
    await userEvent.press(
      await screen.findByRole("button", { name: new RegExp(`^${t("quran.mutashabihat.row")}`) })
    );
    await userEvent.press(screen.getByTestId("sub-view"));
    expect(onAyahJump).toHaveBeenCalledWith({
      from: { surah: 2, ayah: 255 },
      to: { surah: 3, ayah: 7 },
      page: getEnginePageIndex().pageOf(3, 7),
    });
    expect(onPageChange).not.toHaveBeenCalled();
  });
});
