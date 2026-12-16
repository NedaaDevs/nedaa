// The reader page for a person coming from 2.x: two readers, one suggested,
// and a size told only when that much will be downloaded.
import { act, screen, userEvent } from "@testing-library/react-native";

import { ReaderChoiceStep } from "@/components/onboarding/flow/steps/ReaderChoiceStep";
import { SkyBackground } from "@/components/ui/sky-background";
import { AppLocale } from "@/enums/app";
import { DownloadStatus } from "@/enums/quran";
import i18n from "@/localization/i18n";
import { EngineData } from "@/services/quran-engine/engineData";
import { useQuranReaderStore } from "@/stores/quranReader";
import { controlProblems } from "@/test-helpers/controls";
import { captureAppState, restoreAppState, setAppState } from "@/test-helpers/appStateMock";
import { mockEngineHarness } from "@/test-helpers/engineIoMemory";
import { lastPrimary, stepProps } from "@/test-helpers/onboardingStepProps";
import { renderWithTheme } from "@/test-helpers/theme";
import { NEDAA_LIGHT } from "@/constants/Palette";

jest.mock("@/constants/Onboarding", () => ({
  ...jest.requireActual("@/constants/Onboarding"),
  FOUR_STEP_ONBOARDING: true,
}));
jest.mock("@/utils/appLogger", () => ({
  AppLogger: {
    create: () => ({ d: jest.fn(), i: jest.fn(), w: jest.fn(), e: jest.fn() }),
    registerReportSection: jest.fn(),
  },
}));
jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("@/hooks/useReducedMotion", () => ({ useReducedMotion: () => false }));
jest.mock("@/hooks/useHaptic", () => jest.requireActual("@/test-helpers/hapticMock"));

const mockPhone = mockEngineHarness();
/** The published zip's size, or null when the manifest cannot be read. */
let mockSize: number | null = null;
let mockOffline = false;
/** An install check a test answers itself, in place of the phone's. */
let mockStatus: (() => Promise<unknown>) | null = null;
jest.mock("@/services/quran-engine/engineIo", () => ({ expoEngineIo: {} }));
jest.mock("@/services/quran-engine/engineManifest", () => ({
  getEngineSource: async () => {
    const source = await mockPhone.source();
    if (mockSize === null || !source) return null;
    const pages = { ...source.data.pages, bytes: mockSize };
    return { ...source, data: { ...source.data, pages } };
  },
}));
jest.mock("@/services/quran-engine/engineData", () => {
  const actual = jest.requireActual("@/services/quran-engine/engineData");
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
jest.mock("@/hooks/useIsOffline", () => ({ useIsOffline: () => mockOffline }));

const t = i18n.t.bind(i18n);
const MB = 1024 * 1024;
const settle = () => act(async () => new Promise((done) => setTimeout(done, 0)));
const render = async () => {
  const props = stepProps();
  await renderWithTheme(
    <SkyBackground>
      <ReaderChoiceStep {...props} />
    </SkyBackground>
  );
  await settle();
  return props;
};
const downloadLine = (size: string) => t("onboarding.reader.newBody", { size });
const installedLine = () => t("onboarding.reader.newBodyInstalled");
const radio = (key: string) => screen.getByRole("radio", { name: new RegExp(`^${t(key)}`) });
const goOn = async (props: ReturnType<typeof stepProps>) =>
  act(async () => lastPrimary(props.setPrimary)?.onPress());
const choice = () => {
  const { engineEnabled, enginePagesDue } = useQuranReaderStore.getState();
  return { engineEnabled, enginePagesDue };
};

beforeEach(async () => {
  await act(() => i18n.changeLanguage(AppLocale.EN));
  mockPhone.reset();
  // In front on Wi-Fi: the download rule would start by itself here.
  captureAppState();
  setAppState("active");
  mockSize = 50 * MB;
  mockOffline = false;
  mockStatus = null;
  useQuranReaderStore.setState(useQuranReaderStore.getInitialState());
});
afterEach(() => {
  restoreAppState();
  jest.restoreAllMocks();
});

it("offers the new reader, suggested and selected, then Classic", async () => {
  await render();

  const names = screen.getAllByRole("radio").map((row) => row.props.accessibilityLabel);
  expect(names).toHaveLength(2);
  expect(names[0]).toContain(t("onboarding.reader.suggested"));
  expect(names[1]).not.toContain(t("onboarding.reader.suggested"));
  expect(radio("onboarding.reader.new")).toBeSelected();
  expect(radio("onboarding.reader.classic")).not.toBeSelected();
  expect(screen.getByRole("header", { name: t("onboarding.reader.title") })).toBeOnTheScreen();
  expect(controlProblems()).toEqual([]);
});

it("leads with follow-along, then hiding, then the simple view", async () => {
  await render();

  const items = ["follow", "hide", "simple"].map((name) =>
    t("a11y.join", {
      first: t(`onboarding.reader.${name}Title`),
      second: t(`onboarding.reader.${name}Body`),
    })
  );
  const drawn = screen.getAllByLabelText(/.+/).map((node) => node.props.accessibilityLabel);
  expect(drawn.filter((label) => items.includes(label))).toEqual(items);
});

it("sets those three bodies, straight on the sky, in the full text colour", async () => {
  await render();

  for (const body of ["followBody", "hideBody", "simpleBody"]) {
    const text = screen.getByText(t(`onboarding.reader.${body}`), { includeHiddenElements: true });
    expect(text).toHaveStyle({ color: NEDAA_LIGHT.fg.hex });
  }
});

describe("the new reader's line", () => {
  it("tells the download's size when the pages are not on the phone", async () => {
    await render();

    expect(screen.getByText(downloadLine("50"))).toBeOnTheScreen();
    expect(screen.queryByText(installedLine())).toBeNull();
  });

  it("writes the size in the reader's numerals", async () => {
    await act(() => i18n.changeLanguage(AppLocale.AR));
    await render();

    expect(screen.getByText(downloadLine("٥٠"))).toBeOnTheScreen();
  });

  it("says the pages are on the phone when they are", async () => {
    await act(async () => EngineData.start());
    await render();

    expect(screen.getByText(installedLine())).toBeOnTheScreen();
    expect(screen.queryByText(downloadLine("50"))).toBeNull();
  });

  it("changes as a download finishes while the page is open", async () => {
    await render();
    expect(screen.getByText(downloadLine("50"))).toBeOnTheScreen();

    await act(async () => EngineData.start());

    expect(EngineData.snapshot().status).toBe(DownloadStatus.COMPLETE);
    expect(screen.getByText(installedLine())).toBeOnTheScreen();
    expect(screen.queryByText(downloadLine("50"))).toBeNull();
  });

  it("claims nothing while the phone cannot say whether it has the pages", async () => {
    mockStatus = () => Promise.reject(new Error("no disk"));
    await render();

    expect(screen.queryByText(downloadLine("50"))).toBeNull();
    expect(screen.queryByText(installedLine())).toBeNull();
  });

  it("asks for a connection when the size cannot be read offline", async () => {
    mockSize = null;
    mockOffline = true;
    await render();

    expect(screen.getByText(t("quran.engine.needsConnection"))).toBeOnTheScreen();
    expect(screen.queryByText(/MB/)).toBeNull();
  });

  it("gives no size while the size is unknown online", async () => {
    mockSize = null;
    await render();

    expect(screen.queryByText(/MB/)).toBeNull();
    expect(screen.queryByText(installedLine())).toBeNull();
  });
});

describe("the answer", () => {
  it("downloads nothing and saves nothing while the page is open", async () => {
    await render();
    await userEvent.press(radio("onboarding.reader.classic"));
    await settle();

    expect(mockPhone.calls().download).toBe(0);
    expect(choice()).toEqual({ engineEnabled: true, enginePagesDue: false });
  });

  it("of the new reader turns it on, asks for its pages and moves on", async () => {
    const props = await render();
    await goOn(props);

    expect(choice()).toEqual({ engineEnabled: true, enginePagesDue: true });
    expect(props.onNext).toHaveBeenCalledTimes(1);
  });

  it("of the new reader asks for nothing when its pages are on the phone", async () => {
    await act(async () => EngineData.start());
    const props = await render();
    await goOn(props);

    expect(choice()).toEqual({ engineEnabled: true, enginePagesDue: false });
  });

  it("of Classic turns the new reader off, asks for no pages and moves on", async () => {
    const props = await render();
    await userEvent.press(radio("onboarding.reader.classic"));
    expect(radio("onboarding.reader.classic")).toBeSelected();
    expect(radio("onboarding.reader.new")).not.toBeSelected();
    await goOn(props);

    expect(choice()).toEqual({ engineEnabled: false, enginePagesDue: false });
    expect(props.onNext).toHaveBeenCalledTimes(1);
  });

  it("stays selected when the page opens again", async () => {
    useQuranReaderStore.setState({ engineEnabled: false });
    await render();

    expect(radio("onboarding.reader.classic")).toBeSelected();
  });
});
