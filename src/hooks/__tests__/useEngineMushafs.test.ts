import { act, renderHook } from "@testing-library/react-native";

import { DownloadStatus } from "@/enums/quran";
import { EngineMushaf } from "@/enums/quranReader";
import { useEngineData } from "@/hooks/useEngineData";
import { useEngineMushafs } from "@/hooks/useEngineMushafs";
import { EngineData } from "@/services/quran-engine/engineData";
import { useQuranReaderStore } from "@/stores/quranReader";
import {
  captureAppState,
  emitAppState,
  restoreAppState,
  setAppState,
} from "@/test-helpers/appStateMock";
import { mockEngineHarness } from "@/test-helpers/engineIoMemory";
import { resetOffline, setOffline } from "@/test-helpers/offlineMock";

const mockPhone = mockEngineHarness();

jest.mock("@/utils/appLogger", () => ({
  AppLogger: {
    event: jest.fn(),
    create: () => ({ d: jest.fn(), i: jest.fn(), w: jest.fn(), e: jest.fn() }),
  },
}));
jest.mock("@/services/quran-engine/engineIo", () => ({ expoEngineIo: {} }));
jest.mock("@/services/quran-engine/engineManifest", () => ({
  ...jest.requireActual("@/services/quran-engine/engineManifest"),
  getEngineSource: async () => (mockLookup.fails ? null : mockPhone.source()),
}));
jest.mock("@/services/quran-engine/engineData", () => {
  const actual = jest.requireActual("@/services/quran-engine/engineData");
  // Each call reaches the service of the phone the test set up.
  const EngineData = new Proxy(
    {},
    {
      get: (_target, key) => {
        const service = mockPhone.service(actual.createEngineData, actual.READER_CHOICE);
        return (service as unknown as Record<string | symbol, unknown>)[key];
      },
    }
  );
  return { ...actual, EngineData };
});
jest.mock("@/hooks/useSpendsMobileData", () => ({
  useSpendsMobileData: () => mockPhone.useMobileData(),
}));
// A source lookup that fails, as with no network.
const mockLookup = { fails: false };
jest.mock("@/hooks/useIsOffline", () => jest.requireActual("@/test-helpers/offlineMock"));

const { MADINAH_1441, MADINAH_1405 } = EngineMushaf;
const { COMPLETE, DOWNLOADING, IDLE, PAUSED } = DownloadStatus;
const settle = () => act(async () => new Promise((done) => setTimeout(done, 0)));
const chosen = () => useQuranReaderStore.getState().mushaf;
const statusOf = (mushaf: EngineMushaf) => EngineData.of(mushaf).snapshot().status;

// The reader and the settings at once, as on a phone.
const open = async () => {
  await renderHook(() => useEngineData());
  const settings = await renderHook(() => useEngineMushafs());
  await settle();
  return settings.result;
};

beforeEach(async () => {
  mockPhone.reset();
  mockLookup.fails = false;
  resetOffline();
  captureAppState();
  setAppState("active");
  await act(async () => useQuranReaderStore.getState().setMushaf(MADINAH_1441));
});

afterEach(restoreAppState);

describe("useEngineMushafs", () => {
  it("offers one mushaf until the other is published", async () => {
    expect((await open()).current.mushafs.map((m) => m.mushaf)).toEqual([MADINAH_1441]);
  });

  it("offers both with the size of each, and downloads the chosen one alone", async () => {
    mockPhone.publish1405();
    const { mushafs } = (await open()).current;
    expect(mushafs).toMatchObject([
      { mushaf: MADINAH_1441, chosen: true, state: { status: COMPLETE } },
      { mushaf: MADINAH_1405, chosen: false, state: { status: IDLE } },
    ]);
    expect(mushafs[1].sizeBytes).toBeGreaterThan(0);
    expect(mockPhone.calls().download).toBe(1);
  });

  it("offers the other mushaf once the phone is back online", async () => {
    mockPhone.publish1405();
    mockLookup.fails = true;
    await setOffline(true);
    const view = await renderHook(() => useEngineMushafs());
    await settle();
    expect(view.result.current.mushafs.map((m) => m.mushaf)).toEqual([MADINAH_1441]);
    mockLookup.fails = false;
    await setOffline(false);
    await settle();
    expect(view.result.current.mushafs.map((m) => m.mushaf)).toEqual([MADINAH_1441, MADINAH_1405]);
  });

  it("counts the ornaments in a download again once the last mushaf is deleted", async () => {
    mockPhone.publishOrnaments("v0.9.0");
    const view = await renderHook(() => useEngineMushafs());
    await settle();
    const withOrnaments = view.result.current.mushafs[0].sizeBytes;
    await act(async () => view.result.current.choose(MADINAH_1441));
    await settle();
    await act(async () => EngineData.fetchOrnaments());
    await settle();
    expect(view.result.current.mushafs[0].sizeBytes).toBeLessThan(withOrnaments!);
    await act(async () => view.result.current.remove(MADINAH_1441));
    await settle();
    expect(view.result.current.mushafs[0].sizeBytes).toBe(withOrnaments);
  });

  it("downloads a chosen mushaf and keeps the other on the page until it is whole", async () => {
    mockPhone.publish1405();
    const view = await open();
    mockPhone.behaviour().holdNextDownload = true;
    await act(async () => view.current.choose(MADINAH_1405));
    await settle();
    expect(chosen()).toBe(MADINAH_1405);
    expect(statusOf(MADINAH_1405)).toBe(DOWNLOADING);
    expect(EngineData.snapshot().mushaf).toBe(MADINAH_1441);

    await act(async () => view.current.pause());
    await settle();
    expect(statusOf(MADINAH_1405)).toBe(PAUSED);

    await act(async () => view.current.choose(MADINAH_1405));
    await settle();
    expect(EngineData.snapshot()).toMatchObject({ mushaf: MADINAH_1405, status: COMPLETE });
  });

  it("starts a chosen mushaf on mobile data, for the reader tapped its size", async () => {
    mockPhone.publish1405();
    const view = await open();
    await act(async () => mockPhone.setMobileData(true));
    await act(async () => view.current.choose(MADINAH_1405));
    await settle();
    expect(statusOf(MADINAH_1405)).toBe(COMPLETE);
  });

  it("goes back to a saved mushaf with no download", async () => {
    mockPhone.publish1405();
    const view = await open();
    await act(async () => view.current.choose(MADINAH_1405));
    await settle();
    await act(async () => view.current.choose(MADINAH_1441));
    await settle();
    expect(EngineData.snapshot().mushaf).toBe(MADINAH_1441);
    expect(mockPhone.calls().download).toBe(2);
  });

  it("deletes the mushaf in use and reads on in the other", async () => {
    mockPhone.publish1405();
    const view = await open();
    await act(async () => view.current.choose(MADINAH_1405));
    await settle();
    await act(async () => view.current.remove(MADINAH_1405));
    await settle();
    expect(chosen()).toBe(MADINAH_1441);
    expect(statusOf(MADINAH_1405)).toBe(IDLE);
    expect(EngineData.snapshot()).toMatchObject({ mushaf: MADINAH_1441, status: COMPLETE });
    expect(mockPhone.calls().download).toBe(2);
  });

  it("deletes the mushaf not in use and keeps the choice", async () => {
    mockPhone.publish1405();
    const view = await open();
    await act(async () => view.current.choose(MADINAH_1405));
    await settle();
    await act(async () => view.current.remove(MADINAH_1441));
    await settle();
    expect(chosen()).toBe(MADINAH_1405);
    expect(statusOf(MADINAH_1441)).toBe(IDLE);
    expect(EngineData.snapshot()).toMatchObject({ mushaf: MADINAH_1405, status: COMPLETE });
  });

  it("carries the chosen download on by itself after the app was in the back", async () => {
    mockPhone.publish1405();
    const view = await open();
    mockPhone.behaviour().holdNextDownload = true;
    await act(async () => view.current.choose(MADINAH_1405));
    await settle();
    await act(async () => emitAppState("background"));
    await settle();
    expect(statusOf(MADINAH_1405)).toBe(PAUSED);
    await act(async () => emitAppState("active"));
    await settle();
    expect(statusOf(MADINAH_1405)).toBe(COMPLETE);
  });
});
