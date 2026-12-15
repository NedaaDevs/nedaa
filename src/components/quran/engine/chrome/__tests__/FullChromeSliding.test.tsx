import { act, fireEvent, screen } from "@testing-library/react-native";
import { Pressable } from "react-native";

import FullChrome, { FULL_CHROME_PART } from "@/components/quran/engine/chrome/FullChrome";
import { QuranTheme } from "@/enums/quran";
import { TrayItem } from "@/enums/quranReader";
import { renderWithTheme } from "@/test-helpers/theme";
import { layOutBars } from "@/test-helpers/readerBars";
import { DOUBLE_TAP_GAP_MS, TAP_MAX_MS, TAP_SETTLE_MS } from "@/utils/readerGestures";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("@/hooks/useHaptic", () => jest.requireActual("@/test-helpers/hapticMock"));
jest.mock("expo-router", () => ({ useIsFocused: () => true }));
jest.mock("react-native-safe-area-context", () =>
  jest.requireActual("@/test-helpers/safeAreaMock")
);
jest.mock("@/hooks/useScreenReader", () => ({ useScreenReader: () => false }));
jest.mock("@/hooks/useReducedMotion", () => ({ useReducedMotion: () => false }));
jest.mock("@/services/quran-engine/engineAtlas", () =>
  jest.requireActual("@/test-helpers/engineAtlasMock")
);
jest.mock("@/services/quran-content-db", () => ({
  QuranContentDB: { openQuranDb: async () => ({ getAllAsync: async () => [] }) },
}));
jest.mock("@/components/quran/sheets/ReaderBottomSheet", () => ({
  __esModule: true,
  default: () => null,
}));
// Go to's index needs the quran database; these tests never open it.
jest.mock("@/app/quran-browse", () => ({ BrowseIndex: () => null }));
// The slider as a finger that lands and never reports lifting.
jest.mock("@/components/quran/engine/chrome/EnginePageSlider", () => {
  const { Pressable: MockPressable } = jest.requireActual("react-native");
  return {
    ...jest.requireActual("@/components/quran/engine/chrome/EnginePageSlider"),
    __esModule: true,
    default: ({ onSlidingChange }: { onSlidingChange?: (sliding: boolean) => void }) => (
      <MockPressable testID="finger-lands" onPress={() => onSlidingChange?.(true)} />
    ),
  };
});

const ENGINE_TAP = "engine-tap";
const HIDE_MS = 4000;

const wait = (ms: number) => act(() => jest.advanceTimersByTime(ms));

const tap = () => fireEvent.press(screen.getByTestId(ENGINE_TAP));

const renderChrome = async () => {
  await renderWithTheme(
    <FullChrome
      page={42}
      quranTheme={QuranTheme.LIGHT}
      onTurn={jest.fn()}
      onGoTo={jest.fn()}
      actions={{ onBack: jest.fn(), tray: { [TrayItem.INDEX]: jest.fn() } }}>
      {(onTap) => <Pressable testID={ENGINE_TAP} onPress={() => onTap()} />}
    </FullChrome>
  );
  await wait(TAP_SETTLE_MS);
};

// Taps this far apart are two taps, not one double tap.
const APART_MS = DOUBLE_TAP_GAP_MS + TAP_MAX_MS;
const shown = () => screen.queryByTestId(FULL_CHROME_PART.TOP_BAR) !== null;

beforeEach(() => jest.useFakeTimers());
afterEach(() => jest.useRealTimers());

describe("FullChrome with the slider held", () => {
  it("keeps the bars while a finger holds the slider", async () => {
    await renderChrome();
    await tap();

    await fireEvent.press(screen.getByTestId("finger-lands"));
    await wait(HIDE_MS * 3);

    expect(shown()).toBe(true);
  });

  it("lets go of a hold the slider never ended once the bars hide", async () => {
    await renderChrome();
    await tap();
    await layOutBars();
    await fireEvent.press(screen.getByTestId("finger-lands"));

    // A tap hides the bars mid-hold; the next tap shows them again.
    await wait(APART_MS);
    await tap();
    expect(shown()).toBe(false);
    await wait(APART_MS);
    await tap();
    await wait(HIDE_MS);

    expect(shown()).toBe(false);
  });
});
