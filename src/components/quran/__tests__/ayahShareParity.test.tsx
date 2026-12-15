import { act, screen, userEvent } from "@testing-library/react-native";
import * as Clipboard from "expo-clipboard";
import { Share } from "react-native";

import EngineAyahSheet from "@/components/quran/engine/sheet/EngineAyahSheet";
import AyahActionSheet from "@/components/quran/sheets/AyahActionSheet";
import { QuranTheme } from "@/enums/quran";
import i18n from "@/localization/i18n";
import { QuranContentDB } from "@/services/quran-content-db";
import { resetQvpApi } from "@/test-helpers/qvpMock";
import { renderWithTheme } from "@/test-helpers/theme";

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
jest.mock("@/services/quran-engine/engineData", () => ({
  EngineData: { hasTajweed: () => false, subscribe: () => () => {}, tajweedEntries: () => [] },
}));
jest.mock("expo-clipboard", () => ({ setStringAsync: jest.fn(async () => true) }));
jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock("@/services/quran-content-db", () => ({
  QuranContentDB: {
    getAyah: jest.fn(),
    getMutashabihatGroupForAyah: jest.fn(),
    getAyahTajweed: jest.fn(),
  },
}));
jest.mock("@/services/quran-download", () => ({
  QuranDownload: { isPageAvailable: () => false },
}));
jest.mock("@/services/quran-audio/quranAudioPlayer", () => ({
  quranAudioPlayer: { canRepeat: async () => false },
}));
// Neither sheet's images or sub-views take part in its text.
jest.mock("@/components/quran/AyahImage", () => ({ __esModule: true, default: () => null }));
jest.mock("@/components/quran/sheets/AyahSubView", () => ({
  __esModule: true,
  default: () => null,
}));
jest.mock("@/components/quran/sheets/ShareImageSheet", () => ({
  __esModule: true,
  default: () => null,
}));

const TEXT = "ٱللَّهُ لَآ إِلَٰهَ إِلَّا هُوَ";
const t = i18n.t.bind(i18n);

// Lets the sheet's quran.db reads resolve.
const settle = () => act(async () => {});

// What the system share sheet was given last.
const shared = (share: jest.SpyInstance) => share.mock.calls.at(-1)?.[0]?.message;

beforeEach(() => {
  resetQvpApi();
  jest.mocked(QuranContentDB.getAyah).mockResolvedValue({ text: TEXT, page: 42 });
  jest.mocked(QuranContentDB.getMutashabihatGroupForAyah).mockResolvedValue(null);
  jest.mocked(QuranContentDB.getAyahTajweed).mockResolvedValue([]);
});

afterEach(() => jest.restoreAllMocks());

describe("an ayah shared as text", () => {
  it.each([
    ["Arabic", "ar"],
    ["English", "en"],
  ])("reads the same from the page reader and the engine reader in %s", async (_, lng) => {
    await act(async () => i18n.changeLanguage(lng));
    const share = jest
      .spyOn(Share, "share")
      .mockResolvedValue({ action: Share.sharedAction, activityType: undefined });

    const page = await renderWithTheme(
      <AyahActionSheet
        target={{ surah: 2, ayah: 255 }}
        quranTheme={QuranTheme.LIGHT}
        onClose={jest.fn()}
        onGoTo={jest.fn()}
      />
    );
    await settle();
    await userEvent.press(screen.getByRole("button", { name: t("quran.action.share") }));
    const fromPage = shared(share);
    await act(async () => page.unmount());

    await renderWithTheme(
      <EngineAyahSheet
        target={{ surah: 2, ayah: 255, word: null }}
        quranTheme={QuranTheme.LIGHT}
        onClose={jest.fn()}
      />
    );
    await settle();
    await userEvent.press(screen.getByRole("button", { name: t("quran.action.share") }));
    await userEvent.press(screen.getByRole("button", { name: t("quran.share.styleText") }));
    const fromEngine = shared(share);

    expect(fromPage).toContain(TEXT);
    expect(fromEngine).toBe(fromPage);
  });
});

describe("an ayah copied", () => {
  it.each([
    ["Arabic", "ar"],
    ["English", "en"],
  ])("reads the same from the page reader and the engine reader in %s", async (_, lng) => {
    await act(async () => i18n.changeLanguage(lng));
    const written = jest.mocked(Clipboard.setStringAsync);
    written.mockClear();

    const page = await renderWithTheme(
      <AyahActionSheet
        target={{ surah: 2, ayah: 255 }}
        quranTheme={QuranTheme.LIGHT}
        onClose={jest.fn()}
        onGoTo={jest.fn()}
      />
    );
    await settle();
    await userEvent.press(screen.getByRole("button", { name: t("quran.action.copy") }));
    const fromPage = written.mock.calls.at(-1)?.[0];
    await act(async () => page.unmount());

    await renderWithTheme(
      <EngineAyahSheet
        target={{ surah: 2, ayah: 255, word: null }}
        quranTheme={QuranTheme.LIGHT}
        onClose={jest.fn()}
      />
    );
    await settle();
    await userEvent.press(screen.getByRole("button", { name: t("quran.action.copy") }));
    const fromEngine = written.mock.calls.at(-1)?.[0];

    expect(written).toHaveBeenCalledTimes(2);
    expect(fromPage).toContain(TEXT);
    expect(fromEngine).toBe(fromPage);
  });
});
