import { NetworkStateType, addNetworkStateListener, getNetworkStateAsync } from "expo-network";
import type { DownloadPauseState } from "expo-file-system";

import { quranAudioDownload } from "@/services/quran-audio/quranAudioDownload";
import { QuranManifestService } from "@/services/quran-manifest";
import { downloadKey, heldForWifi } from "@/stores/quranDownload";
import { resetMemoryKv } from "@/test-helpers/memoryKvStore";
import { NETWORK_TYPE_RULES } from "@/test-helpers/networkTypes";
import { onForeground } from "@/utils/appForeground";
import { later, until } from "@/test-helpers/promises";
import { QURAN_GRANULARITY, type QuranRecitation } from "@/types/quran-audio";

jest.mock(
  "expo-sqlite/kv-store",
  () => jest.requireActual("@/test-helpers/memoryKvStore").memoryKvStoreModule
);
jest.mock("expo-network", () => ({
  NetworkStateType: jest.requireActual("expo-network").NetworkStateType,
  getNetworkStateAsync: jest.fn(),
  addNetworkStateListener: jest.fn(),
}));
jest.mock("@/utils/appForeground", () => ({ onForeground: jest.fn() }));
jest.mock("@/services/quran-manifest", () => ({
  QuranManifestService: { fetchManifest: jest.fn() },
}));
jest.mock("@/services/quran-audio/quranAudioDownload", () => ({
  quranAudioDownload: {
    downloadSurahFile: jest.fn(),
    pauseSurahDownload: jest.fn(() => true),
    deleteSurahFile: jest.fn(),
    deleteAllSurahs: jest.fn(),
    downloadedSurahs: jest.fn(() => []),
    surahStorageBytes: jest.fn(() => 0),
  },
}));

type Result = { done: boolean; resume: DownloadPauseState | null; failed?: boolean };

const REC: QuranRecitation = {
  id: "minshawi-murattal",
  style: "Murattal",
  riwayah: "hafs",
  granularity: QURAN_GRANULARITY.SURAH,
  basePath: "audio/minshawi-murattal/",
  fileFormat: "mp3",
  ayahCount: 6236,
  bytesApprox: 0,
  published: true,
};
const OTHER: QuranRecitation = { ...REC, id: "husary-murattal" };
const RESUME = { url: "https://cdn/2.mp3", fileUri: "file:///2.part" } as DownloadPauseState;

/** One pending transfer per surah, settled by the test. */
let transfers: Map<number, ReturnType<typeof later<Result>>>;
let networkListener: ((event: { type: string }) => void) | null;
let foregroundListener: (() => void) | null;
// Loaded afresh per test: the network subscription and the sets beside the store
// are module state.
let useQuranDownloadStore: (typeof import("@/stores/quranDownload"))["useQuranDownloadStore"];

const store = () => useQuranDownloadStore.getState();
const settle = () => until(() => false);
const finish = async (surah: number, result: Result) => {
  transfers.get(surah)?.release(result);
  await settle();
};
const started = () => jest.mocked(quranAudioDownload.downloadSurahFile).mock.calls.map((c) => c[1]);
// Whether each started transfer may use mobile data.
const cellularAllowed = () =>
  jest
    .mocked(quranAudioDownload.downloadSurahFile)
    .mock.calls.map((c) => c[3].allowsCellularAccess);
const network = (type: string | undefined) => {
  jest
    .mocked(getNetworkStateAsync)
    .mockResolvedValue({ type } as Awaited<ReturnType<typeof getNetworkStateAsync>>);
};
const toMobileData = async () => {
  network(NetworkStateType.CELLULAR);
  networkListener?.({ type: NetworkStateType.CELLULAR });
  await settle();
};
const returnWifi = async () => {
  network(NetworkStateType.WIFI);
  networkListener?.({ type: NetworkStateType.WIFI });
  await settle();
};
// The manifest is still loading, so the surah has no task to pause yet.
const holdManifest = () => {
  const manifest = later<{ baseUrl: string } | null>();
  jest
    .mocked(QuranManifestService.fetchManifest)
    .mockReturnValue(manifest.promise as ReturnType<typeof QuranManifestService.fetchManifest>);
  jest.mocked(quranAudioDownload.pauseSurahDownload).mockReturnValueOnce(false);
  return manifest;
};

beforeEach(() => {
  jest.clearAllMocks();
  transfers = new Map();
  networkListener = null;
  // A fresh store reads the persisted resume points back, so none carry over.
  resetMemoryKv();
  jest.isolateModules(() => {
    // A static import is hoisted out of the callback, so a fresh load needs a require.
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    useQuranDownloadStore = require("@/stores/quranDownload").useQuranDownloadStore;
  });
  jest.mocked(QuranManifestService.fetchManifest).mockResolvedValue({
    baseUrl: "https://cdn",
  } as Awaited<ReturnType<typeof QuranManifestService.fetchManifest>>);
  jest.mocked(quranAudioDownload.downloadSurahFile).mockImplementation((_rec, surah) => {
    const transfer = later<Result>();
    transfers.set(surah, transfer);
    return transfer.promise;
  });
  jest.mocked(quranAudioDownload.downloadedSurahs).mockReturnValue([]);
  jest.mocked(getNetworkStateAsync).mockResolvedValue({ type: NetworkStateType.WIFI });
  foregroundListener = null;
  jest.mocked(onForeground).mockImplementation((listener) => {
    foregroundListener = listener;
    const remove = jest.fn(() => {
      if (foregroundListener === listener) foregroundListener = null;
    });
    return { remove } as unknown as ReturnType<typeof onForeground>;
  });
  jest.mocked(addNetworkStateListener).mockImplementation((listener) => {
    const live = listener as NonNullable<typeof networkListener>;
    networkListener = live;
    const remove = jest.fn(() => {
      if (networkListener === live) networkListener = null;
    });
    return { remove } as unknown as ReturnType<typeof addNetworkStateListener>;
  });
  useQuranDownloadStore.setState({
    recitationId: REC.id,
    downloaded: [],
    downloading: [],
    queued: [],
    failed: {},
    wifiOnly: {},
    bytes: 0,
    allActive: false,
    batchRecitationId: null,
    batch: [],
    allDone: 0,
    allTotal: 0,
    progress: {},
    resumeStates: {},
    aborted: {},
    revision: 0,
  });
});

describe("the download queue", () => {
  it("runs one transfer at a time and holds the next as waiting", async () => {
    store().downloadOne(REC, 1);
    store().downloadOne(REC, 2);
    await settle();

    expect(started()).toEqual([1]);
    expect(store().queued).toEqual([downloadKey(REC.id, 2)]);

    await finish(1, { done: true, resume: null });

    expect(started()).toEqual([1, 2]);
    expect(store().queued).toEqual([]);
    expect(store().downloaded).toEqual([1]);
  });

  it("drops a waiting surah when it is paused, without starting it", async () => {
    store().downloadOne(REC, 1);
    store().downloadOne(REC, 2);
    await settle();

    store().pauseOne(REC, 2);
    await finish(1, { done: true, resume: null });

    expect(started()).toEqual([1]);
    expect(store().queued).toEqual([]);
  });

  it("marks a transfer that fails, and a retry clears the mark and resumes it", async () => {
    store().downloadOne(REC, 2);
    await settle();
    await finish(2, { done: false, resume: RESUME, failed: true });

    const k = downloadKey(REC.id, 2);
    expect(store().failed[k]).toBe(true);
    expect(store().resumeStates[k]).toEqual(RESUME);

    store().downloadOne(REC, 2);
    await settle();

    expect(store().failed[k]).toBeUndefined();
    expect(jest.mocked(quranAudioDownload.downloadSurahFile).mock.calls[1][3].resume).toEqual(
      RESUME
    );
  });

  it("marks a surah as failed when the manifest can't be read", async () => {
    jest.mocked(QuranManifestService.fetchManifest).mockResolvedValue(null);
    store().downloadOne(REC, 3);
    await settle();

    expect(store().failed[downloadKey(REC.id, 3)]).toBe(true);
    expect(store().downloading).toEqual([]);
  });

  it("counts each change on disk in the revision", async () => {
    store().downloadOne(REC, 1);
    await settle();
    await finish(1, { done: true, resume: null });
    const afterSave = store().revision;
    store().deleteOne(REC, 1);

    expect(afterSave).toBe(1);
    expect(store().revision).toBe(2);
  });
});

describe("waiting for Wi-Fi", () => {
  it("holds a surah on mobile data and starts it when Wi-Fi returns", async () => {
    jest.mocked(getNetworkStateAsync).mockResolvedValue({ type: NetworkStateType.CELLULAR });
    store().downloadOne(REC, 4, { waitForWifi: true });
    await settle();

    expect(started()).toEqual([]);
    expect(store().wifiOnly[downloadKey(REC.id, 4)]).toBe(true);

    jest.mocked(quranAudioDownload.downloadedSurahs).mockReturnValue([]);
    jest.mocked(getNetworkStateAsync).mockResolvedValue({ type: NetworkStateType.WIFI });
    networkListener?.({ type: NetworkStateType.WIFI });
    await settle();

    expect(started()).toEqual([4]);
    expect(store().queued).toEqual([]);
  });

  it("lets a surah started now pass one held for Wi-Fi", async () => {
    jest.mocked(getNetworkStateAsync).mockResolvedValue({ type: NetworkStateType.CELLULAR });
    store().downloadOne(REC, 4, { waitForWifi: true });
    store().downloadOne(REC, 5);
    await settle();

    expect(started()).toEqual([5]);
  });
});

describe("moving to mobile data mid-transfer", () => {
  const k4 = downloadKey(REC.id, 4);

  it("pauses a surah held for Wi-Fi and puts it back to wait, keeping the partial", async () => {
    store().downloadOne(REC, 4, { waitForWifi: true });
    await settle();
    expect(started()).toEqual([4]);

    await toMobileData();
    expect(quranAudioDownload.pauseSurahDownload).toHaveBeenCalledWith(REC.id, 4);
    await finish(4, { done: false, resume: RESUME });

    expect(store().downloading).toEqual([]);
    expect(store().queued).toEqual([k4]);
    expect(store().wifiOnly[k4]).toBe(true);
    expect(store().resumeStates[k4]).toEqual(RESUME);
    expect(quranAudioDownload.deleteSurahFile).not.toHaveBeenCalled();
    expect(started()).toEqual([4]);
  });

  it("waits again, not failed, when the transfer ends in an error as the phone moves to mobile data", async () => {
    store().downloadOne(REC, 4, { waitForWifi: true });
    await settle();
    await toMobileData();
    await finish(4, { done: false, resume: RESUME, failed: true });

    expect(store().failed).toEqual({});
    expect(store().queued).toEqual([k4]);
  });

  it("waits in airplane mode and resumes on the next network that is not cellular", async () => {
    store().downloadOne(REC, 4, { waitForWifi: true });
    await settle();
    network(NetworkStateType.NONE);
    await finish(4, { done: false, resume: RESUME, failed: true });
    expect(store().failed).toEqual({});
    expect(store().queued).toEqual([k4]);

    network(NetworkStateType.UNKNOWN);
    networkListener?.({ type: NetworkStateType.UNKNOWN });
    await settle();

    expect(started()).toEqual([4, 4]);
    expect(jest.mocked(quranAudioDownload.downloadSurahFile).mock.calls[1][3].resume).toEqual(
      RESUME
    );
  });

  it("resumes it from its partial when Wi-Fi returns", async () => {
    store().downloadOne(REC, 4, { waitForWifi: true });
    await settle();
    await toMobileData();
    await finish(4, { done: false, resume: RESUME });

    await returnWifi();

    expect(started()).toEqual([4, 4]);
    expect(jest.mocked(quranAudioDownload.downloadSurahFile).mock.calls[1][3].resume).toEqual(
      RESUME
    );
    expect(store().queued).toEqual([]);
  });

  it("keeps a surah the reader allowed on mobile data going", async () => {
    store().downloadOne(REC, 5, { waitForWifi: false });
    store().downloadOne(REC, 4, { waitForWifi: true });
    await settle();
    expect(networkListener).not.toBeNull();

    await toMobileData();

    expect(quranAudioDownload.pauseSurahDownload).not.toHaveBeenCalled();
    expect(store().downloading).toEqual([downloadKey(REC.id, 5)]);
  });

  it("leaves a surah paused by hand paused when Wi-Fi returns", async () => {
    store().downloadOne(REC, 4, { waitForWifi: true });
    await settle();
    await toMobileData();
    store().pauseOne(REC, 4);
    await finish(4, { done: false, resume: RESUME });

    await returnWifi();

    expect(started()).toEqual([4]);
    expect(store().queued).toEqual([]);
    expect(store().wifiOnly).toEqual({});
  });

  it("keeps Download all's count while its running surah waits for Wi-Fi", async () => {
    store().downloadAll(REC, [1, 2], { waitForWifi: true });
    await settle();
    await toMobileData();
    await finish(1, { done: false, resume: RESUME });

    expect(store().allTotal).toBe(2);
    expect(store().allDone).toBe(0);
    expect(store().allActive).toBe(true);
    expect(store().queued).toEqual([downloadKey(REC.id, 1), downloadKey(REC.id, 2)]);

    await returnWifi();
    await finish(1, { done: true, resume: null });
    await finish(2, { done: true, resume: null });

    expect(started()).toEqual([1, 1, 2]);
    expect(store().allDone).toBe(2);
    expect(store().allActive).toBe(false);
  });

  it("stops listening once the last surah held for Wi-Fi is saved", async () => {
    store().downloadOne(REC, 4, { waitForWifi: true });
    await settle();
    const subscription = jest.mocked(addNetworkStateListener).mock.results[0]?.value;
    expect(subscription?.remove).not.toHaveBeenCalled();

    await finish(4, { done: true, resume: null });

    expect(subscription?.remove).toHaveBeenCalled();
    expect(store().wifiOnly).toEqual({});
  });
});

describe("downloading all", () => {
  it("queues the surahs not yet saved and counts them as they finish", async () => {
    jest.mocked(quranAudioDownload.downloadedSurahs).mockReturnValue([1]);
    store().downloadAll(REC, [1, 2, 3]);
    await settle();

    expect(store().allActive).toBe(true);
    expect(store().allTotal).toBe(2);
    expect(started()).toEqual([2]);

    await finish(2, { done: true, resume: null });
    await finish(3, { done: true, resume: null });

    expect(store().allDone).toBe(2);
    expect(store().allActive).toBe(false);
  });

  it("pauses the running surah and drops the rest, keeping the resume point", async () => {
    store().downloadAll(REC, [1, 2, 3]);
    await settle();

    store().pauseAll();
    await finish(1, { done: false, resume: RESUME });

    expect(quranAudioDownload.pauseSurahDownload).toHaveBeenCalledWith(REC.id, 1);
    expect(store().queued).toEqual([]);
    expect(store().allActive).toBe(false);
    expect(store().resumeStates[downloadKey(REC.id, 1)]).toEqual(RESUME);
    expect(started()).toEqual([1]);
  });

  it("cancels the running surah, discarding its partial file", async () => {
    store().downloadAll(REC, [1, 2]);
    await settle();

    store().cancelAll();
    await finish(1, { done: false, resume: RESUME });

    expect(store().queued).toEqual([]);
    expect(store().resumeStates[downloadKey(REC.id, 1)]).toBeUndefined();
    expect(quranAudioDownload.deleteSurahFile).toHaveBeenCalledWith(REC.id, 1, REC.fileFormat);
  });
});

describe("download all across a pause", () => {
  it("takes back the surah still pausing when the rest is downloaded at once", async () => {
    store().downloadAll(REC, [1, 2]);
    await settle();
    store().pauseAll();
    store().downloadAll(REC, [1, 2]);
    expect(store().allTotal).toBe(2);

    await finish(1, { done: false, resume: RESUME });
    await finish(2, { done: true, resume: null });
    await finish(1, { done: true, resume: null });

    expect(started()).toEqual([1, 2, 1]);
    expect(jest.mocked(quranAudioDownload.downloadSurahFile).mock.calls[2][3].resume).toEqual(
      RESUME
    );
    expect(store().allDone).toBe(2);
    expect(store().allActive).toBe(false);
  });

  it("names the recitation a download all belongs to", async () => {
    store().downloadAll(REC, [1, 2]);
    await settle();
    expect(store().batchRecitationId).toBe(REC.id);
  });

  it("leaves the batch's total when a waiting surah of it is paused", async () => {
    store().downloadAll(REC, [1, 2, 3]);
    await settle();
    store().pauseOne(REC, 3);
    expect(store().allTotal).toBe(2);
  });
});

describe("deleting", () => {
  it("removes the partial file of a paused surah with Delete all", () => {
    useQuranDownloadStore.setState({ resumeStates: { [downloadKey(REC.id, 5)]: RESUME } });
    store().deleteAll(REC);

    expect(quranAudioDownload.deleteSurahFile).toHaveBeenCalledWith(REC.id, 5, REC.fileFormat);
    expect(store().resumeStates).toEqual({});
  });

  it("discards a surah deleted while it downloads, saving nothing", async () => {
    store().downloadOne(REC, 2);
    await settle();
    store().deleteOne(REC, 2);
    const revision = store().revision;
    await finish(2, { done: true, resume: null });

    expect(store().downloading).toEqual([]);
    expect(store().downloaded).toEqual([]);
    expect(store().revision).toBe(revision);
    expect(quranAudioDownload.deleteSurahFile).toHaveBeenLastCalledWith(REC.id, 2, REC.fileFormat);
  });

  it("aborts a running surah of the voice Delete all removes", async () => {
    store().downloadOne(REC, 2);
    await settle();
    store().deleteAll(REC);
    await finish(2, { done: true, resume: null });

    expect(store().downloading).toEqual([]);
    expect(store().downloaded).toEqual([]);
  });
});

describe("a transfer that throws", () => {
  it("marks the surah failed and moves on to the next", async () => {
    jest.mocked(quranAudioDownload.downloadSurahFile).mockRejectedValueOnce(new Error("disk full"));
    store().downloadOne(REC, 1);
    store().downloadOne(REC, 2);
    await settle();

    expect(store().failed[downloadKey(REC.id, 1)]).toBe(true);
    expect(store().downloading).toEqual([downloadKey(REC.id, 2)]);
  });
});

describe("what persists", () => {
  it("keeps only the resume points across a relaunch", () => {
    const { partialize } = useQuranDownloadStore.persist.getOptions();
    useQuranDownloadStore.setState({
      queued: ["a:1"],
      failed: { "a:2": true },
      resumeStates: { "a:3": RESUME },
    });
    expect(partialize?.(store())).toEqual({ resumeStates: { "a:3": RESUME } });
  });
});

describe("a pause before the transfer starts", () => {
  it("counts the paused surah, so Download all ends", async () => {
    const manifest = holdManifest();
    store().downloadAll(REC, [1, 2]);
    await settle();
    store().pauseOne(REC, 1);
    manifest.release({ baseUrl: "https://cdn" });
    await settle();
    await finish(2, { done: true, resume: null });

    expect(started()).toEqual([2]);
    expect(store().batch).toEqual([]);
    expect(store().allActive).toBe(false);
  });

  it("does not mark the paused surah failed when the manifest then fails", async () => {
    const manifest = holdManifest();
    store().downloadOne(REC, 3);
    await settle();
    store().pauseOne(REC, 3);
    manifest.release(null);
    await settle();

    expect(store().failed).toEqual({});
    expect(store().downloading).toEqual([]);
  });

  it("waits for Wi-Fi again when the phone moves to mobile data meanwhile", async () => {
    const manifest = holdManifest();
    store().downloadOne(REC, 4, { waitForWifi: true });
    await settle();
    jest.mocked(getNetworkStateAsync).mockResolvedValue({ type: NetworkStateType.CELLULAR });
    networkListener?.({ type: NetworkStateType.CELLULAR });
    manifest.release({ baseUrl: "https://cdn" });
    await settle();

    expect(started()).toEqual([]);
    expect(store().queued).toEqual([downloadKey(REC.id, 4)]);
    expect(store().failed).toEqual({});
  });

  it("starts no second transfer when the surah is tapped again meanwhile", async () => {
    const manifest = holdManifest();
    store().downloadOne(REC, 2);
    await settle();
    store().pauseOne(REC, 2);
    store().downloadOne(REC, 2);
    manifest.release({ baseUrl: "https://cdn" });
    await settle();

    expect(started().filter((surah) => surah === 2).length).toBeLessThanOrEqual(1);
    expect(store().downloading).toEqual([]);
  });
});

describe("leaving no trace", () => {
  it("stops listening for Wi-Fi when the last held surah is paused", async () => {
    jest.mocked(getNetworkStateAsync).mockResolvedValue({ type: NetworkStateType.CELLULAR });
    store().downloadOne(REC, 4, { waitForWifi: true });
    await settle();
    const subscription = jest.mocked(addNetworkStateListener).mock.results[0]?.value;

    store().pauseOne(REC, 4);

    expect(subscription?.remove).toHaveBeenCalled();
  });

  it("keeps the displayed voice's saved list when another voice's surah is deleted", () => {
    useQuranDownloadStore.setState({ downloaded: [2, 5] });
    store().deleteOne(OTHER, 2);

    expect(store().downloaded).toEqual([2, 5]);
  });

  it("forgets a discarded surah's progress", () => {
    const k = downloadKey(REC.id, 6);
    useQuranDownloadStore.setState({ progress: { [k]: 0.4 }, resumeStates: { [k]: RESUME } });
    store().deleteOne(REC, 6);

    expect(store().progress[k]).toBeUndefined();
  });

  it("forgets the progress of every paused surah Delete all removes", () => {
    const k = downloadKey(REC.id, 7);
    useQuranDownloadStore.setState({ progress: { [k]: 0.4 }, resumeStates: { [k]: RESUME } });
    store().deleteAll(REC);

    expect(store().progress).toEqual({});
  });
});

describe("a surah started alone, then taken into Download all", () => {
  const k2 = downloadKey(REC.id, 2);
  const joinBatch = async () => {
    store().downloadOne(REC, 2);
    await settle();
    store().downloadAll(REC, [2]);
  };

  it("does not download again after Delete all", async () => {
    await joinBatch();
    store().deleteAll(REC);
    await finish(2, { done: false, resume: null });

    expect(started()).toEqual([2]);
    expect(store().queued).toEqual([]);
    expect(store().allActive).toBe(false);
  });

  it("does not download again after it is deleted", async () => {
    await joinBatch();
    store().deleteOne(REC, 2);
    await finish(2, { done: false, resume: null });

    expect(started()).toEqual([2]);
    expect(store().queued).toEqual([]);
    expect(store().allActive).toBe(false);
  });

  it("stays paused when it is paused", async () => {
    await joinBatch();
    store().pauseOne(REC, 2);
    await finish(2, { done: false, resume: RESUME });

    expect(started()).toEqual([2]);
    expect(store().queued).not.toContain(k2);
    expect(store().resumeStates[k2]).toEqual(RESUME);
  });
});

describe("a surah stopped by the reader as the phone moves to mobile data", () => {
  it("stays paused when paused before its transfer starts", async () => {
    const manifest = holdManifest();
    store().downloadOne(REC, 4, { waitForWifi: true });
    await settle();
    store().pauseOne(REC, 4);
    await toMobileData();
    manifest.release({ baseUrl: "https://cdn" });
    await settle();
    await returnWifi();

    expect(started()).toEqual([]);
    expect(store().queued).toEqual([]);
  });

  it("stays deleted when deleted before its transfer starts", async () => {
    const manifest = holdManifest();
    store().downloadOne(REC, 4, { waitForWifi: true });
    await settle();
    store().deleteOne(REC, 4);
    await toMobileData();
    manifest.release({ baseUrl: "https://cdn" });
    await settle();
    await returnWifi();

    expect(started()).toEqual([]);
    expect(store().queued).toEqual([]);
  });

  it("stays paused when paused while it transfers", async () => {
    store().downloadOne(REC, 4, { waitForWifi: true });
    await settle();
    store().pauseOne(REC, 4);
    await toMobileData();
    await finish(4, { done: false, resume: RESUME });
    await returnWifi();

    expect(started()).toEqual([4]);
    expect(store().queued).toEqual([]);
    expect(store().resumeStates[downloadKey(REC.id, 4)]).toEqual(RESUME);
  });

  it("is paused once when paused while the pause for mobile data settles", async () => {
    store().downloadOne(REC, 4, { waitForWifi: true });
    await settle();
    await toMobileData();
    store().pauseOne(REC, 4);
    await finish(4, { done: false, resume: RESUME });

    expect(quranAudioDownload.pauseSurahDownload).toHaveBeenCalledTimes(1);
    expect(store().queued).toEqual([]);
  });
});

describe("mobile data while the store looks", () => {
  const k4 = downloadKey(REC.id, 4);

  it("starts nothing when the phone moves to mobile data while the connection is read", async () => {
    network(NetworkStateType.CELLULAR);
    store().downloadOne(REC, 4, { waitForWifi: true });
    await settle();
    const reading = later<Awaited<ReturnType<typeof getNetworkStateAsync>>>();
    jest.mocked(getNetworkStateAsync).mockReturnValueOnce(reading.promise);
    networkListener?.({ type: NetworkStateType.WIFI });
    network(NetworkStateType.CELLULAR);
    networkListener?.({ type: NetworkStateType.CELLULAR });
    reading.release({ type: NetworkStateType.WIFI });
    await settle();

    expect(started()).toEqual([]);
    expect(store().queued).toEqual([k4]);
  });

  it("waits again when the transfer breaks before the move to mobile data is heard", async () => {
    store().downloadOne(REC, 4, { waitForWifi: true });
    await settle();
    network(NetworkStateType.CELLULAR);
    await finish(4, { done: false, resume: RESUME, failed: true });

    expect(store().failed).toEqual({});
    expect(store().queued).toEqual([k4]);
    expect(store().resumeStates[k4]).toEqual(RESUME);
  });

  it("marks a Wi-Fi-only transfer failed when it breaks on Wi-Fi", async () => {
    store().downloadOne(REC, 4, { waitForWifi: true });
    await settle();
    await finish(4, { done: false, resume: RESUME, failed: true });

    expect(store().failed[k4]).toBe(true);
    expect(store().queued).toEqual([]);
  });

  it("waits again, not failed, when the phone moves to mobile data and the manifest then fails", async () => {
    const manifest = holdManifest();
    store().downloadOne(REC, 4, { waitForWifi: true });
    await settle();
    await toMobileData();
    manifest.release(null);
    await settle();

    expect(store().failed).toEqual({});
    expect(store().queued).toEqual([k4]);
  });
});

describe("Download all over a surah pausing for Wi-Fi", () => {
  it("takes the surah on mobile data when the reader allows it, and finishes", async () => {
    store().downloadOne(REC, 4, { waitForWifi: true });
    await settle();
    await toMobileData();
    store().downloadAll(REC, [4, 5], { waitForWifi: false });
    await finish(4, { done: false, resume: RESUME });

    expect(store().wifiOnly).toEqual({});
    expect(store().queued).toEqual([downloadKey(REC.id, 4)]);

    await finish(5, { done: true, resume: null });
    expect(started()).toEqual([4, 5, 4]);
    await finish(4, { done: true, resume: null });

    expect(store().allDone).toBe(2);
    expect(store().allActive).toBe(false);
  });
});

describe("a stop while a broken transfer settles", () => {
  const k4 = downloadKey(REC.id, 4);
  // The transfer has returned; the store is reading the connection.
  const breakWhileReading = async () => {
    store().downloadOne(REC, 4, { waitForWifi: true });
    await settle();
    const reading = later<Awaited<ReturnType<typeof getNetworkStateAsync>>>();
    jest.mocked(getNetworkStateAsync).mockReturnValueOnce(reading.promise);
    jest.mocked(quranAudioDownload.pauseSurahDownload).mockReturnValueOnce(false);
    await finish(4, { done: false, resume: RESUME, failed: true });
    return reading;
  };

  it("keeps the partial when the move to mobile data is heard meanwhile", async () => {
    const reading = await breakWhileReading();
    network(NetworkStateType.CELLULAR);
    networkListener?.({ type: NetworkStateType.CELLULAR });
    reading.release({ type: NetworkStateType.CELLULAR });
    await settle();

    expect(store().resumeStates[k4]).toEqual(RESUME);
    expect(quranAudioDownload.deleteSurahFile).not.toHaveBeenCalled();
    expect(store().queued).toEqual([k4]);
  });

  it("keeps the partial when the reader pauses meanwhile", async () => {
    const reading = await breakWhileReading();
    store().pauseOne(REC, 4);
    reading.release({ type: NetworkStateType.CELLULAR });
    await settle();

    expect(store().resumeStates[k4]).toEqual(RESUME);
    expect(quranAudioDownload.deleteSurahFile).not.toHaveBeenCalled();
    expect(store().queued).toEqual([]);
    expect(store().failed[k4]).toBeUndefined();
  });
});

describe("Download all over a surah pausing for Wi-Fi, when the manifest fails", () => {
  it("takes the surah on mobile data when the reader allows it", async () => {
    const manifest = holdManifest();
    store().downloadOne(REC, 4, { waitForWifi: true });
    await settle();
    await toMobileData();
    store().downloadAll(REC, [4, 5], { waitForWifi: false });
    jest.mocked(QuranManifestService.fetchManifest).mockResolvedValue({
      baseUrl: "https://cdn",
    } as Awaited<ReturnType<typeof QuranManifestService.fetchManifest>>);
    manifest.release(null);
    await settle();

    expect(store().wifiOnly).toEqual({});
    expect(started()).toEqual([5]);
    await finish(5, { done: true, resume: null });
    expect(started()).toEqual([5, 4]);
    await finish(4, { done: true, resume: null });
    expect(store().allActive).toBe(false);
  });
});

describe.each(NETWORK_TYPE_RULES)("a Wi-Fi-only surah on $type", (rule) => {
  it(`${rule.wifiOnlyMayRun ? "starts" : "keeps waiting"}`, async () => {
    network(NetworkStateType.CELLULAR);
    store().downloadOne(REC, 4, { waitForWifi: true });
    await settle();
    network(rule.type);
    networkListener?.({ type: rule.type as string });
    await settle();

    expect(started()).toEqual(rule.wifiOnlyMayRun ? [4] : []);
  });

  it(`${rule.wifiOnlyMayRun ? "keeps running" : "pauses"} when the phone moves to it`, async () => {
    store().downloadOne(REC, 4, { waitForWifi: true });
    await settle();
    network(rule.type);
    networkListener?.({ type: rule.type as string });
    await settle();

    expect(jest.mocked(quranAudioDownload.pauseSurahDownload).mock.calls.length).toBe(
      rule.wifiOnlyMayRun ? 0 : 1
    );
  });
});

describe("a stop while a finished file is moved into place", () => {
  // The transfer has ended and left the service's tasks; the file is being moved.
  const finishWhileMoving = async () => {
    const move = later<Result>();
    jest
      .mocked(quranAudioDownload.downloadSurahFile)
      .mockImplementationOnce(async (_rec, _surah, _base, { onTransferEnd }) => {
        onTransferEnd?.();
        return move.promise;
      });
    store().downloadOne(REC, 4, { waitForWifi: true });
    await settle();
    jest.mocked(quranAudioDownload.pauseSurahDownload).mockReturnValueOnce(false);
    return move;
  };

  it("keeps the file when the move to mobile data is heard meanwhile", async () => {
    const move = await finishWhileMoving();
    await toMobileData();
    move.release({ done: true, resume: null });
    await settle();

    expect(store().downloaded).toEqual([4]);
    expect(quranAudioDownload.deleteSurahFile).not.toHaveBeenCalled();
    expect(store().queued).toEqual([]);
  });

  it("keeps the file when the reader pauses meanwhile", async () => {
    const move = await finishWhileMoving();
    store().pauseOne(REC, 4);
    move.release({ done: true, resume: null });
    await settle();

    expect(store().downloaded).toEqual([4]);
    expect(quranAudioDownload.deleteSurahFile).not.toHaveBeenCalled();
  });

  it("removes the file when the reader deletes it meanwhile", async () => {
    const move = await finishWhileMoving();
    store().deleteOne(REC, 4);
    move.release({ done: true, resume: null });
    await settle();

    expect(store().downloaded).toEqual([]);
    expect(quranAudioDownload.deleteSurahFile).toHaveBeenCalledWith(REC.id, 4, REC.fileFormat);
  });
});

describe.each(NETWORK_TYPE_RULES)(
  "a Wi-Fi-only surah queued behind a transfer on $type",
  (rule) => {
    const k5 = downloadKey(REC.id, 5);

    it(`${rule.wifiOnlyMayRun ? "waits its turn" : "waits for Wi-Fi"} when queued there`, async () => {
      network(rule.type);
      store().downloadOne(REC, 4, { waitForWifi: false });
      await settle();
      store().downloadOne(REC, 5, { waitForWifi: true });
      await settle();

      expect(heldForWifi(store(), k5)).toBe(!rule.wifiOnlyMayRun);
    });

    it(`${rule.wifiOnlyMayRun ? "waits its turn" : "waits for Wi-Fi"} once the phone moves there`, async () => {
      // Start from the opposite answer, so the listener must change it.
      const before = rule.wifiOnlyMayRun ? NetworkStateType.CELLULAR : NetworkStateType.WIFI;
      network(before);
      store().downloadOne(REC, 4, { waitForWifi: false });
      await settle();
      store().downloadOne(REC, 5, { waitForWifi: true });
      await settle();
      expect(heldForWifi(store(), k5)).toBe(rule.wifiOnlyMayRun);

      network(rule.type);
      networkListener?.({ type: rule.type as string });
      await settle();

      expect(heldForWifi(store(), k5)).toBe(!rule.wifiOnlyMayRun);
    });
  }
);

describe("a Wi-Fi-only surah before the connection is read", () => {
  const k5 = downloadKey(REC.id, 5);

  const queueBehindATransfer = async () => {
    const reading = later<Awaited<ReturnType<typeof getNetworkStateAsync>>>();
    store().downloadOne(REC, 4, { waitForWifi: false });
    await settle();
    jest.mocked(getNetworkStateAsync).mockReturnValueOnce(reading.promise);
    store().downloadOne(REC, 5, { waitForWifi: true });
    await settle();
    return reading;
  };

  it("waits for Wi-Fi until the read says otherwise", async () => {
    const reading = await queueBehindATransfer();
    expect(heldForWifi(store(), k5)).toBe(true);

    reading.release({ type: NetworkStateType.WIFI });
    await settle();

    expect(heldForWifi(store(), k5)).toBe(false);
  });

  it("waits for Wi-Fi again once the store stops listening", async () => {
    store().downloadOne(REC, 6, { waitForWifi: true });
    await settle();
    store().pauseOne(REC, 6);
    await settle();

    await queueBehindATransfer();

    expect(heldForWifi(store(), k5)).toBe(true);
  });

  it("ignores a read that ends after the store stops listening", async () => {
    const reading = await queueBehindATransfer();
    store().pauseOne(REC, 5);
    reading.release({ type: NetworkStateType.WIFI });
    await settle();

    const next = later<Awaited<ReturnType<typeof getNetworkStateAsync>>>();
    jest.mocked(getNetworkStateAsync).mockReturnValueOnce(next.promise);
    store().downloadOne(REC, 6, { waitForWifi: true });
    await settle();

    expect(heldForWifi(store(), downloadKey(REC.id, 6))).toBe(true);
  });

  it("ignores a read begun for a listener the store has since replaced", async () => {
    const reading = await queueBehindATransfer();
    store().pauseOne(REC, 5);
    const next = later<Awaited<ReturnType<typeof getNetworkStateAsync>>>();
    jest.mocked(getNetworkStateAsync).mockReturnValueOnce(next.promise);
    store().downloadOne(REC, 6, { waitForWifi: true });
    await settle();

    reading.release({ type: NetworkStateType.WIFI });
    await settle();

    expect(heldForWifi(store(), downloadKey(REC.id, 6))).toBe(true);
  });

  it("keeps a change heard while the connection is read", async () => {
    const reading = await queueBehindATransfer();
    network(NetworkStateType.CELLULAR);
    networkListener?.({ type: NetworkStateType.CELLULAR });
    reading.release({ type: NetworkStateType.WIFI });
    await settle();

    expect(heldForWifi(store(), k5)).toBe(true);
  });
});

describe("a surah allowed on mobile data", () => {
  it("never waits for Wi-Fi", async () => {
    network(NetworkStateType.CELLULAR);
    store().downloadOne(REC, 4, { waitForWifi: false });
    store().downloadOne(REC, 6, { waitForWifi: true });
    store().downloadOne(REC, 5, { waitForWifi: false });
    await settle();

    expect(heldForWifi(store(), downloadKey(REC.id, 6))).toBe(true);
    expect(heldForWifi(store(), downloadKey(REC.id, 5))).toBe(false);
  });
});

describe.each(NETWORK_TYPE_RULES)("a surah started on $type", (rule) => {
  it("may use mobile data when the reader chose Download now", async () => {
    network(rule.type);
    store().downloadOne(REC, 4, { waitForWifi: false });
    await settle();

    expect(cellularAllowed()).toEqual([true]);
    // Nothing is held to Wi-Fi, so nothing watches the connection.
    expect(networkListener).toBeNull();
    expect(foregroundListener).toBeNull();
  });

  it(`${rule.wifiOnlyMayRun ? "stays off mobile data" : "does not start"} when held to Wi-Fi`, async () => {
    network(rule.type);
    store().downloadOne(REC, 4, { waitForWifi: true });
    await settle();

    expect(cellularAllowed()).toEqual(rule.wifiOnlyMayRun ? [false] : []);
  });
});

describe.each(NETWORK_TYPE_RULES)("a Wi-Fi-only transfer when the app returns on $type", (rule) => {
  const k4 = downloadKey(REC.id, 4);

  it(`${rule.wifiOnlyMayRun ? "keeps running" : "waits for Wi-Fi again"}`, async () => {
    store().downloadOne(REC, 4, { waitForWifi: true });
    await settle();
    network(rule.type);
    expect(foregroundListener).not.toBeNull();
    foregroundListener?.();
    await settle();

    expect(jest.mocked(quranAudioDownload.pauseSurahDownload).mock.calls).toEqual(
      rule.wifiOnlyMayRun ? [] : [[REC.id, 4]]
    );
    expect(heldForWifi(store(), k4)).toBe(!rule.wifiOnlyMayRun);
  });

  // The network listener is asleep while the app is away; only the return
  // can start a surah held for Wi-Fi.
  it(`${rule.wifiOnlyMayRun ? "starts" : "keeps holding"} one queued for Wi-Fi`, async () => {
    network(NetworkStateType.CELLULAR);
    store().downloadOne(REC, 4, { waitForWifi: true });
    await settle();
    expect(started()).toEqual([]);

    network(rule.type);
    expect(foregroundListener).not.toBeNull();
    foregroundListener?.();
    await settle();

    expect(started()).toEqual(rule.wifiOnlyMayRun ? [4] : []);
  });
});

describe("a Wi-Fi-only transfer the system held while the app was away", () => {
  const k4 = downloadKey(REC.id, 4);

  it("shows it waiting for Wi-Fi with its progress kept", async () => {
    store().downloadOne(REC, 4, { waitForWifi: true });
    await settle();
    jest.mocked(quranAudioDownload.downloadSurahFile).mock.calls[0][3].onProgress?.(0.4);
    network(NetworkStateType.CELLULAR);
    expect(foregroundListener).not.toBeNull();
    foregroundListener?.();
    await settle();
    await finish(4, { done: false, resume: RESUME });

    expect(store().downloading).toEqual([]);
    expect(store().queued).toEqual([k4]);
    expect(store().progress[k4]).toBe(0.4);
    expect(heldForWifi(store(), k4)).toBe(true);
  });

  it("goes by a change heard while the connection is read on return", async () => {
    store().downloadOne(REC, 4, { waitForWifi: true });
    await settle();
    const reading = later<Awaited<ReturnType<typeof getNetworkStateAsync>>>();
    jest.mocked(getNetworkStateAsync).mockReturnValueOnce(reading.promise);
    expect(foregroundListener).not.toBeNull();
    foregroundListener?.();
    networkListener?.({ type: NetworkStateType.WIFI });
    reading.release({ type: NetworkStateType.CELLULAR });
    await settle();

    expect(quranAudioDownload.pauseSurahDownload).not.toHaveBeenCalled();
    expect(store().downloading).toEqual([k4]);
  });

  it("stops watching for the return once no Wi-Fi-only surah is left", async () => {
    store().downloadOne(REC, 4, { waitForWifi: true });
    await settle();
    store().pauseOne(REC, 4);
    await finish(4, { done: false, resume: RESUME });

    expect(foregroundListener).toBeNull();
  });
});
