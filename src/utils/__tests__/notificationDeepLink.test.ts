import { openQuranReminderTarget } from "@/utils/notificationDeepLink";
import { QuranContentDB } from "@/services/quran-content-db";
import { useQuranStore } from "@/stores/quran";
import { fixtureAtlas } from "@/test-helpers/engineAtlasMock";
import { pageIndexFromAtlas, resolveStoredPage, type PageIndex } from "@/utils/mushafAddress";
import { MushafVersion } from "@/enums/quran";

const mockLogError = jest.fn();
jest.mock("@/utils/appLogger", () => ({
  AppLogger: { create: () => ({ e: (...args: unknown[]) => mockLogError(...args) }) },
}));

let mockIndex: PageIndex | null = null;
jest.mock("@/services/quran-engine/engineAtlas", () => ({
  getEnginePageIndex: () => mockIndex,
}));
jest.mock("@/services/quran-content-db", () => ({
  QuranContentDB: { getSurah: jest.fn() },
}));

const mockSetCurrentPage = jest.fn();
const mockAwaitEnginePage = jest.fn();
jest.mock("@/stores/quran", () => ({
  useQuranStore: { getState: jest.fn() },
}));

const getSurah = QuranContentDB.getSurah as jest.Mock;
const getState = useQuranStore.getState as jest.Mock;

describe("openQuranReminderTarget", () => {
  beforeEach(() => {
    mockLogError.mockClear();
    getSurah.mockReset();
    mockSetCurrentPage.mockReset();
    mockAwaitEnginePage.mockReset();
    getState.mockReturnValue({
      setCurrentPage: mockSetCurrentPage,
      awaitEnginePage: mockAwaitEnginePage,
    });
    mockIndex = pageIndexFromAtlas(fixtureAtlas);
  });

  afterEach(() => {
    jest.restoreAllMocks();
  });

  it("navigates the reader to the surah's pageStart", async () => {
    getSurah.mockResolvedValue({ number: 18, pageStart: 293 });
    await openQuranReminderTarget({ surah: 18 });
    expect(getSurah).toHaveBeenCalledWith(18);
    expect(mockSetCurrentPage).toHaveBeenCalledWith(293, 293);
  });

  it("opens the engine on the page that prints the surah's first ayah", async () => {
    // V1 page 534 begins on engine page 533, with the end of surah 55.
    expect(resolveStoredPage(mockIndex!, 534, MushafVersion.V1)?.page).toBe(533);
    getSurah.mockResolvedValue({ number: 56, pageStart: 534 });
    await openQuranReminderTarget({ surah: 56 });
    expect(mockSetCurrentPage).toHaveBeenCalledWith(534, 534);
    expect(mockAwaitEnginePage).not.toHaveBeenCalled();
  });

  it("leaves the engine page to the stored page while the engine's data is missing", async () => {
    mockIndex = null;
    getSurah.mockResolvedValue({ number: 56, pageStart: 534 });
    await openQuranReminderTarget({ surah: 56 });
    expect(mockSetCurrentPage).toHaveBeenCalledWith(534, undefined);
    expect(mockAwaitEnginePage).toHaveBeenCalledWith({ surah: 56, ayah: 1, page: 534 });
    // The target's own catch reports here.
    expect(mockLogError).not.toHaveBeenCalled();
  });

  it("reports a rejected target through the logger and resolves", async () => {
    const error = new Error("lookup failed");
    getSurah.mockRejectedValue(error);

    await expect(openQuranReminderTarget({ surah: 18 })).resolves.toBeUndefined();
    expect(mockLogError).toHaveBeenCalledWith("QuranReminder", "Deep-link failed", error);
  });

  it("no-ops when surah is missing", async () => {
    await openQuranReminderTarget({});
    expect(getSurah).not.toHaveBeenCalled();
    expect(mockSetCurrentPage).not.toHaveBeenCalled();
  });

  it("no-ops gracefully when content is unavailable", async () => {
    getSurah.mockResolvedValue(null);
    await openQuranReminderTarget({ surah: 18 });
    expect(mockSetCurrentPage).not.toHaveBeenCalled();
  });
});
