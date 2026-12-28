import { act, renderHook } from "@testing-library/react-native";
import { router } from "expo-router";

import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { QURAN_PRELOAD_AFTER_MS } from "@/constants/QuranReveal";
import { DownloadStatus } from "@/enums/quran";
import { ReaderView } from "@/enums/quranReader";
import { useQuranPreload } from "@/hooks/useQuranPreload";
import { QuranContentDB } from "@/services/quran-content-db";
import { EngineData } from "@/services/quran-engine/engineData";
import { EngineUpdate } from "@/services/quran-engine/engineDataPlan";
import { useQuranStore } from "@/stores/quran";
import { useQuranReaderStore } from "@/stores/quranReader";

jest.mock("expo-router", () => ({ router: { prefetch: jest.fn() } }));
jest.mock("@/hooks/usePersistHydrated", () => ({ usePersistHydrated: () => true }));
jest.mock("@/services/quran-engine/engineSupport", () => ({ useEngineOn: () => true }));
jest.mock("@/services/quran-content-db", () => ({
  QuranContentDB: { warmInstalledContentDb: jest.fn(), isContentDbReady: jest.fn() },
}));
jest.mock("@/services/quran-engine/engineData", () => ({ EngineData: { status: jest.fn() } }));

const prefetch = jest.mocked(router.prefetch);
const installed = (status: DownloadStatus, update: EngineUpdate = EngineUpdate.NONE) =>
  jest
    .mocked(EngineData.status)
    .mockResolvedValue({ status, update } as Awaited<ReturnType<typeof EngineData.status>>);

const settle = async () => {
  await renderHook(() => useQuranPreload());
  await act(() => jest.advanceTimersByTimeAsync(QURAN_PRELOAD_AFTER_MS));
};

beforeEach(() => {
  jest.useFakeTimers();
  prefetch.mockClear();
  installed(DownloadStatus.COMPLETE);
  jest.mocked(QuranContentDB.isContentDbReady).mockReturnValue(true);
  useQuranReaderStore.setState({ view: ReaderView.FULL });
  useQuranStore.setState({ hasSeenQuranGuide: true });
});
afterEach(() => jest.useRealTimers());

describe("useQuranPreload", () => {
  it("mounts the reader once the app is at rest", async () => {
    await settle();
    expect(prefetch).toHaveBeenCalledWith(BACK_DESTINATION.QURAN.href);
  });

  it("starts no download: it waits for pages on the phone and no update", async () => {
    installed(DownloadStatus.IDLE);
    await settle();
    installed(DownloadStatus.COMPLETE, EngineUpdate.WAITING);
    await settle();
    expect(prefetch).not.toHaveBeenCalled();
  });

  it("does not mount a reader that would first fetch the Quran text", async () => {
    jest.mocked(QuranContentDB.isContentDbReady).mockReturnValue(false);
    await settle();
    expect(prefetch).not.toHaveBeenCalled();
  });

  it("leaves a first open's questions to the reader's own first open", async () => {
    useQuranReaderStore.setState({ view: null });
    await settle();
    useQuranReaderStore.setState({ view: ReaderView.FULL });
    useQuranStore.setState({ hasSeenQuranGuide: false });
    await settle();
    expect(prefetch).not.toHaveBeenCalled();
  });
});
