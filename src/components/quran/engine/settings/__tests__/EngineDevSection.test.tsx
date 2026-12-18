import { screen, userEvent } from "@testing-library/react-native";

import EngineDevSection from "@/components/quran/engine/settings/EngineDevSection";
import { EnginePageSize } from "@/enums/quranReader";
import type { QuranChromeColors } from "@/hooks/useQuranChromeColors";
import i18n from "@/localization/i18n";
import { useQuranReaderStore as store } from "@/stores/quranReader";
import { renderWithTheme } from "@/test-helpers/theme";

jest.mock(
  "expo-sqlite/kv-store",
  () => jest.requireActual("@/test-helpers/memoryKvStore").memoryKvStoreModule
);
jest.mock("react-native-safe-area-context", () =>
  jest.requireActual("@/test-helpers/safeAreaMock")
);
jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("@/hooks/useHaptic", () => jest.requireActual("@/test-helpers/hapticMock"));
jest.mock("@/hooks/useEngineData", () => ({
  useEngineData: () => ({
    state: { status: jest.requireActual("@/enums/quran").DownloadStatus.COMPLETE, progress: 1 },
    sizeBytes: 40 * 1024 * 1024,
    spendsMobileData: false,
    offline: false,
    resumesOnline: true,
    download: jest.fn(),
    pause: jest.fn(),
    remove: jest.fn(),
  }),
}));

let mockOffered = true;
jest.mock("@/hooks/useEnginePageSize", () => ({
  ...jest.requireActual("@/hooks/useEnginePageSize"),
  useEnginePageSizeRule: () => ({
    offered: mockOffered,
    preset: jest.requireActual("@/enums/quranReader").EnginePageSize.WHOLE,
  }),
}));

const t = i18n.t.bind(i18n);
const chrome: QuranChromeColors = {
  accent: "#111111",
  onAccent: "#ffffff",
  accentWarning: "#aa5500",
  background: "#ffffff",
  cardBackground: "#f5f5f5",
  cardBorder: "#dddddd",
  text: "#000000",
  subtleText: "#555555",
  progressTrack: "#eeeeee",
};
const radio = (key: string) => screen.queryByRole("radio", { name: t(key) });

beforeEach(() => {
  mockOffered = true;
  store.setState({ engineEnabled: true, pageSize: null });
});

describe("EngineDevSection page size", () => {
  it("shows the screen's preset as chosen until the reader picks", async () => {
    await renderWithTheme(<EngineDevSection chrome={chrome} />);
    expect(screen.getByLabelText(t("quran.engine.pageSize.label"))).toHaveProp(
      "accessibilityRole",
      "radiogroup"
    );
    expect(radio("quran.engine.pageSize.whole")).toBeSelected();
  });

  it("stores the size the reader picks", async () => {
    await renderWithTheme(<EngineDevSection chrome={chrome} />);
    await userEvent.press(screen.getByRole("radio", { name: t("quran.engine.pageSize.larger") }));
    expect(store.getState().pageSize).toBe(EnginePageSize.LARGER);
    expect(radio("quran.engine.pageSize.larger")).toBeSelected();
  });

  it("has no row where both sizes are one, such as a phone", async () => {
    mockOffered = false;
    await renderWithTheme(<EngineDevSection chrome={chrome} />);
    expect(radio("quran.engine.pageSize.whole")).toBeNull();
  });

  it("has no row while the engine reader is off", async () => {
    store.setState({ engineEnabled: false });
    await renderWithTheme(<EngineDevSection chrome={chrome} />);
    expect(radio("quran.engine.pageSize.whole")).toBeNull();
  });
});
