import { act, renderHook } from "@testing-library/react-native";

import { DownloadStatus } from "@/enums/quran";
import { useEngineData } from "@/hooks/useEngineData";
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

jest.mock("@/utils/appLogger", () => ({
  AppLogger: { create: () => ({ d: jest.fn(), i: jest.fn(), w: jest.fn(), e: jest.fn() }) },
}));
jest.mock("@/services/quran-engine/engineIo", () => ({ expoEngineIo: {} }));
jest.mock("@/services/quran-engine/engineManifest", () => ({
  getEngineSource: () => mockPhone.source(),
}));
jest.mock("@/services/quran-engine/engineData", () => {
  const actual = jest.requireActual("@/services/quran-engine/engineData");
  // Each call reaches the service of the phone the test set up.
  const EngineData = new Proxy(
    {},
    {
      get: (_target, key) => {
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
  captureAppState();
  setAppState("active");
});

afterEach(() => {
  restoreAppState();
  jest.restoreAllMocks();
});

describe("useEngineData", () => {
  it("starts by itself on Wi-Fi", async () => {
    await mountTwo();
    expect(mockPhone.calls().download).toBe(1);
    expect(EngineData.snapshot().status).toBe(DownloadStatus.COMPLETE);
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
