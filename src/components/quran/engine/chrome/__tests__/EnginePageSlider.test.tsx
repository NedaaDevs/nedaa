import { act, fireEvent, screen } from "@testing-library/react-native";
import { StyleSheet } from "react-native";
import { State } from "react-native-gesture-handler";
import {
  createGestureController,
  fireGestureHandler,
  getByGestureTestId,
} from "react-native-gesture-handler/jest-utils";
import { scheduleOnRN } from "react-native-worklets";

import EnginePageSlider, {
  ENGINE_SLIDER,
  ENGINE_SLIDER_ACTION,
  ENGINE_SLIDER_ADJUST,
  engineSliderSize,
} from "@/components/quran/engine/chrome/EnginePageSlider";
import { HAPTIC_FEEDBACK } from "@/constants/Haptics";
import { TOTAL_PAGES } from "@/constants/Quran";
import i18n from "@/localization/i18n";
import { clearHaptics, HAPTIC } from "@/test-helpers/hapticMock";
import { getEnginePageIndex, surahForPage } from "@/test-helpers/engineAtlasMock";
import { renderWithTheme } from "@/test-helpers/theme";
import { juzForPage, juzLabel } from "@/utils/juz";
import { FINE_LIFT_PT } from "@/constants/QuranEngine";
import { localizedSurahName } from "@/utils/surahName";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("@/hooks/useHaptic", () => jest.requireActual("@/test-helpers/hapticMock"));
jest.mock("@/services/quran-engine/engineAtlas", () =>
  jest.requireActual("@/test-helpers/engineAtlasMock")
);
// The hop to the JS thread, counted so a test sees how often a drag makes it.
jest.mock("react-native-worklets", () => ({
  scheduleOnRN: jest.fn((fn: (...args: unknown[]) => void, ...args: unknown[]) => fn(...args)),
}));

// One point of track for each page gap.
const TRACK = TOTAL_PAGES - 1 + engineSliderSize().handle;
const Y = 20;

type Overrides = { page?: number; spread?: boolean };

const renderSlider = async (overrides: Overrides = {}) => {
  const props = { page: 42, spread: false, onTurn: jest.fn(), onSlidingChange: jest.fn() };
  await renderWithTheme(<EnginePageSlider {...props} {...overrides} />);
  await fireEvent(screen.getByTestId(ENGINE_SLIDER.TRACK), "layout", {
    nativeEvent: { layout: { x: 0, y: 0, width: TRACK, height: 44 } },
  });
  return { ...props, ...overrides };
};

type Point = { x: number; y?: number };

// The finger lands on the first point, moves through the rest, and lifts.
const drag = (points: Point[], last: State = State.END) => {
  const [first, ...rest] = points.map((p) => ({ x: p.x, y: p.y ?? Y }));
  const end = rest.at(-1) ?? first;
  return act(() =>
    fireGestureHandler(getByGestureTestId(ENGINE_SLIDER.PAN), [
      { state: State.BEGAN, ...first },
      { state: State.ACTIVE, ...first },
      ...rest.map((p) => ({ state: State.ACTIVE, ...p })),
      { state: last, ...end },
    ])
  );
};

// Moves the pan state by state; one controller follows one finger.
const pan = () => createGestureController(getByGestureTestId(ENGINE_SLIDER.PAN));
let finger: ReturnType<typeof pan>;

// Holds the finger down, moved through the points, without lifting it.
const hold = (points: Point[]) => {
  const [first, ...rest] = points.map((p) => ({ x: p.x, y: p.y ?? Y }));
  finger = pan();
  return act(() => {
    finger.begin(first);
    finger.activate(first);
    rest.forEach((p) => finger.update(p));
  });
};

// Moves the finger that `hold` put down, or lifts it.
const move = (x: number) => act(() => finger.update({ x, y: Y }));
const lift = () => act(() => finger.end({ x: 0, y: Y }));

// Where the thumb sits along the track.
const thumbX = () =>
  StyleSheet.flatten(screen.getByTestId(ENGINE_SLIDER.THUMB).props.style).transform[0].translateX;

const adjust = (actionName: string) =>
  fireEvent(screen.getByRole("adjustable"), "accessibilityAction", { nativeEvent: { actionName } });

beforeEach(() => clearHaptics());

describe("EnginePageSlider", () => {
  it("keeps the page where it is when a finger only lands", async () => {
    const { onTurn } = await renderSlider();
    await drag([{ x: 100 }]);
    expect(onTurn).not.toHaveBeenCalled();
  });

  it("turns only on release, by how far the finger moved, page 1 at the right", async () => {
    const { onTurn } = await renderSlider();
    await hold([{ x: 300 }, { x: 290 }]);
    expect(onTurn).not.toHaveBeenCalled();
    await lift();
    expect(onTurn).toHaveBeenCalledWith(52);
    await drag([{ x: 300 }, { x: 900 }]);
    expect(onTurn).toHaveBeenLastCalledWith(1);
  });

  it("moves a quarter as far once the finger rises above the track", async () => {
    const { onTurn } = await renderSlider();
    await drag([{ x: 300 }, { x: 300, y: Y - FINE_LIFT_PT }, { x: 260, y: Y - FINE_LIFT_PT }]);
    expect(onTurn).toHaveBeenCalledWith(52);
  });

  it("shows the page, its surah and its juz while held, and says when it is fine", async () => {
    await renderSlider();
    expect(screen.queryByText("52")).toBeNull();
    await hold([{ x: 300 }, { x: 290 }]);
    expect(screen.getByText("52")).toBeOnTheScreen();
    expect(screen.getByText(localizedSurahName(surahForPage(52)))).toBeOnTheScreen();
    expect(screen.getByText(juzLabel(juzForPage(52)))).toBeOnTheScreen();
    expect(screen.queryByText(i18n.t("quran.slider.fine"))).toBeNull();

    await hold([{ x: 300 }, { x: 300, y: Y - FINE_LIFT_PT }]);
    expect(screen.getByText(i18n.t("quran.slider.fine"))).toBeOnTheScreen();
  });

  // Larger text widens the readout, up to the track it rides on.
  it("grows the readout with its text, no wider than the track", async () => {
    await renderSlider();
    await hold([{ x: 300 }, { x: 290 }]);
    const style = StyleSheet.flatten(screen.getByTestId(ENGINE_SLIDER.READOUT).props.style);
    expect(style.width).toBeUndefined();
    expect(style.minWidth).toBeLessThanOrEqual(style.maxWidth);
    expect(style.maxWidth).toBe(TRACK);
  });

  it("hides the readout once the finger lifts", async () => {
    await renderSlider();
    await drag([{ x: 300 }, { x: 290 }]);
    expect(screen.queryByText(juzLabel(juzForPage(52)))).toBeNull();
  });

  it("ticks firmly at a juz's first page, and per page only in a fine drag", async () => {
    await renderSlider({ page: 40 });
    await hold([{ x: 300 }, { x: 299 }, { x: 298 }, { x: 297 }]);
    expect(HAPTIC[HAPTIC_FEEDBACK.MEDIUM]).toHaveBeenCalledTimes(1);
    expect(HAPTIC[HAPTIC_FEEDBACK.LIGHT]).not.toHaveBeenCalled();
    await lift();

    clearHaptics();
    const lifted = Y - FINE_LIFT_PT;
    await hold([{ x: 300 }, { x: 300, y: lifted }, { x: 296, y: lifted }, { x: 292, y: lifted }]);
    expect(HAPTIC[HAPTIC_FEEDBACK.LIGHT]).toHaveBeenCalledTimes(2);
    expect(HAPTIC[HAPTIC_FEEDBACK.MEDIUM]).not.toHaveBeenCalled();
  });

  it("lands on a spread and names both its pages", async () => {
    const { onTurn } = await renderSlider({ page: 41, spread: true });
    await hold([{ x: 300 }, { x: 290 }]);
    expect(screen.getByText("51–52")).toBeOnTheScreen();
    await lift();
    expect(onTurn).toHaveBeenCalledWith(51);
  });

  it("reports the slider held from the finger landing to the drag ending, or its cancel", async () => {
    const { onSlidingChange } = await renderSlider();
    await drag([{ x: 300 }, { x: 290 }], State.CANCELLED);
    expect(onSlidingChange.mock.calls).toEqual([[true], [false]]);
  });

  it.each([
    ["is cancelled", State.CANCELLED],
    ["fails", State.FAILED],
  ])("keeps the page and puts the thumb back when the drag %s", async (_case, last) => {
    const { onTurn } = await renderSlider();
    const before = thumbX();
    await drag([{ x: 300 }, { x: 290 }], last);
    expect(onTurn).not.toHaveBeenCalled();
    expect(thumbX()).toBe(before);
  });

  it("hops to the JS thread only when the page under the thumb changes", async () => {
    await renderSlider();
    await hold([{ x: 300 }]);
    jest.mocked(scheduleOnRN).mockClear();
    // A third of a page each: the thumb stays on page 42.
    for (const x of [299.8, 299.7, 299.6]) await move(x);
    expect(scheduleOnRN).not.toHaveBeenCalled();
    await move(298);
    expect(scheduleOnRN).toHaveBeenCalledTimes(1);
  });

  it.each([
    ["a page", { page: 42, spread: false }, "a11y.quran.slider.place", { page: "42" }],
    [
      "both pages of a spread",
      { page: 42, spread: true },
      "a11y.quran.slider.placeSpread",
      { first: "41", second: "42" },
    ],
  ])("tells the screen reader %s, its surah and its juz", async (_case, props, key, pages) => {
    await renderSlider(props);
    expect(screen.getByRole("adjustable").props.accessibilityValue.text).toBe(
      i18n.t(key, {
        ...pages,
        surah: localizedSurahName(surahForPage(42)),
        juz: juzLabel(juzForPage(42)),
      })
    );
  });

  it("steps a page, or a spread, from the screen reader's adjust actions", async () => {
    const { onTurn } = await renderSlider();
    await adjust(ENGINE_SLIDER_ADJUST.INCREMENT);
    await adjust(ENGINE_SLIDER_ADJUST.DECREMENT);
    expect(onTurn.mock.calls).toEqual([[43], [41]]);
    expect(screen.getByRole("adjustable").props.accessibilityValue).toMatchObject({
      min: 1,
      max: TOTAL_PAGES,
      now: 42,
    });
  });

  it("goes a juz or a surah on from the screen reader's named actions", async () => {
    const { onTurn } = await renderSlider({ page: 30 });
    const names = screen
      .getByRole("adjustable")
      .props.accessibilityActions.map((a: { label?: string }) => a.label)
      .filter(Boolean);
    expect(names).toEqual([
      i18n.t("a11y.quran.slider.nextSurah"),
      i18n.t("a11y.quran.slider.previousSurah"),
      i18n.t("a11y.quran.slider.nextJuz"),
      i18n.t("a11y.quran.slider.previousJuz"),
    ]);
    await adjust(ENGINE_SLIDER_ACTION.NEXT_JUZ);
    await adjust(ENGINE_SLIDER_ACTION.PREVIOUS_JUZ);
    expect(onTurn.mock.calls).toEqual([[42], [22]]);

    // Page 30 is inside a surah: on to the next one's first page,
    // then back to its own.
    const index = getEnginePageIndex();
    const surah = surahForPage(30);
    onTurn.mockClear();
    await adjust(ENGINE_SLIDER_ACTION.NEXT_SURAH);
    await adjust(ENGINE_SLIDER_ACTION.PREVIOUS_SURAH);
    expect(onTurn.mock.calls).toEqual([[index.pageOf(surah + 1, 1)], [index.pageOf(surah, 1)]]);
  });

  it("never steps past the first page", async () => {
    const { onTurn } = await renderSlider({ page: 1 });
    await adjust(ENGINE_SLIDER_ADJUST.DECREMENT);
    await adjust(ENGINE_SLIDER_ACTION.PREVIOUS_JUZ);
    expect(onTurn).not.toHaveBeenCalled();
  });
});
