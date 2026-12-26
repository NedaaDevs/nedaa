import { act, renderHook } from "@testing-library/react-native";

import { DownloadStatus } from "@/enums/quran";
import { ENGINE_CHECK_WAIT_MS, useEngineData, useEngineInstall } from "@/hooks/useEngineData";
import { EngineData } from "@/services/quran-engine/engineData";
import { EngineUpdate } from "@/services/quran-engine/engineDataPlan";
import {
  captureAppState,
  emitAppState,
  restoreAppState,
  setAppState,
} from "@/test-helpers/appStateMock";
import { mockEngineHarness } from "@/test-helpers/engineIoMemory";

// One shared phone: a memory file system, and a network the test moves.
const mockPhone = mockEngineHarness();
// A status check a test answers itself, in place of the phone's.
let mockStatus: (() => Promise<unknown>) | null = null;

jest.mock("@/utils/appLogger", () => ({
  AppLogger: { create: () => ({ d: jest.fn(), i: jest.fn(), w: jest.fn(), e: jest.fn() }) },
}));
jest.mock("@/services/quran-engine/engineIo", () => ({ expoEngineIo: {} }));
jest.mock("@/services/quran-engine/engineManifest", () => ({
  ...jest.requireActual("@/services/quran-engine/engineManifest"),
  getEngineSource: () => mockPhone.source(),
}));
jest.mock("@/services/quran-engine/engineData", () => {
  const actual = jest.requireActual("@/services/quran-engine/engineData");
  // Each call reaches the service of the phone the test set up.
  const EngineData = new Proxy(
    {},
    {
      get: (_target, key) => {
        if (key === "status" && mockStatus) return mockStatus;
        const service = mockPhone.service(actual.createEngineData);
        const value = (service as unknown as Record<string | symbol, unknown>)[key];
        return typeof value === "function" ? (value as () => unknown).bind(service) : value;
      },
    }
  );
  return { ...actual, EngineData };
});
jest.mock("@/hooks/useSpendsMobileData", () => ({
  useSpendsMobileData: () => mockPhone.useMobileData(),
}));
jest.mock("@/hooks/useIsOffline", () => ({ useIsOffline: () => false }));

const settle = () => act(async () => new Promise((done) => setTimeout(done, 0)));

// The reader and the settings row both read the data at once.
const mountTwo = async () => {
  const reader = await renderHook(() => useEngineData());
  const settings = await renderHook(() => useEngineData());
  await settle();
  return { reader, settings };
};

beforeEach(() => {
  mockPhone.reset();
  mockStatus = null;
  captureAppState();
  setAppState("active");
});

afterEach(() => {
  restoreAppState();
  jest.restoreAllMocks();
});

describe("useEngineInstall", () => {
  it("tells the pages' size and that they are missing, and starts no download", async () => {
    const page = await renderHook(() => useEngineInstall());
    await settle();
    expect(page.result.current).toMatchObject({
      answered: true,
      state: { status: DownloadStatus.IDLE },
    });
    expect(page.result.current.sizeBytes).toBeGreaterThan(0);
    expect(mockPhone.calls().download).toBe(0);
  });

  it("gives no answer after a check that failed", async () => {
    mockStatus = () => Promise.reject(new Error("no disk"));
    const page = await renderHook(() => useEngineInstall());
    await settle();
    expect(page.result.current).toMatchObject({ answered: false, settled: true });
  });
});

describe("useEngineData", () => {
  it("is settled once the install check answers", async () => {
    let answer: () => void = () => {};
    mockStatus = () => new Promise<void>((resolve) => (answer = resolve));
    const reader = await renderHook(() => useEngineData());
    expect(reader.result.current.settled).toBe(false);
    await act(async () => answer());
    expect(reader.result.current.settled).toBe(true);
  });

  // Neither starts a download: only a check that answered does.
  it("is settled by a failed install check, and starts nothing", async () => {
    mockStatus = () => Promise.reject(new Error("no disk"));
    const reader = await renderHook(() => useEngineData());
    await settle();
    expect(reader.result.current.settled).toBe(true);
    expect(mockPhone.calls().download).toBe(0);
  });

  it("is settled after a wait when the install check never answers", async () => {
    jest.useFakeTimers();
    try {
      mockStatus = () => new Promise(() => {});
      const reader = await renderHook(() => useEngineData());
      await act(() => jest.advanceTimersByTime(ENGINE_CHECK_WAIT_MS - 1));
      expect(reader.result.current.settled).toBe(false);
      await act(() => jest.advanceTimersByTime(1));
      expect(reader.result.current.settled).toBe(true);
      expect(mockPhone.calls().download).toBe(0);
    } finally {
      jest.useRealTimers();
    }
  });

  it("starts by itself on Wi-Fi", async () => {
    await mountTwo();
    expect(mockPhone.calls().download).toBe(1);
    expect(EngineData.snapshot().status).toBe(DownloadStatus.COMPLETE);
  });

  it("fetches the ornaments beside installed pages, on mobile data too", async () => {
    mockPhone.publishOrnaments("v0.9.0");
    await act(async () => mockPhone.setMobileData(true));
    const { reader } = await mountTwo();
    expect(mockPhone.calls()).toMatchObject({ download: 0, ornaments: 0 });

    await act(async () => reader.result.current.download());
    await settle();
    expect(mockPhone.calls()).toMatchObject({ download: 1, ornaments: 1 });
    expect(EngineData.ornamentsUri()).not.toBe("");
  });

  it("counts the ornaments in the size of the download", async () => {
    const pages = await renderHook(() => useEngineInstall());
    await settle();
    mockPhone.publishOrnaments("v0.9.0");
    const both = await renderHook(() => useEngineInstall());
    await settle();
    expect(both.result.current.sizeBytes).toBeGreaterThan(pages.result.current.sizeBytes ?? 0);
  });

  it("waits for a tap on mobile data", async () => {
    await act(async () => mockPhone.setMobileData(true));
    const { reader } = await mountTwo();
    expect(mockPhone.calls().download).toBe(0);

    await act(async () => reader.result.current.download());
    await settle();
    expect(EngineData.snapshot().status).toBe(DownloadStatus.COMPLETE);
  });

  it("keeps a pause made in settings while the reader is open", async () => {
    mockPhone.behaviour().holdNextDownload = true;
    const { settings } = await mountTwo();
    expect(EngineData.snapshot().status).toBe(DownloadStatus.DOWNLOADING);

    await act(async () => settings.result.current.pause());
    await settle();
    expect(EngineData.snapshot().status).toBe(DownloadStatus.PAUSED);
    expect(mockPhone.calls().download).toBe(1);
  });

  it("keeps a delete made in settings while the reader is open", async () => {
    const { settings } = await mountTwo();
    await act(async () => settings.result.current.remove());
    await settle();
    expect(EngineData.snapshot().status).toBe(DownloadStatus.IDLE);
    expect(mockPhone.calls().download).toBe(1);
  });

  it("stops a download it started when the phone moves to mobile data, and resumes on Wi-Fi", async () => {
    mockPhone.behaviour().holdNextDownload = true;
    await mountTwo();
    await act(async () => mockPhone.setMobileData(true));
    await settle();
    expect(EngineData.snapshot().status).toBe(DownloadStatus.PAUSED);

    await act(async () => mockPhone.setMobileData(false));
    await settle();
    expect(mockPhone.calls().resumedFrom).toEqual([null, "resume-token"]);
    expect(EngineData.snapshot().status).toBe(DownloadStatus.COMPLETE);
  });

  it("keeps a download the reader started on mobile data", async () => {
    await act(async () => mockPhone.setMobileData(true));
    mockPhone.behaviour().holdNextDownload = true;
    const { reader } = await mountTwo();
    await act(async () => reader.result.current.download());
    await settle();
    expect(EngineData.snapshot().status).toBe(DownloadStatus.DOWNLOADING);
  });

  it("saves its place when the app goes to the background, and resumes in front", async () => {
    mockPhone.behaviour().holdNextDownload = true;
    await mountTwo();
    await act(async () => emitAppState("background"));
    await settle();
    expect(EngineData.snapshot().status).toBe(DownloadStatus.PAUSED);

    await act(async () => emitAppState("active"));
    await settle();
    expect(mockPhone.calls().resumedFrom).toEqual([null, "resume-token"]);
  });

  // Installs v0.7.0 on Wi-Fi and closes the reader.
  const installThenClose = async () => {
    const { reader, settings } = await mountTwo();
    await reader.unmount();
    await settings.unmount();
  };

  it("updates installed data by itself on Wi-Fi", async () => {
    await installThenClose();
    mockPhone.publish("v0.8.0");
    await mountTwo();
    expect(mockPhone.calls().download).toBe(2);
    expect(EngineData.snapshot()).toMatchObject({
      status: DownloadStatus.COMPLETE,
      dataVersion: "v0.8.0",
      update: EngineUpdate.NONE,
    });
  });

  it("holds an update on mobile data, with the installed pages in use", async () => {
    await installThenClose();
    await act(async () => mockPhone.setMobileData(true));
    mockPhone.publish("v0.8.0");
    await mountTwo();
    expect(mockPhone.calls().download).toBe(1);
    expect(EngineData.snapshot()).toMatchObject({
      status: DownloadStatus.COMPLETE,
      dataVersion: "v0.7.0",
      update: EngineUpdate.WAITING,
    });

    await act(async () => mockPhone.setMobileData(false));
    await settle();
    expect(EngineData.snapshot().dataVersion).toBe("v0.8.0");
  });

  it("stops an update when the phone moves to mobile data", async () => {
    await installThenClose();
    mockPhone.publish("v0.8.0");
    mockPhone.behaviour().holdNextDownload = true;
    await mountTwo();
    expect(EngineData.snapshot().update).toBe(EngineUpdate.RUNNING);

    await act(async () => mockPhone.setMobileData(true));
    await settle();
    expect(EngineData.snapshot()).toMatchObject({
      status: DownloadStatus.COMPLETE,
      dataVersion: "v0.7.0",
      update: EngineUpdate.WAITING,
    });
  });
});
