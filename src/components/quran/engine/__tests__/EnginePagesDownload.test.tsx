// The pages chosen in onboarding download wherever the person goes in the
// app, by the rule the Quran screen's own download follows.
import { act } from "@testing-library/react-native";

import { EnginePagesDownload } from "@/components/quran/engine/EnginePagesDownload";
import { DownloadStatus } from "@/enums/quran";
import { EngineData, type EngineDataService } from "@/services/quran-engine/engineData";
import { useQuranReaderStore } from "@/stores/quranReader";
import {
  captureAppState,
  emitAppState,
  restoreAppState,
  setAppState,
} from "@/test-helpers/appStateMock";
import { makeEngineIo, mockEngineHarness, zipOf } from "@/test-helpers/engineIoMemory";
import { renderWithTheme } from "@/test-helpers/theme";

const mockPhone = mockEngineHarness();
// The service a new launch builds over the phone a kill left behind.
let mockRelaunched: EngineDataService | null = null;
jest.mock("@/utils/appLogger", () => ({
  AppLogger: {
    create: () => ({ d: jest.fn(), i: jest.fn(), w: jest.fn(), e: jest.fn() }),
    registerReportSection: jest.fn(),
  },
}));
jest.mock("@/services/quran-engine/engineIo", () => ({ expoEngineIo: {} }));
jest.mock("@/services/quran-engine/engineManifest", () => ({
  ...jest.requireActual("@/services/quran-engine/engineManifest"),
  getEngineSource: () => mockPhone.source(),
}));
jest.mock("@/services/quran-engine/engineData", () => {
  const actual = jest.requireActual("@/services/quran-engine/engineData");
  const EngineData = new Proxy(
    {},
    {
      get: (_target, key) => {
        const service = mockRelaunched ?? mockPhone.service(actual.createEngineData);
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
const mount = async () => {
  const view = await renderWithTheme(<EnginePagesDownload />);
  await settle();
  return view;
};
const status = () => EngineData.snapshot().status;
const due = () => useQuranReaderStore.getState().enginePagesDue;
const chooseNew = async () => {
  await act(() => useQuranReaderStore.setState({ engineEnabled: true, enginePagesDue: true }));
  await settle();
};

beforeEach(() => {
  mockPhone.reset();
  mockRelaunched = null;
  captureAppState();
  setAppState("active");
  useQuranReaderStore.setState(useQuranReaderStore.getInitialState());
});
afterEach(() => {
  restoreAppState();
  jest.restoreAllMocks();
});

it("downloads nothing while no pages were asked for", async () => {
  await mount();

  expect(mockPhone.calls().download).toBe(0);
});

it("downloads at once on Wi-Fi, then is owed nothing", async () => {
  await mount();
  await chooseNew();

  expect(status()).toBe(DownloadStatus.COMPLETE);
  expect(mockPhone.calls().download).toBe(1);
  expect(due()).toBe(false);
});

it("waits on mobile data, and starts once on Wi-Fi", async () => {
  mockPhone.setMobileData(true);
  await mount();
  await chooseNew();
  expect(mockPhone.calls().download).toBe(0);
  expect(due()).toBe(true);

  await act(() => mockPhone.setMobileData(false));
  await settle();

  expect(status()).toBe(DownloadStatus.COMPLETE);
});

it("stops when the phone moves to mobile data, and carries on from there on Wi-Fi", async () => {
  mockPhone.behaviour().holdNextDownload = true;
  await mount();
  await chooseNew();
  expect(status()).toBe(DownloadStatus.DOWNLOADING);

  await act(() => mockPhone.setMobileData(true));
  await settle();
  expect(status()).toBe(DownloadStatus.PAUSED);

  await act(() => mockPhone.setMobileData(false));
  await settle();
  expect(status()).toBe(DownloadStatus.COMPLETE);
  expect(mockPhone.calls().resumedFrom).toContain("resume-token");
});

it("saves its place as the app leaves the front, and a new launch carries on", async () => {
  mockPhone.behaviour().holdNextDownload = true;
  const view = await mount();
  await chooseNew();

  await act(() => emitAppState("background"));
  await settle();
  expect(status()).toBe(DownloadStatus.PAUSED);
  await view.unmount();

  await act(() => emitAppState("active"));
  await mount();
  expect(status()).toBe(DownloadStatus.COMPLETE);
  expect(mockPhone.calls().resumedFrom).toContain("resume-token");
});

it("starts the pages again after a kill that saved no place", async () => {
  const { createEngineData } = jest.requireActual("@/services/quran-engine/engineData");
  const killed = makeEngineIo(new Map([[zipOf("v0.7.0"), Buffer.from("part")]]));
  mockRelaunched = createEngineData(killed.io, () => mockPhone.source());
  useQuranReaderStore.setState({ engineEnabled: true, enginePagesDue: true });
  await mount();

  expect(status()).toBe(DownloadStatus.COMPLETE);
  expect(killed.calls.resumedFrom).toEqual([null]);
  expect(due()).toBe(false);
});

it("stops when Classic is chosen before the pages are in", async () => {
  mockPhone.behaviour().holdNextDownload = true;
  await mount();
  await chooseNew();

  await act(() => useQuranReaderStore.getState().setEngineEnabled(false));
  await settle();

  expect(status()).toBe(DownloadStatus.PAUSED);
  expect(due()).toBe(false);
  expect(mockPhone.calls().download).toBe(1);
});

it("leaves a download the reader paused for their own tap", async () => {
  await act(async () => EngineData.pause());
  await mount();
  await chooseNew();

  expect(mockPhone.calls().download).toBe(0);
});
