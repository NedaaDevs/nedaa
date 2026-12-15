import type { ReactElement } from "react";

import { MushafVersion } from "@/enums/quran";

// Records whether anything required the engine package; its real module
// reaches for the native engine as it loads.
let mockEngineLoaded = false;
jest.mock("@quran.ws/qvp-react-native", () => {
  mockEngineLoaded = true;
  return jest.requireActual("@/test-helpers/qvpMock");
});
jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("@/hooks/useHaptic", () => jest.requireActual("@/test-helpers/hapticMock"));
// The player loads a native module; the gate asks only whether the engine
// loads.
jest.mock("@/services/quran-audio/quranAudioPlayer", () => ({
  quranAudioPlayer: { playAyah: jest.fn(async () => {}), playFromHere: jest.fn(async () => {}) },
}));
// The view chooser scrolls in a sheet; these tests never draw one.
jest.mock("@gorhom/bottom-sheet", () => ({ BottomSheetScrollView: () => null }));
jest.mock("@/components/quran/sheets/ReaderBottomSheet", () => ({
  __esModule: true,
  default: () => null,
}));
// Go to's index needs the quran database; these tests never open it.
jest.mock("@/app/quran-browse", () => ({ BrowseIndex: () => null }));
jest.mock("expo-router", () => ({
  Redirect: () => null,
  useIsFocused: () => true,
  useLocalSearchParams: () => ({}),
}));

const realDev = __DEV__;
const setDev = (on: boolean) => {
  (globalThis as unknown as { __DEV__: boolean }).__DEV__ = on;
};

// Each test loads the app afresh, so only what that test loads counts.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const load = <T,>(path: string): T => require(path);

beforeEach(() => {
  jest.resetModules();
  mockEngineLoaded = false;
});

afterEach(() => setDev(realDev));

const TODAY = "today's reader";

// The gates hold no hooks, so they run as plain functions.
const runReaderGate = (enabled: boolean) => {
  const { default: EngineReader } = load<typeof import("@/components/quran/engine/EngineReader")>(
    "@/components/quran/engine/EngineReader"
  );
  return EngineReader({
    enabled,
    currentPage: 1,
    version: MushafVersion.V4,
    fontSize: 24,
    legacyInstalled: true,
    onPageChange: jest.fn(),
    onTap: jest.fn(),
    children: TODAY,
  }) as ReactElement<{ children?: unknown }>;
};

// The gate wraps the engine's body in its boundary; drawing the body loads it.
const drawBody = (gate: ReactElement<{ children?: unknown }>) => {
  const body = gate.props.children as ReactElement;
  (body.type as (props: unknown) => unknown)(body.props);
};

describe("the engine stays out of today's reader", () => {
  it("is not loaded while the switch is off", () => {
    setDev(true);
    expect(runReaderGate(false).props.children).toBe(TODAY);
    expect(mockEngineLoaded).toBe(false);
  });

  it.each([true, false])("is loaded with the switch on, developer build %s", (dev) => {
    setDev(dev);
    const gate = runReaderGate(true);
    expect(mockEngineLoaded).toBe(false);
    drawBody(gate);
    expect(mockEngineLoaded).toBe(true);
  });

  it("is not loaded in a Release build with the switch off", () => {
    setDev(false);
    expect(runReaderGate(false).props.children).toBe(TODAY);
    expect(mockEngineLoaded).toBe(false);
  });

  it("is not loaded by the reader's settings section", () => {
    setDev(true);
    load("@/components/quran/engine/settings/EngineDevSection");
    expect(mockEngineLoaded).toBe(false);
  });

  it("is not loaded by the developer route in a Release build, which goes home", () => {
    setDev(false);
    const { Redirect } = load<typeof import("expo-router")>("expo-router");
    const { default: DevEnginePage } =
      load<typeof import("@/app/dev-engine-page")>("@/app/dev-engine-page");
    const shown = DevEnginePage() as ReactElement<{ href?: string }>;
    expect(shown.type).toBe(Redirect);
    expect(shown.props.href).toBe("/");
    expect(mockEngineLoaded).toBe(false);
  });

  it("is not loaded by the developer route where the phone cannot run it", () => {
    setDev(true);
    jest.doMock("@/services/quran-engine/engineSupport", () => ({ canRunEngine: () => false }));
    const { default: DevEnginePage } =
      load<typeof import("@/app/dev-engine-page")>("@/app/dev-engine-page");
    DevEnginePage();
    expect(mockEngineLoaded).toBe(false);
    jest.dontMock("@/services/quran-engine/engineSupport");
  });

  it("is loaded by the developer route in a developer build", () => {
    setDev(true);
    const { default: DevEnginePage } =
      load<typeof import("@/app/dev-engine-page")>("@/app/dev-engine-page");
    DevEnginePage();
    expect(mockEngineLoaded).toBe(true);
  });
});
