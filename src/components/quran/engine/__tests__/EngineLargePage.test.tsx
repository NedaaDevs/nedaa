import { screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { State } from "react-native-gesture-handler";
import { DEFAULTS } from "@quran.ws/qvp-react-native";

import { ENGINE_PAGER_PART } from "@/components/quran/engine/EnginePager";
import { HideAyahsContext, type HideAyahs } from "@/components/quran/engine/hide/useHideAyahs";
import EngineLargePage from "@/components/quran/engine/EngineLargePage";
import { PAGE_TRACK_SWIPE_ID } from "@/components/quran/engine/PageTrack";
import { MushafVersion } from "@/enums/quran";
import { EngineScheme, PageTone } from "@/enums/quranReader";
import { dragGesture } from "@/test-helpers/pageTap";
import { renderWithTheme } from "@/test-helpers/theme";
import { engineThemeFor } from "@/utils/engineTheme";
import { HIDE_PILL } from "@/utils/hidePill";

const mockPage = (page: number) => `large-page-${page}`;
const onPageChange = jest.fn();
jest.mock("react-native-safe-area-context", () =>
  jest.requireActual("@/test-helpers/safeAreaMock")
);
jest.mock("react-native-reanimated", () => ({
  __esModule: true,
  ...jest.requireActual("@/test-helpers/reanimatedMock"),
}));
jest.mock("@/components/quran/engine/sheet/showPressSheet", () => ({ showPressSheet: jest.fn() }));
jest.mock("@quran.ws/qvp-react-native", () => jest.requireActual("@/test-helpers/qvpMock"));
jest.mock("@/components/quran/engine/EnginePage", () => {
  const { View: MockView } = jest.requireActual<typeof import("react-native")>("react-native");
  const MockEnginePage = ({ page, box }: { page: number; box: { w: number; h: number } }) => (
    <MockView testID={mockPage(page)} style={{ width: box.w, height: box.h }} />
  );
  return { __esModule: true, default: MockEnginePage };
});

const look = { tone: Object.values(PageTone)[0], scheme: EngineScheme.LIGHT };
const largePage = (frame: { width: number; height: number }) => (
  <EngineLargePage
    page={187}
    step={2}
    frame={frame}
    pageUri={(page) => `${page}.qvp`}
    wordsUri={(page) => `${page}.json`}
    colors={engineThemeFor(look)}
    dress={null}
    version={MushafVersion.V4}
    tone={look.tone}
    scheme={look.scheme}
    follows
    onPageChange={onPageChange}
    onAyahJump={() => {}}
  />
);

it("stands in the middle of a screen wider than the page", async () => {
  await renderWithTheme(largePage({ width: 951, height: 669 }));
  const page = screen.getByTestId(mockPage(187));
  expect(StyleSheet.flatten(page.props.style).width).toBe(669);
  expect(StyleSheet.flatten(page.parent?.props.style)?.alignItems).toBe("center");
});

describe("while hiding ayahs", () => {
  const hiding = (on: boolean) => ({ hiding: on }) as HideAyahs;
  const strips = () =>
    screen.queryAllByTestId(ENGINE_PAGER_PART.STRIP, { includeHiddenElements: true });
  const open = (on: boolean) =>
    renderWithTheme(
      <HideAyahsContext value={hiding(on)}>
        {largePage({ width: 390, height: 844 })}
      </HideAyahsContext>
    );

  it("ends each page above the pill's strip", async () => {
    await open(true);
    const [strip] = strips();
    expect(StyleSheet.flatten(strip.props.style).height).toBeGreaterThanOrEqual(HIDE_PILL.HEIGHT);
  });

  it("leaves no strip while not hiding", async () => {
    await open(false);
    expect(strips()).toHaveLength(0);
  });
});

describe("a sideways drag", () => {
  const frame = { width: 390, height: 844 };
  beforeEach(() => onPageChange.mockClear());

  it("has the pages on either side beside the one in hand, out of a screen reader's reach", async () => {
    await renderWithTheme(largePage(frame));
    expect(screen.getByTestId(mockPage(187))).toBeOnTheScreen();
    [186, 188].forEach((page) => {
      expect(screen.queryByTestId(mockPage(page))).toBeNull();
      expect(screen.getByTestId(mockPage(page), { includeHiddenElements: true })).toBeOnTheScreen();
    });
  });

  it("turns to the page it uncovers", async () => {
    await renderWithTheme(largePage(frame));
    await dragGesture(PAGE_TRACK_SWIPE_ID, DEFAULTS.SWIPE_DISTANCE, State.END);
    expect(onPageChange).toHaveBeenLastCalledWith(188);
  });
});
