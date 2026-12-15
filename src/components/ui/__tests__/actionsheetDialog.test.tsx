import { StyleSheet, Text } from "react-native";
import { cancelAnimation, ReduceMotion, withSpring, withTiming } from "react-native-reanimated";
import { act, fireEvent, screen } from "@testing-library/react-native";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";
import { getTokenValue } from "tamagui";

import {
  ACTIONSHEET_PART,
  Actionsheet,
  ActionsheetContent,
  ActionsheetTitle,
  CLOSED_INDEX,
} from "@/components/ui/actionsheet";
import { KEYBOARD_SPRING } from "@/components/ui/actionsheet/internal";
import { SCREEN_GUTTER } from "@/components/ui/screen-content";
import { STICKY_ACTION_PART, StickyActionBar } from "@/components/ui/sticky-action-bar";
import { EXPANDED_WIDTH } from "@/constants/ExpandedWidth";
import { SHEET_CHROME_PART } from "@/constants/SheetChrome";
import { STICKY_ACTION_STATE } from "@/constants/StickyActionBar";
import { DEVICE_CLASS, resolveDeviceClass } from "@/hooks/useDeviceClass";
import {
  holdSheetsLeaving,
  holdSheetsRising,
  KEYBOARD_BLUR_BEHAVIOR,
  modalProps,
  panSheet,
  placeDetents,
  showKeyboard,
} from "@/test-helpers/bottomSheetMock";
import { DYNAMIC_ISLAND_INSETS } from "@/test-helpers/safeAreaInsets";
import { renderWithTheme } from "@/test-helpers/theme";
import { PHONE, WINDOWS, WINDOW_ROWS, cappedSpan, setWindow } from "@/test-helpers/window";

jest.mock("@gorhom/bottom-sheet", () => jest.requireActual("@/test-helpers/bottomSheetMock"));
jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
let mockReduced = false;
jest.mock("@/hooks/useReducedMotion", () => ({ useReducedMotion: () => mockReduced }));
beforeEach(() => {
  mockReduced = false;
});
// Reads the insets a dialog hands its content, as the library's hook does.
jest.mock("react-native-safe-area-context", () => {
  const actual = jest.requireActual("react-native-safe-area-context");
  const { use } = jest.requireActual("react");
  const { DYNAMIC_ISLAND_INSETS } = jest.requireActual("@/test-helpers/safeAreaInsets");
  return {
    ...actual,
    useSafeAreaInsets: () => use(actual.SafeAreaInsetsContext) ?? DYNAMIC_ISLAND_INSETS,
  };
});

type Window = { width: number; height: number };

const TITLE = "Fajr";
const GUTTER = getTokenValue(SCREEN_GUTTER, "space");

const sheetProps = () => {
  const props = modalProps.mock.lastCall?.[0];
  if (!props) throw new Error("no sheet rendered");
  return props;
};

const bodyStyle = () => StyleSheet.flatten(sheetProps().style) ?? {};
const topInset = () => sheetProps().topInset ?? 0;
const sideMargins = (each: number) => ({ marginStart: each, marginEnd: each });

type SheetProps = { snapPoints?: number[]; footer?: React.ReactNode; isOpen?: boolean };

const Sheet = ({ snapPoints, footer, isOpen = true }: SheetProps) => (
  <Actionsheet isOpen={isOpen} fitContent={!snapPoints} snapPoints={snapPoints} footer={footer}>
    <ActionsheetContent>
      <ActionsheetTitle>
        <Text>{TITLE}</Text>
      </ActionsheetTitle>
    </ActionsheetContent>
  </Actionsheet>
);

const renderSheet = (props: { snapPoints?: number[]; isRTL?: boolean } = {}) =>
  renderWithTheme(<Sheet snapPoints={props.snapPoints} />, { isRTL: props.isRTL });

const isExpanded = (window: Window) => resolveDeviceClass(window) === DEVICE_CLASS.EXPANDED;

/** gorhom's container: the window less the insets above and below it. */
const containerHeight = (window: Window) =>
  window.height - topInset() - (sheetProps().bottomInset ?? 0);

// gorhom's frame starts at the container; animatedPosition adds the top inset.
let provided = 0;
const moveTo = (position: number) =>
  act(() => {
    provided = position + topInset();
    sheetProps().animatedPosition?.set(provided);
  });

/** The sheet's top edge in the window, lift included. */
const visualTop = () => provided + Number(bodyStyle().marginTop ?? 0);

/** gorhom draws the background the height of the sheet. */
const measure = (height: number) =>
  act(() =>
    fireEvent(screen.getByTestId(SHEET_CHROME_PART.BACKGROUND), "layout", {
      nativeEvent: { layout: { x: 0, y: 0, width: 0, height } },
    })
  );

/** gorhom's closed position: past the container by the bottom inset. */
const closedAt = (window: Window) => containerHeight(window) + (sheetProps().bottomInset ?? 0);

/** The first rise, from where gorhom mounts a sheet: the window's height. */
const riseTo = async (window: Window, height: number) => {
  const rest = containerHeight(window) - height;
  placeDetents({ highest: rest, closed: closedAt(window) });
  await act(() => sheetProps().onAnimate?.(CLOSED_INDEX, 0, window.height, rest));
  await moveTo(rest);
  return rest;
};

const centredBy = (window: Window, height: number) =>
  Math.abs(visualTop() - (window.height - height) / 2);

/** A dialog's foot clears the taller bar by the gap its top keeps. */
const expectDialogBottom = (insets: { top: number; bottom: number }) => {
  const gap = topInset() - insets.top;
  const bottom = sheetProps().bottomInset ?? 0;
  expect(bottom).toBeGreaterThanOrEqual(topInset());
  expect(bottom - Math.max(insets.top, insets.bottom)).toBe(gap);
};

// A closing scrim leaves the reader's tree, so the lookup reaches past it.
const scrimOpacity = () =>
  StyleSheet.flatten(
    screen.getByTestId(ACTIONSHEET_PART.SCRIM, { includeHiddenElements: true }).props.style
  ).opacity;

const RTL_ROWS = WINDOW_ROWS.flatMap((window) => [false, true].map((isRTL) => ({ window, isRTL })));

describe("Actionsheet on every window", () => {
  it.each(RTL_ROWS)(
    "$window.name $window.orientation ($window.width x $window.height), RTL $isRTL",
    async ({ window, isRTL }) => {
      await setWindow(window);
      await renderSheet({ isRTL });

      const expanded = isExpanded(window);
      expect(Boolean(sheetProps().detached)).toBe(expanded);
      // A dialog keeps the layer's modal flag, so a reader stays inside it.
      expect(screen.getByTestId(ACTIONSHEET_PART.LAYER)).toHaveProp(
        "accessibilityViewIsModal",
        true
      );
      if (!expanded) {
        expect(bodyStyle()).not.toHaveProperty("marginHorizontal");
        expect(sheetProps().keyboardBlurBehavior).toBeUndefined();
        expect(sheetProps().bottomInset).toBeUndefined();
        return;
      }
      // A dialog keeps the grabber and the drag down to close.
      expect(sheetProps().enablePanDownToClose).toBe(true);
      expect(
        screen.getByTestId(ACTIONSHEET_PART.GRABBER, { includeHiddenElements: true })
      ).toBeTruthy();
      const { width } = cappedSpan(window, EXPANDED_WIDTH.DIALOG, GUTTER);
      // Equal margins centre the dialog in either direction.
      expect(bodyStyle()).toMatchObject(sideMargins((window.width - width) / 2));
      expectDialogBottom(DYNAMIC_ISLAND_INSETS);
      // The keyboard's blur returns a dialog to its detent, so it centres again.
      expect(sheetProps().keyboardBlurBehavior).toBe(KEYBOARD_BLUR_BEHAVIOR.restore);
    }
  );
});

const EXPANDED_ROWS = WINDOW_ROWS.filter(isExpanded);

describe("Actionsheet as a dialog", () => {
  it.each(EXPANDED_ROWS)(
    "rests centred on $name $orientation ($width x $height)",
    async (window) => {
      await setWindow(window);
      await renderSheet();
      const height = containerHeight(window) / 3;
      await measure(height);

      await riseTo(window, height);

      expect(centredBy(window, height)).toBeLessThanOrEqual(0.5);
    }
  );

  it.each(EXPANDED_ROWS)("rests centred on its detent on $name $orientation", async (window) => {
    await setWindow(window);
    await renderSheet({ snapPoints: [50] });
    const height = window.height / 2;

    await riseTo(window, height);

    expect(centredBy(window, height)).toBeLessThanOrEqual(0.5);
  });

  // Under Reduce Motion gorhom lands the open at once and reports no move.
  it.each([false, true])(
    "centres on an open gorhom reports no move for (reduced %s)",
    async (reduced) => {
      mockReduced = reduced;
      const window = WINDOWS.tabletLarge;
      await setWindow(window);
      await renderSheet();
      const height = containerHeight(window) / 3;
      await measure(height);
      const rest = containerHeight(window) - height;
      placeDetents({ highest: rest, closed: closedAt(window) });

      await moveTo(rest);

      expect(centredBy(window, height)).toBeLessThanOrEqual(0.5);
    }
  );

  // gorhom reports the open's move as it starts, and the settle as it ends.
  it("lifts as the open's move starts, before it settles", async () => {
    const window = WINDOWS.tabletLarge;
    await setWindow(window);
    holdSheetsRising(true);
    try {
      await renderSheet();
      const height = containerHeight(window) / 3;
      await measure(height);

      await riseTo(window, height);

      expect(centredBy(window, height)).toBeLessThanOrEqual(0.5);
    } finally {
      holdSheetsRising(false);
    }
  });

  // A caught close sent to another detent never climbs back to the one it left.
  it("lifts again when a caught close goes on to another detent", async () => {
    const window = WINDOWS.tabletLarge;
    await setWindow(window);
    await renderSheet({ snapPoints: [25, 50] });
    const height = window.height / 4;
    // A dialog takes one snap point: the first.
    expect(sheetProps().snapPoints).toEqual([height]);
    const rest = await riseTo(window, height);
    const closed = closedAt(window);
    await act(() => sheetProps().onAnimate?.(1, CLOSED_INDEX, rest, closed));
    await moveTo(closed);

    await act(() => sheetProps().onAnimate?.(1, 0, closed, rest));
    await moveTo(rest);

    expect(centredBy(window, height)).toBeLessThanOrEqual(0.5);
  });

  // gorhom moves a resized sheet on its own timing; the lift must not glide.
  it("starts no motion of its own when its content changes height", async () => {
    const window = WINDOWS.tabletLarge;
    await setWindow(window);
    await renderSheet();
    await measure(500);
    await riseTo(window, 500);
    jest.mocked(withSpring).mockClear();
    jest.mocked(withTiming).mockClear();

    await measure(200);

    expect(withSpring).not.toHaveBeenCalled();
    expect(withTiming).not.toHaveBeenCalled();
  });

  // A hand dragging the dialog moves it as far as the finger moves.
  it.each(EXPANDED_ROWS)("follows a drag point for point on $name $orientation", async (window) => {
    await setWindow(window);
    await renderSheet();
    const height = containerHeight(window) / 3;
    await measure(height);
    const rest = await riseTo(window, height);
    const before = visualTop();

    await moveTo(rest + 40);

    expect(visualTop() - before).toBeCloseTo(40);
  });

  it.each(EXPANDED_ROWS)("drops its lift as it closes on $name $orientation", async (window) => {
    await setWindow(window);
    await renderSheet();
    const height = containerHeight(window) / 3;
    await measure(height);
    const rest = await riseTo(window, height);

    const closed = closedAt(window);
    await act(() => sheetProps().onAnimate?.(0, CLOSED_INDEX, rest, closed));
    await moveTo(closed);

    expect(Number(bodyStyle().marginTop ?? 0)).toBeCloseTo(0);
    expect(visualTop()).toBeGreaterThanOrEqual(window.height);
  });

  // gorhom reports nothing when a caught close springs back to its detent.
  it("lifts again once a caught close climbs back to its detent", async () => {
    const window = WINDOWS.tabletLarge;
    await setWindow(window);
    await renderSheet();
    const height = containerHeight(window) / 3;
    await measure(height);
    const rest = await riseTo(window, height);
    const closed = closedAt(window);

    await act(() => sheetProps().onAnimate?.(0, CLOSED_INDEX, rest, closed));
    await act(() => sheetProps().animatedIndex?.set(0));
    await moveTo(rest);

    expect(centredBy(window, height)).toBeLessThanOrEqual(0.5);
  });

  // The keyboard pushes the sheet past its detent; its top stays on screen.
  it.each(EXPANDED_ROWS)(
    "keeps its top inside the window when pushed up on $name $orientation",
    async (window) => {
      await setWindow(window);
      await renderSheet();
      await measure(containerHeight(window) / 3);
      await riseTo(window, containerHeight(window) / 3);

      await moveTo(0);

      expect(visualTop()).toBeGreaterThanOrEqual(topInset());
    }
  );

  it.each(EXPANDED_ROWS)(
    "caps a tall detent at its own height on $name $orientation",
    async (window) => {
      await setWindow(window);
      await renderSheet({ snapPoints: [95] });

      for (const point of sheetProps().snapPoints ?? []) {
        expect(point).toBeLessThanOrEqual(containerHeight(window));
      }
    }
  );

  // gorhom re-sizes a content-sized sheet at the same index and reports no move.
  it("recentres when its content changes height while open", async () => {
    const window = WINDOWS.tabletLarge;
    await setWindow(window);
    await renderSheet();
    await measure(500);
    await riseTo(window, 500);

    await measure(200);
    await moveTo(containerHeight(window) - 200);

    expect(centredBy(window, 200)).toBeLessThanOrEqual(0.5);
  });

  // A rotation or a split view changes the width under an open dialog.
  it.each([
    ["turned upright", WINDOWS.tabletLargeTurned, WINDOWS.tabletLarge],
    ["narrowed to a split view", WINDOWS.tabletLargeTurned, { width: 678, height: 1024 }],
  ])("keeps its width rule when %s while open", async (_, from, to) => {
    await setWindow(from);
    await renderSheet();

    await setWindow(to);

    const { width } = cappedSpan(to, EXPANDED_WIDTH.DIALOG, GUTTER);
    expect(bodyStyle()).toMatchObject(sideMargins((to.width - width) / 2));
  });

  it("recentres when the window changes height while open", async () => {
    await setWindow(WINDOWS.tabletLargeTurned);
    await renderSheet({ snapPoints: [50] });
    await riseTo(WINDOWS.tabletLargeTurned, WINDOWS.tabletLargeTurned.height / 2);

    const window = WINDOWS.tabletLarge;
    await setWindow(window);
    await moveTo(containerHeight(window) - window.height / 2);

    expect(centredBy(window, window.height / 2)).toBeLessThanOrEqual(0.5);
  });

  // A bottom bar taller than the top inset sets the foot's margin.
  it("keeps clear of a bottom bar taller than the top inset", async () => {
    const window = WINDOWS.tabletLarge;
    const insets = { top: 24, right: 0, bottom: 60, left: 0 };
    await setWindow(window);
    await renderWithTheme(
      <SafeAreaInsetsContext value={insets}>
        <Sheet />
      </SafeAreaInsetsContext>
    );
    const height = containerHeight(window) / 3;
    await measure(height);

    await riseTo(window, height);

    expectDialogBottom(insets);
    expect(sheetProps().bottomInset).toBeGreaterThan(topInset());
    expect(visualTop() - topInset()).toBeCloseTo((containerHeight(window) - height) / 2);
  });

  // gorhom stands a dialog on the keyboard; the dialog drops its lift there.
  describe("with the keyboard up", () => {
    const opened = async (window: Window = WINDOWS.tabletLarge) => {
      await setWindow(window);
      await renderSheet();
      const height = containerHeight(window) / 4;
      await measure(height);
      const rest = await riseTo(window, height);
      return { window, height, rest, keyboard: containerHeight(window) / 3 };
    };

    /** The system reports the keyboard, then gorhom moves the sheet for it. */
    const typeIn = async (rest: number, keyboard: number) => {
      await act(() => showKeyboard(keyboard));
      await moveTo(rest - keyboard);
    };

    const drawnLift = () => 0 - Number(bodyStyle().marginTop ?? 0);

    it.each(EXPANDED_ROWS)("rests on the keyboard on $name $orientation", async (window) => {
      const { height, rest, keyboard } = await opened(window);

      await typeIn(rest, keyboard);

      expect(drawnLift()).toBe(0);
      expect(visualTop() + height).toBeCloseTo(topInset() + containerHeight(window) - keyboard);
    });

    // The mock's keyboard reports gorhom's own "keyboard" curve, a spring.
    it.each([
      [false, ReduceMotion.Never],
      [true, ReduceMotion.Always],
    ])("drops its lift on the keyboard's curve (reduced %s)", async (reduced, reduceMotion) => {
      mockReduced = reduced;
      const { keyboard } = await opened();
      jest.mocked(withSpring).mockClear();

      await act(() => showKeyboard(keyboard));

      expect(withSpring).toHaveBeenLastCalledWith(0, { ...KEYBOARD_SPRING, reduceMotion });
    });

    // An iPad's hardware keyboard reports shown with no height; gorhom stays put.
    it("stays centred for a keyboard with no height", async () => {
      const { window, height } = await opened();

      await act(() => showKeyboard(0, { shown: true }));

      expect(centredBy(window, height)).toBeLessThanOrEqual(0.5);
    });

    it("centres again as the keyboard hides", async () => {
      const { window, height, rest, keyboard } = await opened();
      await typeIn(rest, keyboard);

      await act(() => showKeyboard(0));
      await moveTo(rest);

      expect(centredBy(window, height)).toBeLessThanOrEqual(0.5);
    });

    // gorhom does not move a held sheet for the keyboard; nor does the lift.
    it("holds its lift still under a hand as the keyboard hides", async () => {
      const { window, height, rest, keyboard } = await opened();
      await typeIn(rest, keyboard);
      await act(() => panSheet.start());
      jest.mocked(withSpring).mockClear();
      jest.mocked(withTiming).mockClear();

      await act(() => showKeyboard(0));

      expect(withSpring).not.toHaveBeenCalled();
      expect(withTiming).not.toHaveBeenCalled();
      expect(drawnLift()).toBe(0);

      await act(() => panSheet.end(false));
      await moveTo(rest);
      expect(centredBy(window, height)).toBeLessThanOrEqual(0.5);
    });

    // gorhom keeps the keyboard's spot when the hand ends at or above its start.
    it("draws no lift where a gone keyboard left it, until a drag down", async () => {
      const { window, height, rest, keyboard } = await opened();
      await typeIn(rest, keyboard);
      await act(() => panSheet.start());
      await act(() => showKeyboard(0));

      await act(() => panSheet.end(false, { up: true }));
      expect(drawnLift()).toBe(0);

      await act(() => panSheet.start());
      await act(() => panSheet.end(false));
      await moveTo(rest);
      expect(centredBy(window, height)).toBeLessThanOrEqual(0.5);
    });

    // gorhom snaps a held sheet to its detent, not onto a keyboard shown meanwhile.
    it("centres when the keyboard showed under a hand", async () => {
      const { window, height, rest, keyboard } = await opened();
      await act(() => panSheet.start());
      await act(() => showKeyboard(keyboard));

      await act(() => panSheet.end(false));
      await moveTo(rest);

      expect(centredBy(window, height)).toBeLessThanOrEqual(0.5);
    });

    it("follows the keyboard after a hand lets go", async () => {
      const { rest, keyboard } = await opened();
      await act(() => panSheet.start());
      await act(() => panSheet.end(false));
      await moveTo(rest);

      await typeIn(rest, keyboard);

      expect(drawnLift()).toBe(0);
    });

    // gorhom removes the sheet without reporting the keyboard's hide.
    it("centres on the next open after a close on the keyboard", async () => {
      const { window, height, rest, keyboard } = await opened();
      await typeIn(rest, keyboard);
      await act(() => fireEvent.press(screen.getByTestId(ACTIONSHEET_PART.SCRIM)));
      await screen.rerender(<Sheet isOpen={false} />);

      await screen.rerender(<Sheet />);
      await measure(height);
      await riseTo(window, height);

      expect(centredBy(window, height)).toBeLessThanOrEqual(0.5);
    });

    // gorhom keeps a temporary spot for it, at the detent itself.
    it("stays centred after a pan with a keyboard of no height", async () => {
      const { window, height } = await opened();
      await act(() => showKeyboard(0, { shown: true }));

      await act(() => panSheet.start());
      await act(() => panSheet.end(false, { up: true }));

      expect(centredBy(window, height)).toBeLessThanOrEqual(0.5);
    });

    // A close leaves no hold on the keyboard rule for the next open.
    it("follows the keyboard on the next open after a close", async () => {
      const { window, height, rest, keyboard } = await opened();
      await act(() => fireEvent.press(screen.getByTestId(ACTIONSHEET_PART.SCRIM)));
      await screen.rerender(<Sheet isOpen={false} />);
      holdSheetsRising(true);
      try {
        await screen.rerender(<Sheet />);
        await measure(height);
        placeDetents({ highest: rest, closed: closedAt(window) });
        await moveTo(rest);
        await typeIn(rest, keyboard);

        await act(() => showKeyboard(0));
        await moveTo(rest);
      } finally {
        holdSheetsRising(false);
      }

      expect(centredBy(window, height)).toBeLessThanOrEqual(0.5);
    });

    it("follows a drag point for point, and rests on the keyboard after", async () => {
      const { rest, keyboard } = await opened();
      await typeIn(rest, keyboard);
      const before = visualTop();

      await act(() => panSheet.start());
      await moveTo(rest - keyboard + 40);
      expect(visualTop() - before).toBeCloseTo(40);

      // Back at its start: gorhom keeps the keyboard's spot and the keyboard.
      await moveTo(rest - keyboard);
      await act(() => panSheet.end(false, { up: true }));
      expect(drawnLift()).toBe(0);
    });

    it("stays down when the keyboard hides during a close", async () => {
      const { rest, keyboard } = await opened();
      await typeIn(rest, keyboard);
      await act(() => panSheet.start());
      await act(() => panSheet.end(true));

      await act(() => showKeyboard(0));

      expect(drawnLift()).toBe(0);
    });

    it("leaves a phone's sheet where gorhom puts it", async () => {
      await setWindow(PHONE);
      await renderSheet();
      await measure(200);
      const rest = await riseTo(PHONE, 200);

      await typeIn(rest, 300);

      expect(drawnLift()).toBe(0);
      expect(visualTop()).toBeCloseTo(rest - 300 + topInset());
    });
  });

  // gorhom reports no move toward closed before a sheet first settles.
  describe("closed while it first rises", () => {
    beforeEach(() => holdSheetsLeaving(true));
    afterEach(() => holdSheetsLeaving(false));

    const rising = async () => {
      const window = WINDOWS.tabletLarge;
      await setWindow(window);
      await renderSheet();
      const height = containerHeight(window) / 3;
      await measure(height);
      await riseTo(window, height);
      return window;
    };

    const expectGone = async (window: Window) => {
      await moveTo(closedAt(window));
      expect(Number(bodyStyle().marginTop ?? 0)).toBeCloseTo(0);
      expect(visualTop()).toBeGreaterThanOrEqual(window.height);
      expect(scrimOpacity()).toBe(0);
    };

    it("drops its lift on a tap of the scrim", async () => {
      const window = await rising();

      await act(() => fireEvent.press(screen.getByTestId(ACTIONSHEET_PART.SCRIM)));

      await expectGone(window);
    });

    it("drops its lift when its opener closes it", async () => {
      const window = await rising();

      await screen.rerender(<Sheet isOpen={false} />);

      await expectGone(window);
    });

    it("drops its lift when a pan sends it closed", async () => {
      const window = await rising();

      await act(() => panSheet.start());
      await act(() => panSheet.end(true));

      await expectGone(window);
    });

    // Under Reduce Motion gorhom lands the sheet in the release: no move.
    it("drops its lift when a pan lands it closed at once", async () => {
      await rising();

      await act(() => panSheet.start());
      await act(() => panSheet.end(true, { atOnce: true }));

      expect(Number(bodyStyle().marginTop ?? 0)).toBeCloseTo(0);
      expect(scrimOpacity()).toBe(0);
    });
  });

  // gorhom reports nothing when a caught close goes back to the detent it left.
  describe("a close a hand catches", () => {
    const closing = async () => {
      const window = WINDOWS.tabletLarge;
      await setWindow(window);
      await renderSheet();
      const height = containerHeight(window) / 3;
      await measure(height);
      const rest = await riseTo(window, height);
      await act(() => sheetProps().onAnimate?.(0, CLOSED_INDEX, rest, closedAt(window)));
      return { window, height, rest };
    };

    it("holds the lift still under the hand", async () => {
      await closing();
      jest.mocked(cancelAnimation).mockClear();

      await act(() => panSheet.start());

      // The lift and the scrim each stop where they are.
      const stopped = jest.mocked(cancelAnimation).mock.calls.map(([value]) => value);
      expect(stopped).toHaveLength(2);
      expect(new Set(stopped).size).toBe(2);
    });

    it("leaves the lift and scrim still as the hand drags it back up", async () => {
      await closing();
      await act(() => panSheet.start());
      jest.mocked(withSpring).mockClear();
      jest.mocked(withTiming).mockClear();

      await act(() => sheetProps().animatedIndex?.set(0));

      expect(withSpring).not.toHaveBeenCalled();
      expect(withTiming).not.toHaveBeenCalled();
    });

    it("lifts again when the hand lets go at the detent", async () => {
      const { window, height, rest } = await closing();

      await act(() => panSheet.start());
      await act(() => panSheet.end(false));
      await moveTo(rest);

      expect(centredBy(window, height)).toBeLessThanOrEqual(0.5);
      expect(scrimOpacity()).toBe(1);
    });
  });

  // Reduce Motion can change while a dialog is open.
  it("keeps one gesture hook, which follows Reduce Motion as it changes", async () => {
    await setWindow(WINDOWS.tabletLarge);
    await renderSheet();
    const hook = sheetProps().gestureEventsHandlersHook;

    mockReduced = true;
    await screen.rerender(<Sheet />);
    expect(sheetProps().gestureEventsHandlersHook).toBe(hook);

    jest.mocked(withTiming).mockClear();
    await act(() => panSheet.start());
    await act(() => panSheet.end(true));
    expect(withTiming).toHaveBeenCalledWith(
      0,
      expect.objectContaining({ reduceMotion: ReduceMotion.Always })
    );
  });

  // gorhom ignores a reopen while its forced close runs, and finishes the close.
  it("draws no lift when reopened during a close", async () => {
    holdSheetsLeaving(true);
    const window = WINDOWS.tabletLarge;
    await setWindow(window);
    await renderSheet();
    const height = containerHeight(window) / 3;
    await measure(height);
    const rest = await riseTo(window, height);
    await screen.rerender(<Sheet isOpen={false} />);
    await act(() => sheetProps().onAnimate?.(0, CLOSED_INDEX, rest, closedAt(window)));

    await screen.rerender(<Sheet />);
    await moveTo(closedAt(window));
    holdSheetsLeaving(false);

    expect(Number(bodyStyle().marginTop ?? 0)).toBeCloseTo(0);
  });

  it("drops the home indicator's inset from the content's foot", async () => {
    await setWindow(WINDOWS.tabletLarge);
    await renderSheet();

    const body = StyleSheet.flatten(screen.getByTestId(ACTIONSHEET_PART.BODY).props.style);
    expect(body.paddingBottom).toBe(getTokenValue("$6", "space"));
  });

  describe("footer", () => {
    const footer = (
      <StickyActionBar
        state={STICKY_ACTION_STATE.READY}
        label="Apply"
        busyStatus="Applying"
        onPress={() => {}}
      />
    );
    const barStyle = () =>
      StyleSheet.flatten(screen.getByTestId(STICKY_ACTION_PART.ROOT).props.style);

    it("rounds and clips its foot with the dialog", async () => {
      await setWindow(WINDOWS.tabletLarge);
      await renderWithTheme(<Sheet footer={footer} />);

      const radius = getTokenValue("$sheet", "radius");
      expect(
        StyleSheet.flatten(screen.getByTestId(ACTIONSHEET_PART.FOOTER).props.style)
      ).toMatchObject({
        overflow: "hidden",
        borderBottomLeftRadius: radius,
        borderBottomRightRadius: radius,
      });
    });

    it("drops the home indicator's inset from a bar in the footer", async () => {
      await setWindow(WINDOWS.tabletLarge);
      await renderWithTheme(<Sheet footer={footer} />);

      expect(barStyle().paddingBottom).toBe(getTokenValue("$2.5", "space"));
    });

    // A turn changes the safe area; the bar under a finger must stay the same view.
    it.each([
      ["a phone", PHONE],
      ["a dialog", WINDOWS.tabletLarge],
    ])("keeps %s's footer mounted when the safe area changes", async (_, window) => {
      const at = (bottom: number) => (
        <SafeAreaInsetsContext value={{ top: 59, right: 0, bottom, left: 0 }}>
          <Sheet footer={footer} />
        </SafeAreaInsetsContext>
      );
      await setWindow(window);
      await renderWithTheme(at(34));
      const action = screen.getByTestId(STICKY_ACTION_PART.ACTION);

      await screen.rerender(at(21));

      expect(screen.getByTestId(STICKY_ACTION_PART.ACTION)).toBe(action);
    });

    it("keeps a phone's footer square and over the home indicator", async () => {
      await setWindow(PHONE);
      await renderWithTheme(<Sheet footer={footer} />);

      expect(screen.getByTestId(ACTIONSHEET_PART.FOOTER).props.style).toBeUndefined();
      expect(barStyle().paddingBottom).toBeGreaterThan(getTokenValue("$2.5", "space"));
    });
  });

  // A keyboard that shrinks the window must not rebuild an open sheet.
  it("holds its presentation while open, then follows the window", async () => {
    await setWindow(WINDOWS.duoInner);
    await renderSheet();

    await setWindow(WINDOWS.duoInnerTurnedKeyboard);
    expect(sheetProps().detached).toBe(true);

    await act(() => sheetProps().onDismiss?.());
    await screen.rerender(<Actionsheet isOpen={false} />);
    await screen.rerender(<Actionsheet isOpen />);
    expect(Boolean(sheetProps().detached)).toBe(false);
  });
});
