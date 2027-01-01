import { AccessibilityInfo, StyleSheet, Text } from "react-native";
import { act, fireEvent, screen, within } from "@testing-library/react-native";
import { createGestureController } from "react-native-gesture-handler/jest-utils";

import { ClassicFocus } from "@/components/athkar/looks/classic/ClassicFocus";
import { FOCUS_PLACE_REST, FOCUS_STAGE_PART } from "@/components/athkar/session/FocusStage";
import { POSITION_PART } from "@/components/athkar/looks/classic/ClassicPosition";
import type { AthkarFocusProps } from "@/components/athkar/looks/types";
import { FOCUS_HINT_PART, signedCount } from "@/components/athkar/session/FocusHint";
import { ATHKAR_TIER, FOCUS_SIZES } from "@/constants/AthkarLarge";
import { A11Y_ACTION } from "@/constants/Accessibility";
import { FOCUS_ACTION, FOCUS_GESTURE, FOCUS_TIMING, STEP } from "@/constants/AthkarFocus";
import { MARK_STATE, SESSION_STATUS } from "@/constants/AthkarSession";
import { AppLocale } from "@/enums/app";
import type { AthkarSession } from "@/hooks/useAthkarSession";
import { FOCUS_GESTURE_ID } from "@/hooks/useFocusGesture";
import i18n from "@/localization/i18n";
import { useAppStore } from "@/stores/app";
import { useAthkarStore } from "@/stores/athkar";
import { usePreferencesStore } from "@/stores/preferences";
import { HAPTIC_FEEDBACK } from "@/constants/Haptics";
import { clearHaptics, firedHaptics } from "@/test-helpers/hapticMock";
import { PHONE, setWindow, WINDOWS } from "@/test-helpers/window";
import { renderWithTheme } from "@/test-helpers/theme";
import { positionMarks, textAt, type SessionItem } from "@/utils/athkarSession";
import { LTR_ISOLATE } from "@/utils/digits";
import { DEFAULT_ATHKAR_GROUP_ORDER } from "@/constants/Athkar";
import { keyText } from "@/utils/athkarText";

let mockReduced = false;

jest.mock("@/hooks/useHaptic", () => jest.requireActual("@/test-helpers/hapticMock"));
jest.mock("@/hooks/useReducedMotion", () => ({ useReducedMotion: () => mockReduced }));
jest.mock("@/utils/appLogger", () => ({
  AppLogger: { create: () => ({ i: jest.fn(), w: jest.fn(), e: jest.fn() }) },
}));
jest.mock("react-native-safe-area-context", () =>
  jest.requireActual("@/test-helpers/safeAreaMock")
);
jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));

const t = i18n.t.bind(i18n);
const TOTAL = 5;
const TARGET = 33;
const PLACE = 2;
const PERIOD = "Morning athkar";
const CLOSE = "close-slot";
const AUDIO = "audio-slot";
const hidden = { includeHiddenElements: true };
const STILL = { translationX: 0, translationY: 0, velocityX: 0, velocityY: 0, x: 0, y: 0 };

/** A text key no locale holds, so it draws as written. */
const textOf = (i: number) => `dhikr ${i + 1}`;

/** Two texts that take turns under one count. */
const GROUP = ["first", "second"];

/** The session's items; `texts` replaces the texts of the one at `place`. */
const items = (place: number, texts?: readonly string[]): SessionItem[] =>
  Array.from({ length: TOTAL }, (_, i) => {
    const own = i === place && texts ? texts : [textOf(i)];
    return {
      id: `${i}`,
      target: TARGET,
      texts: own.map(keyText),
      itemsPerRound: own.length,
      groupOrder: DEFAULT_ATHKAR_GROUP_ORDER,
    };
  });

type Options = {
  count?: number;
  place?: number;
  audioOwnsCount?: boolean;
  texts?: readonly string[];
};

const sessionOf = ({
  count = 4,
  place = PLACE,
  audioOwnsCount = false,
  texts,
}: Options = {}): AthkarSession => {
  const list = items(place, texts);
  const counts = { [list[place].id]: count };
  const shown = textAt(list[place], counts);
  return {
    status: SESSION_STATUS.READY,
    items: list,
    counts,
    index: place,
    current: {
      item: list[place],
      textId: shown.id,
      text: shown.text,
      count,
      target: TARGET,
      done: count >= TARGET,
      audioOwnsCount,
    },
    next: place < TOTAL - 1 ? { text: keyText(textOf(place + 1)) } : null,
    marks: positionMarks(list, counts, place),
    canUndo: count > 0,
    undoLast: null,
    canTap: !audioOwnsCount && count < TARGET,
    advancePending: false,
    arrivals: 0,
    canStep: { previous: place > 0, next: place < TOTAL - 1 },
    add: jest.fn(),
    addMany: jest.fn(),
    undo: jest.fn(),
    jumpTo: jest.fn(),
    step: jest.fn(),
  };
};

const propsOf = (options?: Options, over: Partial<AthkarFocusProps> = {}): AthkarFocusProps => ({
  session: sessionOf(options),
  period: PERIOD,
  hintSeen: true,
  onHintSeen: jest.fn(),
  onStep: jest.fn(),
  close: <Text>{CLOSE}</Text>,
  audio: <Text>{AUDIO}</Text>,
  ...over,
});

const renderFocus = async (options?: Options, over?: Partial<AthkarFocusProps>) => {
  const props = propsOf(options, over);
  const view = await renderWithTheme(<ClassicFocus {...props} />);
  return { props, view, touch: createGestureController(FOCUS_GESTURE_ID) };
};

const surface = () => screen.getByTestId(FOCUS_STAGE_PART.SURFACE);
const actionNames = () =>
  (surface().props.accessibilityActions as { name: string }[]).map((action) => action.name);
const run = (actionName: string) =>
  act(() => fireEvent(surface(), "accessibilityAction", { nativeEvent: { actionName } }));
const wait = (ms: number) => act(() => jest.advanceTimersByTime(ms));
const tap = async (touch: ReturnType<typeof createGestureController>) => {
  await act(() => touch.begin(STILL));
  await wait(50);
  await act(() => touch.fail(STILL));
};
const dragSide = async (touch: ReturnType<typeof createGestureController>, dx: number) => {
  const at = { ...STILL, translationX: dx };
  await act(() => touch.begin(STILL));
  await act(() => touch.activate(at));
  await act(() => touch.update(at));
  await act(() => touch.end(at));
};

beforeAll(() => {
  useAppStore.setState({ locale: AppLocale.EN });
  usePreferencesStore.setState({ useWesternNumerals: true });
});
beforeEach(() => {
  jest.useFakeTimers();
  mockReduced = false;
});
afterEach(() => {
  jest.clearAllTimers();
  jest.useRealTimers();
});

describe("ClassicFocus", () => {
  it("shows the dhikr, its count, the target and the period", async () => {
    await renderFocus();
    expect(screen.getByText(textOf(PLACE), hidden)).toBeOnTheScreen();
    expect(screen.getByText("4")).toBeOnTheScreen();
    expect(
      screen.getByText(t("athkar.focus.ofTarget", { target: "33" }), hidden)
    ).toBeOnTheScreen();
    expect(screen.getByText(PERIOD, hidden)).toBeOnTheScreen();
  });

  it("places the screen's two controls outside the gesture surface", async () => {
    await renderFocus();
    expect(screen.getByText(CLOSE)).toBeOnTheScreen();
    expect(screen.getByText(AUDIO)).toBeOnTheScreen();
    expect(within(surface()).queryByText(CLOSE)).toBeNull();
    expect(within(surface()).queryByText(AUDIO)).toBeNull();
  });

  it("keeps the period's name beside the controls, off the surface", async () => {
    await renderFocus();
    expect(screen.getByText(PERIOD)).toBeOnTheScreen();
    expect(within(surface()).queryByText(PERIOD, hidden)).toBeNull();
  });

  it("is one button that names the dhikr and its count", async () => {
    await renderFocus();
    const counted = t("a11y.athkar.cardProgress", { current: "4", total: "33" });
    expect(surface()).toHaveProp("role", "button");
    expect(surface().props.accessibilityLabel).toContain(textOf(PLACE));
    expect(surface().props.accessibilityLabel).toContain(counted);
  });

  describe("a dhikr with a translation", () => {
    const ARABIC = "سبحان الله";
    const LINES = ["Glory be to God", "said in the morning"];
    const text = [...LINES, ARABIC].join("\n");
    const showTranslation = (show: boolean) =>
      useAthkarStore.setState((s) => ({ settings: { ...s.settings, showTranslation: show } }));

    it("shows and names the Arabic and every line of its translation", async () => {
      showTranslation(true);
      await renderFocus({ texts: [text] });
      const label = surface().props.accessibilityLabel as string;
      expect(label).toContain(ARABIC);
      expect(screen.getByText(ARABIC, hidden)).toBeOnTheScreen();
      for (const line of LINES) {
        expect(label).toContain(line);
        expect(screen.getByText(line, { ...hidden, exact: false })).toBeOnTheScreen();
      }
    });

    it("shows and names the Arabic alone with translations off", async () => {
      showTranslation(false);
      await renderFocus({ texts: [text] });
      const label = surface().props.accessibilityLabel as string;
      expect(label).toContain(ARABIC);
      expect(label).not.toContain(LINES[0]);
      expect(screen.getByText(ARABIC, hidden)).toBeOnTheScreen();
      expect(screen.queryByText(LINES[0], { ...hidden, exact: false })).toBeNull();
    });
  });

  it("gives a screen reader every gesture as an action", async () => {
    const { props } = await renderFocus();
    await run(A11Y_ACTION.ACTIVATE);
    expect(props.session.add).toHaveBeenCalledTimes(1);
    await run(FOCUS_ACTION.ADD_MANY);
    expect(props.session.addMany).toHaveBeenCalledWith(FOCUS_GESTURE.HOLD_ADD);
    await run(FOCUS_ACTION.UNDO);
    expect(props.session.undo).toHaveBeenCalledTimes(1);
    await run(FOCUS_ACTION.NEXT);
    expect(props.onStep).toHaveBeenLastCalledWith(STEP.NEXT);
    await run(FOCUS_ACTION.PREVIOUS);
    expect(props.onStep).toHaveBeenLastCalledWith(STEP.PREVIOUS);
  });

  it("counts no tap on a finished dhikr", async () => {
    const { props, touch } = await renderFocus({ count: TARGET });
    await act(() => touch.begin(STILL));
    await act(() => jest.advanceTimersByTime(50));
    await act(() => touch.fail(STILL));
    await run(A11Y_ACTION.ACTIVATE);
    expect(props.session.add).not.toHaveBeenCalled();
    expect(actionNames()).not.toContain(A11Y_ACTION.ACTIVATE);
  });

  it("labels the add-many action with what it adds", async () => {
    await renderFocus({ count: TARGET - 3 });
    const actions = surface().props.accessibilityActions as { name: string; label?: string }[];
    expect(actions.find((action) => action.name === FOCUS_ACTION.ADD_MANY)?.label).toBe(
      t("a11y.athkar.focus.addMany", { count: 3 })
    );
  });

  it("lists only the actions that can run", async () => {
    await renderFocus({ count: 0, place: 0 });
    expect(actionNames()).toEqual([A11Y_ACTION.ACTIVATE, FOCUS_ACTION.ADD_MANY, FOCUS_ACTION.NEXT]);
  });

  it("drops add-many when one repeat is left", async () => {
    await renderFocus({ count: TARGET - 1 });
    expect(actionNames()).not.toContain(FOCUS_ACTION.ADD_MANY);
  });

  it("keeps only the steps while audio counts, and says why", async () => {
    await renderFocus({ audioOwnsCount: true });
    expect(actionNames()).toEqual([FOCUS_ACTION.NEXT, FOCUS_ACTION.PREVIOUS]);
    expect(screen.getByText(t("athkar.session.audioCounts"), hidden)).toBeOnTheScreen();
    expect(surface().props.accessibilityLabel).toContain(t("athkar.session.audioCounts"));
    // A disabled element hides its actions from a screen reader.
    expect(surface()).not.toBeDisabled();
    expect(surface().props.accessibilityHint).toBeUndefined();
  });

  it("counts nothing by an action while audio counts", async () => {
    const { props } = await renderFocus({ audioOwnsCount: true });
    await run(A11Y_ACTION.ACTIVATE);
    await run(FOCUS_ACTION.ADD_MANY);
    await run(FOCUS_ACTION.UNDO);
    expect(props.session.add).not.toHaveBeenCalled();
    expect(props.session.addMany).not.toHaveBeenCalled();
    expect(props.session.undo).not.toHaveBeenCalled();
  });

  it.each([
    [A11Y_ACTION.ACTIVATE, 4, HAPTIC_FEEDBACK.LIGHT],
    [A11Y_ACTION.ACTIVATE, TARGET - 1, HAPTIC_FEEDBACK.SUCCESS],
    [FOCUS_ACTION.ADD_MANY, TARGET - 3, HAPTIC_FEEDBACK.SUCCESS],
    [FOCUS_ACTION.UNDO, 4, HAPTIC_FEEDBACK.RIGID],
    [FOCUS_ACTION.NEXT, 4, HAPTIC_FEEDBACK.SELECTION],
    [FOCUS_ACTION.PREVIOUS, 4, HAPTIC_FEEDBACK.SELECTION],
  ])(
    "plays the %s action's feel at a count of %i, as its gesture would",
    async (name, count, feel) => {
      await renderFocus({ count });
      clearHaptics();
      await run(name);
      expect(firedHaptics()).toEqual([feel]);
    }
  );

  it("hints at the tap while a tap can count", async () => {
    const { view } = await renderFocus();
    expect(surface().props.accessibilityHint).toBe(t("athkar.focus.tapToIncrement"));
    await view.rerender(<ClassicFocus {...propsOf({ count: TARGET })} />);
    expect(surface().props.accessibilityHint).toBeUndefined();
  });

  it("shows no undo under a drag down while audio counts", async () => {
    const { props, touch } = await renderFocus({ audioOwnsCount: true });
    const at = { ...STILL, translationY: FOCUS_GESTURE.UNDO_AT + 6 };
    await act(() => touch.begin(STILL));
    await act(() => touch.activate(at));
    await act(() => touch.update(at));
    expect(screen.queryByText(signedCount("−", "1"), hidden)).toBeNull();
    await act(() => touch.end(at));
    expect(props.session.undo).not.toHaveBeenCalled();
  });

  it("dims the text under a side drag with Reduce Motion", async () => {
    mockReduced = true;
    const { touch } = await renderFocus();
    const at = { ...STILL, translationX: -80 };
    const row = () => screen.getByTestId(FOCUS_STAGE_PART.ROW, hidden);
    const rest = row().props.style[1].transform;
    await act(() => touch.begin(STILL));
    await act(() => touch.activate(at));
    await act(() => touch.update(at));
    expect(row().props.style[1].opacity).toBeLessThan(1);
    expect(row().props.style[1].transform).toEqual(rest);
  });

  describe("what it says", () => {
    // React Native's jest setup holds this as one mock for the whole file.
    const announce = jest.mocked(AccessibilityInfo.announceForAccessibility);
    const placeLine = (place: number) =>
      t("athkar.audio.thikrProgress", { current: `${place + 1}`, total: `${TOTAL}` });
    const counted = (count: number) =>
      t("a11y.athkar.cardProgress", { current: `${count}`, total: `${TARGET}` });
    const said = () => announce.mock.calls.map(([line]) => line);
    const show = (view: Awaited<ReturnType<typeof renderFocus>>["view"], options: Options) =>
      view.rerender(<ClassicFocus {...propsOf(options)} />);

    beforeEach(() => announce.mockClear());

    it("says nothing as it opens", async () => {
      await renderFocus();
      expect(said()).toEqual([]);
    });

    it("says each new count", async () => {
      const { view } = await renderFocus({ count: 4 });
      await show(view, { count: 5 });
      expect(said()).toEqual([counted(5)]);
    });

    it("says a count undone to nothing, not the place", async () => {
      const { view } = await renderFocus({ count: 1 });
      await show(view, { count: 0 });
      expect(said()).toEqual([counted(0)]);
    });

    it("says the place of a new dhikr, with a count it already has", async () => {
      const { view } = await renderFocus({ count: 0 });
      await show(view, { place: PLACE + 1, count: 0 });
      await show(view, { place: PLACE + 2, count: 7 });
      expect(said()).toEqual([
        placeLine(PLACE + 1),
        t("a11y.join", { first: placeLine(PLACE + 2), second: counted(7) }),
      ]);
    });

    it("leaves a count audio made unsaid once audio stops", async () => {
      const { view } = await renderFocus({ count: 4, audioOwnsCount: true });
      await show(view, { count: 6, audioOwnsCount: true });
      await show(view, { count: 6 });
      expect(said()).toEqual([]);
    });

    it("says the place alone of a dhikr the audio counts", async () => {
      const { view } = await renderFocus({ count: 0 });
      await show(view, { place: PLACE + 1, count: 2, audioOwnsCount: true });
      expect(said()).toEqual([placeLine(PLACE + 1)]);
    });

    it("says a count made by hand after one audio made", async () => {
      const { view } = await renderFocus({ count: 4 });
      await show(view, { count: 5 });
      await show(view, { count: 6, audioOwnsCount: true });
      await show(view, { count: 6 });
      await show(view, { count: 5 });
      expect(said()).toEqual([counted(5), counted(5)]);
    });

    it("does not say the count again when the edge line goes", async () => {
      const { view, touch } = await renderFocus({ place: TOTAL - 1, count: 4 });
      await show(view, { place: TOTAL - 1, count: 5 });
      await dragSide(touch, -300);
      await wait(FOCUS_TIMING.EDGE_MESSAGE_MS);
      expect(said()).toEqual([counted(5), t("athkar.session.lastThikr")]);
    });

    it("leaves the counts audio adds unsaid", async () => {
      const { view } = await renderFocus({ count: 4, audioOwnsCount: true });
      await show(view, { count: 5, audioOwnsCount: true });
      await show(view, { count: 6, audioOwnsCount: true });
      expect(said()).toEqual([]);
    });
  });

  it("counts a tap and steps on a side drag", async () => {
    const { props, touch } = await renderFocus();
    await tap(touch);
    expect(props.session.add).toHaveBeenCalledTimes(1);
    await dragSide(touch, -300);
    expect(props.onStep).toHaveBeenCalledWith(STEP.NEXT);
  });

  it("brings the place up when the dhikr changes, then back to rest", async () => {
    const { view } = await renderFocus();
    const place = () => screen.getByTestId(FOCUS_STAGE_PART.PLACE, hidden);
    expect(place()).toHaveStyle({ opacity: FOCUS_PLACE_REST });
    await view.rerender(<ClassicFocus {...propsOf({ place: PLACE + 1 })} />);
    expect(place()).toHaveStyle({ opacity: 1 });
    const figures = `${LTR_ISOLATE.OPEN}${PLACE + 2} / ${TOTAL}${LTR_ISOLATE.CLOSE}`;
    expect(within(place()).getByText(figures, hidden)).toBeOnTheScreen();
    expect(
      within(place()).getByTestId(POSITION_PART[MARK_STATE.CURRENT], hidden)
    ).toBeOnTheScreen();
    await wait(FOCUS_TIMING.POSITION_MS);
    expect(place()).toHaveStyle({ opacity: FOCUS_PLACE_REST });
  });

  it("says the last dhikr is the last, for a while", async () => {
    const { touch } = await renderFocus({ place: TOTAL - 1 });
    const last = t("athkar.session.lastThikr");
    await dragSide(touch, -300);
    expect(screen.getByText(last, hidden)).toBeOnTheScreen();
    await wait(FOCUS_TIMING.EDGE_MESSAGE_MS);
    expect(screen.queryByText(last, hidden)).toBeNull();
  });

  it("drops the line when the place moves", async () => {
    const { touch, view } = await renderFocus({ place: TOTAL - 1 });
    await dragSide(touch, -300);
    await view.rerender(<ClassicFocus {...propsOf({ place: TOTAL - 2 })} />);
    expect(screen.queryByText(t("athkar.session.lastThikr"), hidden)).toBeNull();
  });

  it("leaves the line dropped when the place comes back", async () => {
    const { touch, view } = await renderFocus({ place: TOTAL - 1 });
    await dragSide(touch, -300);
    expect(screen.getByText(t("athkar.session.lastThikr"), hidden)).toBeOnTheScreen();
    await view.rerender(<ClassicFocus {...propsOf({ place: TOTAL - 2 })} />);
    await view.rerender(<ClassicFocus {...propsOf({ place: TOTAL - 1 })} />);
    expect(screen.queryByText(t("athkar.session.lastThikr"), hidden)).toBeNull();
  });

  it("keeps the line for its full time after a second try", async () => {
    const { touch } = await renderFocus({ place: TOTAL - 1 });
    const last = t("athkar.session.lastThikr");
    await dragSide(touch, -300);
    await wait(FOCUS_TIMING.EDGE_MESSAGE_MS - 100);
    await dragSide(touch, -300);
    await wait(FOCUS_TIMING.EDGE_MESSAGE_MS - 100);
    expect(screen.getByText(last, hidden)).toBeOnTheScreen();
    await wait(100);
    expect(screen.queryByText(last, hidden)).toBeNull();
  });

  it("shows the place with the line", async () => {
    const { touch } = await renderFocus({ place: TOTAL - 1 });
    await dragSide(touch, -300);
    expect(screen.getByTestId(FOCUS_STAGE_PART.PLACE, hidden)).toHaveStyle({ opacity: 1 });
  });

  it("says the first dhikr is the first", async () => {
    const { touch } = await renderFocus({ place: 0 });
    await dragSide(touch, 300);
    expect(screen.getByText(t("athkar.focus.firstThikr"), hidden)).toBeOnTheScreen();
  });

  it("keeps the first-visit hint through taps, until the first move to another dhikr", async () => {
    const { props, view, touch } = await renderFocus({}, { hintSeen: false });
    const sides = () => screen.getByTestId(FOCUS_HINT_PART.SIDES, hidden);
    expect(sides()).toHaveStyle({ opacity: 1 });
    expect(screen.getByTestId(FOCUS_HINT_PART.GESTURES, hidden)).toHaveStyle({ opacity: 1 });
    await tap(touch);
    await tap(touch);
    expect(sides()).toHaveStyle({ opacity: 1 });
    expect(props.onHintSeen).not.toHaveBeenCalled();

    await view.rerender(<ClassicFocus {...props} session={sessionOf({ place: PLACE + 1 })} />);
    expect(sides()).toHaveStyle({ opacity: 0 });
    expect(props.onHintSeen).toHaveBeenCalledTimes(1);

    await view.rerender(<ClassicFocus {...props} session={sessionOf({ place: PLACE })} />);
    expect(sides()).toHaveStyle({ opacity: 0 });
    expect(props.onHintSeen).toHaveBeenCalledTimes(1);
  });

  it("keeps the hint while the session is still loading its place", async () => {
    const props = propsOf({}, { hintSeen: false });
    const view = await renderWithTheme(
      <ClassicFocus {...props} session={{ ...props.session, current: null, index: null }} />
    );
    await view.rerender(<ClassicFocus {...props} />);
    expect(screen.getByTestId(FOCUS_HINT_PART.SIDES, hidden)).toHaveStyle({ opacity: 1 });
    expect(props.onHintSeen).not.toHaveBeenCalled();
  });

  it("draws no side marks when no move is possible, and keeps the gesture marks", async () => {
    const props = propsOf({}, { hintSeen: false });
    const session = { ...props.session, canStep: { previous: false, next: false } };
    await renderWithTheme(<ClassicFocus {...props} session={session} />);
    expect(screen.queryByTestId(FOCUS_HINT_PART.SIDES, hidden)).toBeNull();
    expect(screen.getByTestId(FOCUS_HINT_PART.GESTURES, hidden)).toHaveStyle({ opacity: 1 });
  });

  it("marks only the side a move can go to", async () => {
    const props = propsOf({}, { hintSeen: false });
    const session = { ...props.session, canStep: { previous: true, next: false } };
    await renderWithTheme(<ClassicFocus {...props} session={session} />);
    const sides = within(screen.getByTestId(FOCUS_HINT_PART.SIDES, hidden));
    expect(sides.getByText(t("athkar.audio.previous"), hidden)).toBeOnTheScreen();
    expect(sides.queryByText(t("athkar.focus.next"), hidden)).toBeNull();
  });

  // The marks sit on the line under the position marks, which run edge to edge.
  it("sets the side marks apart from the position marks", async () => {
    const props = propsOf({}, { hintSeen: false });
    await renderWithTheme(<ClassicFocus {...props} />);
    const row = screen.getByTestId(FOCUS_HINT_PART.SIDES, hidden).parent;
    expect(row).toHaveStyle({ marginTop: expect.any(Number) });
    expect(StyleSheet.flatten(row?.props.style).marginTop).toBeGreaterThan(0);
  });

  it("shows no hint once it has been seen", async () => {
    await renderFocus();
    expect(screen.queryByTestId(FOCUS_HINT_PART.SIDES, hidden)).toBeNull();
  });

  it("says a finished dhikr is complete", async () => {
    await renderFocus({ count: TARGET });
    expect(screen.getByText(t("athkar.session.thikrDone"), hidden)).toBeOnTheScreen();
  });

  it("leaves long text whole, in a view that scrolls", async () => {
    await renderFocus();
    expect(screen.getByText(textOf(PLACE), hidden).props.numberOfLines).toBeUndefined();
    expect(screen.getByTestId(FOCUS_STAGE_PART.TEXT_SCROLL, hidden)).toBeOnTheScreen();
  });
  describe("long text", () => {
    const SPACE = 400;
    const layout = (height: number) => ({
      nativeEvent: { layout: { x: 0, y: 0, width: 390, height } },
    });
    const scroll = () => screen.getByTestId(FOCUS_STAGE_PART.TEXT_SCROLL, hidden);
    const text = () => screen.getByTestId(FOCUS_STAGE_PART.TEXT, hidden);
    const measure = async (first: () => void, second: () => void) => {
      await act(first);
      await act(second);
    };
    const space = () => fireEvent(scroll(), "layout", layout(SPACE));
    const lines = (height: number) => () => fireEvent(text(), "layout", layout(height));

    test("text that fits does not scroll", async () => {
      await renderFocus();
      await measure(lines(SPACE / 2), space);
      expect(scroll().props.scrollEnabled).toBe(false);
    });

    test.each([
      ["its space is measured first", true],
      ["its lines are measured first", false],
    ])("text taller than its space scrolls when %s", async (_name, spaceFirst) => {
      await renderFocus();
      const tall = lines(SPACE * 2);
      await measure(spaceFirst ? space : tall, spaceFirst ? tall : space);
      expect(scroll().props.scrollEnabled).toBe(true);
    });

    test("text taller than its space scrolls when both are measured at once", async () => {
      await renderFocus();
      // One batch, as a device delivers them.
      const [onSpace, onLines] = [scroll().props.onLayout, text().props.onLayout];
      await act(() => {
        onSpace(layout(SPACE));
        onLines(layout(SPACE * 2));
      });
      expect(scroll().props.scrollEnabled).toBe(true);
    });

    describe("on a large window", () => {
      const sizeOf = () =>
        StyleSheet.flatten(screen.getByText(textOf(PLACE), hidden).props.style).fontSize;
      const shown = () => StyleSheet.flatten(scroll().props.style).opacity ?? 1;
      beforeEach(() => setWindow(WINDOWS.duoInner));
      afterEach(() => setWindow(PHONE));

      test("text that fits keeps the large size", async () => {
        await renderFocus();
        const large = sizeOf();
        expect(shown()).toBe(0);
        await measure(space, lines(SPACE / 2));
        expect(sizeOf()).toBe(large);
        expect(shown()).toBe(1);
        expect(scroll().props.scrollEnabled).toBe(false);
      });

      test("text taller than its space takes a smaller size, and scrolls at the least", async () => {
        await renderFocus();
        const large = sizeOf();
        await measure(space, lines(SPACE * 2));
        expect(sizeOf()).toBeLessThan(large);
        expect(scroll().props.scrollEnabled).toBe(false);
        // Each smaller size reports its own lines.
        const smaller = FOCUS_SIZES[ATHKAR_TIER.MID].text.length - 1;
        for (let i = 0; i < smaller; i += 1) await act(lines(SPACE * 1.5));
        expect(scroll().props.scrollEnabled).toBe(true);
        expect(shown()).toBe(1);
      });

      test("text too tall at its least size takes the room under the count, and keeps it", async () => {
        const under = () =>
          StyleSheet.flatten(screen.getByTestId(FOCUS_STAGE_PART.FOOT, hidden).props.style)
            .paddingBottom;
        await renderFocus();
        const lifted = under();
        await measure(space, lines(SPACE * 2));
        expect(under()).toBe(lifted);
        const smaller = FOCUS_SIZES[ATHKAR_TIER.MID].text.length - 1;
        for (let i = 0; i < smaller; i += 1) await act(lines(SPACE * 1.5));
        expect(under()).toBeLessThan(lifted);
        // The room it gained holds the text, and is not given back.
        const roomier = () => fireEvent(scroll(), "layout", layout(SPACE * 1.5));
        await act(roomier);
        expect(scroll().props.scrollEnabled).toBe(false);
        expect(under()).toBeLessThan(lifted);
      });
    });

    test("text that grows to fill its space still does not scroll", async () => {
      await renderFocus();
      await measure(space, lines(SPACE));
      expect(scroll().props.scrollEnabled).toBe(false);
    });

    test("a group's next text takes no measure from the text before it", async () => {
      const { view } = await renderFocus({ texts: GROUP, count: 0 });
      await measure(space, lines(SPACE * 2));
      await view.rerender(<ClassicFocus {...propsOf({ texts: GROUP, count: 1 })} />);
      expect(scroll().props.scrollEnabled).toBe(false);
    });

    test("a new text waits for its own lines, not the last text's", async () => {
      const { view } = await renderFocus({ texts: GROUP, count: 0 });
      await measure(space, lines(SPACE * 2));
      await view.rerender(<ClassicFocus {...propsOf({ texts: GROUP, count: 1 })} />);
      await act(space);
      expect(scroll().props.scrollEnabled).toBe(false);
    });

    test("a drag down on text not yet measured undoes nothing", async () => {
      const { props, touch } = await renderFocus();
      const pager = screen.getByTestId(FOCUS_STAGE_PART.PAGER, hidden);
      await act(() => fireEvent(pager, "layout", layout(SPACE)));
      const at = { ...STILL, translationY: FOCUS_GESTURE.UNDO_AT + 6 };
      const dragDown = async () => {
        await act(() => touch.begin(STILL));
        await act(() => touch.activate(at));
        await act(() => touch.update(at));
        await act(() => touch.end(at));
      };
      await dragDown();
      expect(props.session.undo).not.toHaveBeenCalled();
      await measure(space, lines(SPACE / 2));
      await dragDown();
      expect(props.session.undo).toHaveBeenCalledTimes(1);
    });
  });
});
