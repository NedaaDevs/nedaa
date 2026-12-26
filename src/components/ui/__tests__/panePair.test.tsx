import { useState, type ReactElement, type ReactNode } from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";
import { act, fireEvent, screen, userEvent } from "@testing-library/react-native";
import { SafeAreaProvider } from "react-native-safe-area-context";

import { NARROW, PANE_PART, PanePair, type Narrow } from "@/components/ui/pane-pair";
import { STICKY_ACTION_PART, StickyActionBar } from "@/components/ui/sticky-action-bar";
import { FOLD_AXIS, FOLD_STATE } from "@/constants/Fold";
import { PANES } from "@/constants/Panes";
import { STICKY_ACTION_STATE } from "@/constants/StickyActionBar";
import { SideTabsRoomContext } from "@/contexts/SideTabsRoomContext";
import { AppDirection, TextSize } from "@/enums/app";
import type { Fold } from "@/hooks/useFold";
import { usePaneLayout, usePaneWidth } from "@/hooks/usePaneLayout";
import { usePreferencesStore } from "@/stores/preferences";
import { renderWithTheme } from "@/test-helpers/theme";
import { PHONE, WINDOWS, WINDOW_ROWS, setWindow } from "@/test-helpers/window";
import { YOGA_ERRATA, layOutHost, layOutSpans, type Span } from "@/test-helpers/yogaPlacement";
import { paneLayout, type PaneLayout } from "@/utils/paneLayout";
import { sidePadding } from "@/utils/safeArea";

/** The fold the app's frame reports; none unless a test sets one. */
const mockFold: { current: Fold; listeners: Set<() => void> } = {
  current: { state: FOLD_STATE.NONE },
  listeners: new Set(),
};

jest.mock("@/hooks/useFold", () => {
  const { useSyncExternalStore } = jest.requireActual<typeof import("react")>("react");
  return {
    ...jest.requireActual<typeof import("@/hooks/useFold")>("@/hooks/useFold"),
    useFold: () =>
      useSyncExternalStore(
        (listener) => {
          mockFold.listeners.add(listener);
          return () => mockFold.listeners.delete(listener);
        },
        () => mockFold.current
      ),
  };
});

const reportFold = (fold: Fold) =>
  act(() => {
    mockFold.current = fold;
    mockFold.listeners.forEach((listener) => listener());
  });

/** The test ids of this file's stand-ins. */
const TEST_ID = {
  FRAME: "frame",
  START_FIELD: "start-field",
  END_FIELD: "end-field",
  START_BOX: "a",
  END_BOX: "b",
  READER: "reader",
  START_READER: "start-reader",
  END_READER: "end-reader",
} as const;
const { FRAME, START_FIELD, END_FIELD, START_BOX, END_BOX, READER, START_READER, END_READER } =
  TEST_ID;
/** A camera or a three-button bar on one side of a turned phone. */
const SIDE_INSET = 80;
const INSETS = [
  { left: 0, right: 0 },
  { left: SIDE_INSET, right: 0 },
  { left: 0, right: SIDE_INSET },
];
const DIRECTIONS = [AppDirection.LTR, AppDirection.RTL];
const TURNED_DUO = { width: WINDOWS.duoInner.height, height: WINDOWS.duoInner.width };
const TURNED_IPAD = { width: WINDOWS.ipad11.height, height: WINDOWS.ipad11.width };
/** The inset a turned notched iPhone keeps on each side. */
const BOTH_SIDES = { left: 59, right: 59 };

type Insets = { left: number; right: number };
type Window = { width: number; height: number };

/** The app's frame: the window, padded by its side insets. */
const Frame = ({
  insets,
  isRTL,
  children,
}: {
  insets: Insets;
  isRTL: boolean;
  children: ReactNode;
}) => (
  <View testID={FRAME} style={sidePadding(insets, isRTL)}>
    {children}
  </View>
);

const renderInFrame = (ui: ReactNode, window: Window, insets: Insets, direction: AppDirection) => {
  const isRTL = direction === AppDirection.RTL;
  return renderWithTheme(
    <SafeAreaProvider
      initialMetrics={{
        frame: { x: 0, y: 0, ...window },
        insets: { top: 0, bottom: 0, ...insets },
      }}>
      <Frame insets={insets} isRTL={isRTL}>
        {ui}
      </Frame>
    </SafeAreaProvider>,
    { isRTL }
  );
};

const spansOf = async (window: Window, direction: AppDirection) => {
  const layout = await layOutHost(screen.getByTestId(FRAME), {
    width: window.width,
    direction,
    errata: YOGA_ERRATA.REACT_NATIVE,
  });
  const pane = (id: string) => {
    const view = screen.queryByTestId(id);
    return view ? layout.span(view) : null;
  };
  return { start: pane(PANE_PART.START), end: pane(PANE_PART.END) };
};

/** Where the rule puts each pane, in points from the window's left. */
const expectedSpans = (
  layout: PaneLayout,
  window: Window,
  insets: Insets,
  direction: AppDirection
): { start: Span; end: Span } | null => {
  if (layout.panes === PANES.ONE) return null;
  const { lead, start, gap, end } = layout;
  if (direction === AppDirection.LTR) {
    const left = insets.left + lead;
    return { start: { left, width: start }, end: { left: left + start + gap, width: end } };
  }
  const right = window.width - insets.right - lead;
  return {
    start: { left: right - start, width: start },
    end: { left: right - start - gap - end, width: end },
  };
};

const Box = ({ id }: { id: string }) => <View testID={id} />;

/** What a pane's content reads: how many panes fit in it, and its width. */
const Reader = ({ id = READER }: { id?: string }) => {
  const layout = usePaneLayout();
  return <Text testID={id}>{`${layout.panes} ${usePaneWidth()}`}</Text>;
};
const readOf = (id: string) => screen.queryByTestId(id)?.props.children ?? null;

describe("the pair and the rule on every window", () => {
  afterEach(() => setWindow(PHONE));

  const ROWS = WINDOW_ROWS.flatMap((window) =>
    DIRECTIONS.flatMap((direction) => INSETS.map((insets) => ({ ...window, direction, insets })))
  );

  it.each(ROWS)(
    "$name $orientation, $direction, insets $insets.left|$insets.right",
    async ({ width, height, direction, insets }) => {
      const window = { width, height };
      await setWindow(window);
      await renderInFrame(
        <PanePair
          start={<Reader id={START_READER} />}
          end={<Reader id={END_READER} />}
          narrow={NARROW.END}
        />,
        window,
        insets,
        direction
      );

      const placed = await spansOf(window, direction);
      const expected = expectedSpans(
        paneLayout({ width, insets, textScale: 1 }),
        window,
        insets,
        direction
      );
      // Each pane's content reads one pane, as wide as the pane is drawn.
      const read = (span: Span | null) => (span ? `${PANES.ONE} ${span.width}` : null);
      expect({ start: readOf(START_READER), end: readOf(END_READER) }).toEqual({
        start: read(placed.start),
        end: read(placed.end),
      });
      if (expected) {
        expect(placed).toEqual(expected);
      } else {
        // One pane: the end, across the whole frame.
        expect(placed).toEqual({
          start: null,
          end: { left: insets.left, width: width - insets.left - insets.right },
        });
      }
    }
  );
});

/** A field that keeps what was typed for as long as it is the same instance. */
const Field = ({ id }: { id: string }) => {
  const [value, setValue] = useState("");
  return <TextInput testID={id} value={value} onChangeText={setValue} />;
};

describe("a change of panes keeps what is on the open side", () => {
  afterEach(() => setWindow(PHONE));

  const shownWhenNarrow: Record<Narrow, readonly string[]> = {
    [NARROW.END]: [END_FIELD],
    [NARROW.START]: [START_FIELD],
    [NARROW.STACKED]: [START_FIELD, END_FIELD],
  };

  it.each(Object.values(NARROW))("%s", async (narrow) => {
    await setWindow(TURNED_DUO);
    await renderInFrame(
      <PanePair
        start={<Field id={START_FIELD} />}
        end={<Field id={END_FIELD} />}
        narrow={narrow}
      />,
      TURNED_DUO,
      INSETS[0],
      AppDirection.LTR
    );
    const kept = shownWhenNarrow[narrow];
    for (const id of kept) await userEvent.type(screen.getByTestId(id), id);

    await setWindow(WINDOWS.duoOuter);
    for (const id of kept) expect(screen.getByTestId(id).props.value).toBe(id);
    const hidden = [START_FIELD, END_FIELD].filter((id) => !kept.includes(id));
    for (const id of hidden) expect(screen.queryByTestId(id)).toBeNull();

    await setWindow(TURNED_DUO);
    for (const id of kept) expect(screen.getByTestId(id).props.value).toBe(id);
  });
});

describe("the one pane after a fold", () => {
  afterEach(() => setWindow(PHONE));

  const ROWS = DIRECTIONS.flatMap((direction) =>
    [NARROW.START, NARROW.END].map((narrow) => ({ direction, narrow }))
  );

  // React Native's Yoga keeps a view's flex basis when its style changes, so the
  // pane's open width stands as its basis once the phone is closed.
  it.each(ROWS)("shrinks from its open width, $narrow, $direction", async (row) => {
    const { direction, narrow } = row;
    await setWindow(WINDOWS.duoOuter);
    await renderInFrame(
      <PanePair start={<Box id={START_BOX} />} end={<Box id={END_BOX} />} narrow={narrow} />,
      WINDOWS.duoOuter,
      INSETS[0],
      direction
    );
    const id = narrow === NARROW.END ? PANE_PART.END : PANE_PART.START;
    const pane = StyleSheet.flatten(screen.getByTestId(id).props.style);
    const room = WINDOWS.duoOuter.width;

    const [, after] = await layOutSpans(
      {
        style: { flexDirection: "row", width: room },
        children: [{ style: { ...pane, flexBasis: room + 44 } }],
      },
      direction
    );
    expect(after).toEqual({ left: 0, width: room });
  });
});

describe("what a pane's content reads", () => {
  afterEach(async () => {
    await setWindow(PHONE);
    await act(() => usePreferencesStore.setState({ textSize: TextSize.DEFAULT }));
  });

  it("finds one pane inside a pane: panes do not nest", async () => {
    await setWindow(TURNED_DUO);
    await renderInFrame(
      <PanePair start={<Reader />} end={<Box id={END_BOX} />} narrow={NARROW.END} />,
      TURNED_DUO,
      INSETS[0],
      AppDirection.LTR
    );

    expect(screen.getByTestId(READER)).toHaveTextContent(`${PANES.ONE} 467`);
  });

  it("gives the end pane its own width, the odd point included", async () => {
    await setWindow(TURNED_DUO);
    await renderInFrame(
      <PanePair start={<Box id={START_BOX} />} end={<Reader />} narrow={NARROW.END} />,
      TURNED_DUO,
      INSETS[0],
      AppDirection.LTR
    );

    expect(screen.getByTestId(READER)).toHaveTextContent(`${PANES.ONE} 468`);
  });

  it("gives the one pane shown the whole frame", async () => {
    await setWindow(WINDOWS.duoOuter);
    await renderInFrame(
      <PanePair start={<Reader />} end={<Box id={END_BOX} />} narrow={NARROW.START} />,
      WINDOWS.duoOuter,
      INSETS[0],
      AppDirection.LTR
    );

    expect(screen.getByTestId(READER)).toHaveTextContent(`${PANES.ONE} ${WINDOWS.duoOuter.width}`);
  });

  it("splits a turned iPad in Arabic, inset on both sides, at large text", async () => {
    await act(() => usePreferencesStore.setState({ textSize: TextSize.LARGE }));
    await setWindow(TURNED_IPAD);
    await renderInFrame(
      <PanePair start={<Reader />} end={<Box id={END_BOX} />} narrow={NARROW.END} />,
      TURNED_IPAD,
      BOTH_SIDES,
      AppDirection.RTL
    );

    // 1210 less 59 a side is 1092: 538, the 16 pt gap, 538.
    expect(await spansOf(TURNED_IPAD, AppDirection.RTL)).toEqual({
      start: { left: 1210 - 59 - 538, width: 538 },
      end: { left: 59, width: 538 },
    });
    expect(screen.getByTestId(READER)).toHaveTextContent(`${PANES.ONE} 538`);
  });

  it("gives the start the whole window at the largest text", async () => {
    await act(() => usePreferencesStore.setState({ textSize: TextSize.MAX }));
    await setWindow(TURNED_DUO);
    await renderInFrame(
      <PanePair start={<Box id={START_BOX} />} end={<Box id={END_BOX} />} narrow={NARROW.START} />,
      TURNED_DUO,
      INSETS[0],
      AppDirection.LTR
    );

    expect(screen.queryByTestId(PANE_PART.END)).toBeNull();
    expect(await spansOf(TURNED_DUO, AppDirection.LTR)).toEqual({
      start: { left: 0, width: TURNED_DUO.width },
      end: null,
    });
  });

  it("leaves the start alone when there is no end", async () => {
    await setWindow(TURNED_DUO);
    await renderInFrame(
      <PanePair start={<Box id={START_BOX} />} end={null} narrow={NARROW.END} />,
      TURNED_DUO,
      INSETS[0],
      AppDirection.LTR
    );

    expect(await spansOf(TURNED_DUO, AppDirection.LTR)).toEqual({
      start: { left: 0, width: TURNED_DUO.width },
      end: null,
    });
  });
});

describe("the pair on a fold", () => {
  afterEach(async () => {
    await reportFold({ state: FOLD_STATE.NONE });
    await setWindow(PHONE);
  });

  /** A fold off the turned Duo's middle, with room for two beside any inset. */
  const FOLD_LEFT = 440;
  const FOLD_SIZE = 30;

  /** The fold as `useFold()` gives it: from the frame's reading-start edge. */
  const frameFold = (insets: Insets, direction: AppDirection): Fold => {
    const fromStart =
      direction === AppDirection.LTR
        ? FOLD_LEFT - insets.left
        : TURNED_DUO.width - FOLD_LEFT - FOLD_SIZE - insets.right;
    return {
      state: FOLD_STATE.FLAT,
      band: { axis: FOLD_AXIS.VERTICAL, start: fromStart, size: FOLD_SIZE },
    };
  };

  const ROWS = DIRECTIONS.flatMap((direction) => INSETS.map((insets) => ({ direction, insets })));

  it.each(ROWS)(
    "puts the gap on the fold, $direction, insets $insets.left|$insets.right",
    async ({ direction, insets }) => {
      mockFold.current = frameFold(insets, direction);
      await setWindow(TURNED_DUO);
      await renderInFrame(
        <PanePair
          start={<Reader id={START_READER} />}
          end={<Reader id={END_READER} />}
          narrow={NARROW.END}
        />,
        TURNED_DUO,
        insets,
        direction
      );

      const { start, end } = await spansOf(TURNED_DUO, direction);
      if (!start || !end) throw new Error("two panes expected");
      const [left, right] = direction === AppDirection.LTR ? [start, end] : [end, start];
      // Nothing is drawn on the fold.
      expect(left.left + left.width).toBe(FOLD_LEFT);
      expect(right.left).toBe(FOLD_LEFT + FOLD_SIZE);
      // Both are as wide as the narrower side of the frame.
      const sides = [
        FOLD_LEFT - insets.left,
        TURNED_DUO.width - insets.right - FOLD_LEFT - FOLD_SIZE,
      ];
      expect([left.width, right.width]).toEqual([Math.min(...sides), Math.min(...sides)]);
      expect({ start: readOf(START_READER), end: readOf(END_READER) }).toEqual({
        start: `${PANES.ONE} ${start.width}`,
        end: `${PANES.ONE} ${end.width}`,
      });
    }
  );

  const barIn = (id: string) => (
    <View testID={id} style={{ flex: 1 }}>
      <StickyActionBar
        state={STICKY_ACTION_STATE.READY}
        label={id}
        busyStatus=""
        onPress={jest.fn()}
      />
    </View>
  );

  /** Where each foot bar's ground and content lie, from the window's left. */
  const barSpans = async (direction: AppDirection) => {
    const { span } = await layOutHost(screen.getByTestId(FRAME), {
      width: TURNED_DUO.width,
      direction,
      errata: YOGA_ERRATA.REACT_NATIVE,
    });
    const of = (part: string) =>
      screen
        .getAllByTestId(part)
        .map((view) => span(view))
        .sort((a, b) => a.left - b.left);
    return { grounds: of(STICKY_ACTION_PART.ROOT), contents: of(STICKY_ACTION_PART.CONTENT) };
  };

  // The room is what a sky publishes, or null where the frame pads the sides itself.
  const GROUNDS = ROWS.flatMap((row) => [
    { ...row, sky: true },
    { ...row, sky: false },
  ]);

  it.each(GROUNDS)(
    "runs a bar's ground across the outer margin, $direction, insets $insets.left|$insets.right, sky $sky",
    async ({ direction, insets, sky }) => {
      mockFold.current = frameFold(insets, direction);
      await setWindow(TURNED_DUO);
      await renderInFrame(
        <SideTabsRoomContext
          value={sky ? sidePadding(insets, direction === AppDirection.RTL) : null}>
          <PanePair start={barIn(START_BOX)} end={barIn(END_BOX)} narrow={NARROW.END} />
        </SideTabsRoomContext>,
        TURNED_DUO,
        insets,
        direction
      );

      const { start, end } = await spansOf(TURNED_DUO, direction);
      if (!start || !end) throw new Error("two panes expected");
      const panes = [start, end].sort((a, b) => a.left - b.left);
      const { grounds, contents } = await barSpans(direction);
      const [from, to] = sky
        ? [0, TURNED_DUO.width]
        : [insets.left, TURNED_DUO.width - insets.right];
      expect(grounds).toEqual([
        { left: from, width: FOLD_LEFT - from },
        { left: FOLD_LEFT + FOLD_SIZE, width: to - FOLD_LEFT - FOLD_SIZE },
      ]);
      contents.forEach((content, at) => {
        expect(content.left).toBeGreaterThanOrEqual(panes[at].left);
        expect(content.left + content.width).toBeLessThanOrEqual(panes[at].left + panes[at].width);
      });
    }
  );

  it("keeps the panes equal where the end may take unused width", async () => {
    const insets = { left: 0, right: SIDE_INSET };
    for (const direction of DIRECTIONS) {
      mockFold.current = frameFold(insets, direction);
      await setWindow(TURNED_DUO);
      const view = await renderInFrame(
        <PanePair
          start={<Box id={START_BOX} />}
          end={<Box id={END_BOX} />}
          narrow={NARROW.END}
          expandEnd
        />,
        TURNED_DUO,
        insets,
        direction
      );
      const { start, end } = await spansOf(TURNED_DUO, direction);
      expect(start?.width).toBe(end?.width);
      await view.unmount();
    }
  });

  it.each(ROWS)(
    "keeps a start with no end on its side, $direction, insets $insets.left|$insets.right",
    async ({ direction, insets }) => {
      mockFold.current = frameFold(insets, direction);
      await setWindow(TURNED_DUO);
      const pair = (end: ReactElement | null) => (
        <PanePair start={<Reader id={START_READER} />} end={end} narrow={NARROW.END} />
      );
      const alone = await renderInFrame(pair(null), TURNED_DUO, insets, direction);
      const { start } = await spansOf(TURNED_DUO, direction);
      expect(readOf(START_READER)).toBe(`${PANES.ONE} ${start?.width}`);
      await alone.unmount();

      await renderInFrame(pair(<Box id={END_BOX} />), TURNED_DUO, insets, direction);
      expect((await spansOf(TURNED_DUO, direction)).start).toEqual(start);
    }
  );

  // A fold this far off the middle leaves one side too narrow for a page.
  it.each(
    DIRECTIONS.flatMap((direction) =>
      [200, 700].flatMap((x) => Object.values(NARROW).map((narrow) => ({ direction, x, narrow })))
    )
  )(
    "keeps the one pane off a fold at $x, $direction, $narrow",
    async ({ direction, x, narrow }) => {
      const { width } = TURNED_DUO;
      const start = direction === AppDirection.LTR ? x : width - x - FOLD_SIZE;
      mockFold.current = {
        state: FOLD_STATE.FLAT,
        band: { axis: FOLD_AXIS.VERTICAL, start, size: FOLD_SIZE },
      };
      await setWindow(TURNED_DUO);
      await renderInFrame(
        <PanePair
          start={<Reader id={START_READER} />}
          end={<Reader id={END_READER} />}
          narrow={narrow}
        />,
        TURNED_DUO,
        INSETS[0],
        direction
      );

      const side =
        x === 200 ? { left: x + FOLD_SIZE, width: width - x - FOLD_SIZE } : { left: 0, width: x };
      const spans = await spansOf(TURNED_DUO, direction);
      const shown = Object.values(spans).filter((span) => span !== null);
      expect(shown.length).toBe(narrow === NARROW.STACKED ? 2 : 1);
      shown.forEach((span) => expect(span).toEqual(side));
    }
  );

  it("keeps the open side's state when a fold appears and goes", async () => {
    const user = userEvent.setup();
    await setWindow(TURNED_DUO);
    const ui = (
      <PanePair
        start={<Field id={START_FIELD} />}
        end={<Field id={END_FIELD} />}
        narrow={NARROW.END}
      />
    );
    await renderInFrame(ui, TURNED_DUO, INSETS[0], AppDirection.LTR);
    await user.type(screen.getByTestId(END_FIELD), "kept");
    const before = (await spansOf(TURNED_DUO, AppDirection.LTR)).start;

    await reportFold(frameFold(INSETS[0], AppDirection.LTR));
    expect((await spansOf(TURNED_DUO, AppDirection.LTR)).start?.width).toBe(FOLD_LEFT);
    expect(screen.getByTestId(END_FIELD).props.value).toBe("kept");
    await reportFold({ state: FOLD_STATE.NONE });
    expect((await spansOf(TURNED_DUO, AppDirection.LTR)).start).toEqual(before);
    expect(screen.getByTestId(END_FIELD).props.value).toBe("kept");
  });
});

describe("the pair's contract", () => {
  afterEach(() => setWindow(PHONE));

  it.each(DIRECTIONS)("reads the start pane, then the end, in %s", async (direction) => {
    await setWindow(TURNED_DUO);
    await renderInFrame(
      <PanePair start={<Box id={START_BOX} />} end={<Box id={END_BOX} />} narrow={NARROW.END} />,
      TURNED_DUO,
      INSETS[0],
      direction
    );

    const panes = screen.getAllByTestId(/^pane-(start|end)$/);
    expect(panes.map((pane) => pane.props.testID)).toEqual([PANE_PART.START, PANE_PART.END]);
    // A pane keeps a native view, so a reader moves through it whole.
    panes.forEach((pane) => expect(pane.props.collapsable).toBe(false));
  });

  it("warns in development when it does not span the frame", async () => {
    const warn = jest.spyOn(console, "warn").mockImplementation(() => {});
    await setWindow(TURNED_DUO);
    await renderInFrame(
      <PanePair start={<Box id={START_BOX} />} end={<Box id={END_BOX} />} narrow={NARROW.END} />,
      TURNED_DUO,
      INSETS[0],
      AppDirection.LTR
    );
    const pair = screen.getByTestId(PANE_PART.PAIR);

    fireEvent(pair, "layout", { nativeEvent: { layout: { width: TURNED_DUO.width } } });
    expect(warn).not.toHaveBeenCalled();
    fireEvent(pair, "layout", { nativeEvent: { layout: { width: TURNED_DUO.width / 2 } } });
    expect(warn).toHaveBeenCalledTimes(1);
    warn.mockRestore();
  });

  it("takes an element or null for the end, never false", () => {
    const shown = false;
    const falseEnd = (
      <PanePair
        start={null}
        // @ts-expect-error `cond && <X />` gives false, which would draw an empty pane.
        end={shown && <Box id={END_BOX} />}
        narrow={NARROW.END}
      />
    );
    const nullEnd = (
      <PanePair start={null} end={shown ? <Box id={END_BOX} /> : null} narrow={NARROW.END} />
    );
    expect([falseEnd.props.end, nullEnd.props.end]).toEqual([false, null]);
  });
});
