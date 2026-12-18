// First: expo-router's testing library re-mocks Reanimated as it loads, and
// the screens must bind to the mock below, not to its empty one.
import RecordScreen, { UMRAH_RECORD_PART } from "@/app/umrah/record";
import HistoryScreen from "@/app/umrah/history";
import { AccessibilityInfo, ScrollView, Text } from "react-native";
import { Stack, router } from "expo-router";
import { act, fireEvent, userEvent, within } from "@testing-library/react-native";
import { renderRouter, screen } from "expo-router/testing-library";

import { PANE_FAMILIES } from "@/components/navigation/paneFamilies";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { transformSync } from "@babel/core";

import { rootScreenLayout, screenTopEdgeId } from "@/components/navigation/screen-edge";
import { LIST_ROW_PART } from "@/components/ui/list-row";
import { PANE_PART } from "@/components/ui/pane-pair";
import { SKY_PART, ScreenSky } from "@/components/ui/sky-background";
import { STEPPER_PART } from "@/components/ui/stepper";
import { CORRECTION_SHEET_PART } from "@/components/umrah/UmrahCorrectionSheet";
import {
  historyStackLayout,
  UMRAH_HISTORY_FIRST,
  UMRAH_HISTORY_PART,
} from "@/components/umrah/UmrahHistoryList";
import { UmrahPrepareTopic } from "@/components/umrah/UmrahPrepareScreen";
import { UMRAH_RECORD_ROW } from "@/components/umrah/UmrahRecordRow";
import { UMRAH_TIME_TABLE_PART } from "@/components/umrah/UmrahTimeTable";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { PANES } from "@/constants/Panes";
import { AppDirection, AppLocale } from "@/enums/app";
import { UMRAH_FINISH, UMRAH_STAGE } from "@/enums/umrah";
import i18n from "@/localization/i18n";
import { useAppStore } from "@/stores/app";
import { usePreferencesStore } from "@/stores/preferences";
import { useUmrahGuideStore } from "@/stores/umrahGuide";
import { captureAppState } from "@/test-helpers/appStateMock";
import { ThemeProvider } from "@/test-helpers/theme";
import { PHONE, WINDOWS, WINDOW_ROWS, setWindow } from "@/test-helpers/window";
import { YOGA_ERRATA, layOutHost } from "@/test-helpers/yogaPlacement";
import type { UmrahRecord } from "@/types/umrah";
import { paneLayout } from "@/utils/paneLayout";
import { isSkyRoute } from "@/utils/safeArea";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("@gorhom/bottom-sheet", () => jest.requireActual("@/test-helpers/bottomSheetMock"));
jest.mock("@/utils/date", () => jest.requireActual("@/test-helpers/hijriDateMock"));
jest.mock("@/services/umrah-db", () => ({
  UmrahDB: {
    initialize: jest.fn(async () => {}),
    saveRecord: jest.fn(async () => {}),
    correctRecord: jest.fn(async () => true),
    markSeen: jest.fn(async () => {}),
    getHistory: jest.fn(async () => []),
  },
}));
jest.mock("@/hooks/useScreenReader", () => ({ useScreenReader: jest.fn(() => false) }));
jest.mock("@/utils/appLogger", () => ({
  AppLogger: {
    create: () => ({ i: jest.fn(), w: jest.fn(), e: jest.fn() }),
    registerReportSection: jest.fn(),
  },
}));

const { UMRAH, UMRAH_HISTORY, UMRAH_RECORD } = BACK_DESTINATION;
const LAYOUT = "_layout";
const UMRAH_STAND_IN = "umrah-stand-in";
const TURNED_DUO = { width: WINDOWS.duoInner.height, height: WINDOWS.duoInner.width };

const t = i18n.t.bind(i18n);
const user = () => userEvent.setup({ advanceTimers: jest.advanceTimersByTime });
const at = (day: number, clock: string) =>
  new Date(`2026-11-${day}T${clock}:00+03:00`).toISOString();

const record = (id: string, day: number): UmrahRecord => ({
  id,
  startedAt: at(day, "21:00"),
  completedAt: at(day, "23:20"),
  durationMinutes: 140,
  hijriDate: `${day - 10} 6 1448`,
  gregorianDate: `2026-11-${day}`,
  visits: [{ rite: UMRAH_STAGE.TAWAF, enteredAt: at(day, "21:00"), leftAt: at(day, "23:20") }],
  originalVisits: null,
  correctedAt: null,
  finishedBy: UMRAH_FINISH.COMPLETE,
  seen: true,
  resumed: false,
});

const RECORDS = [record("r1", 24), record("r2", 23), record("r3", 22)];

const renderApp = (initialUrl: string, isRTL = false) =>
  renderRouter(
    {
      [LAYOUT]: () => (
        <Stack
          screenOptions={{ headerShown: false }}
          layout={historyStackLayout}
          screenLayout={rootScreenLayout}
        />
      ),
      [UMRAH.route]: () => <Text testID={UMRAH_STAND_IN}>{UMRAH.route}</Text>,
      [UMRAH_HISTORY.route]: HistoryScreen,
      [UMRAH_RECORD.route]: RecordScreen,
    },
    {
      initialUrl,
      wrapper: ({ children }) => <ThemeProvider isRTL={isRTL}>{children}</ThemeProvider>,
    }
  );

const recordUrl = (id: string) => `${UMRAH_RECORD.href as string}?id=${id}`;

/** The root stack's route names, bottom first, under the router's own root. */
const stackOf = (result: Awaited<ReturnType<typeof renderApp>>) =>
  result.getRouterState()?.routes[0]?.state?.routes.map(({ name }) => name) ?? [];

const listPane = () => within(screen.getByTestId(PANE_PART.START));
const pagePane = () => within(screen.getByTestId(PANE_PART.END));
const rowsBeside = () => listPane().getAllByTestId(UMRAH_RECORD_ROW);
/** The row a record is listed by, read by its Gregorian day. */
const rowOf = (rows: ReturnType<typeof rowsBeside>, day: number) =>
  rows.find((row) => String(row.props.accessibilityLabel).includes(`${day} November 2026`))!;
/** What each stepper of the correction sheet holds. */
const stepperValues = () =>
  screen
    .getAllByRole("adjustable", { includeHiddenElements: true })
    .map((stepper) => stepper.props.accessibilityValue?.now);
const backToList = () => ({
  name: t("a11y.backTo", { screen: t(UMRAH_HISTORY.title) }),
});

beforeEach(() => {
  jest.useFakeTimers();
  captureAppState();
  jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockImplementation(() => {});
  jest.spyOn(AccessibilityInfo, "sendAccessibilityEvent").mockImplementation(() => {});
  useAppStore.setState({ locale: AppLocale.EN });
  usePreferencesStore.setState({ useWesternNumerals: true, use24HourTime: true });
  useUmrahGuideStore.setState({
    history: RECORDS,
    pendingRecords: [],
    historyRead: true,
    historyFailed: false,
  });
});

afterEach(async () => {
  await setWindow(PHONE);
  jest.useRealTimers();
  jest.restoreAllMocks();
});

describe("a past Umrah and the list it was opened from", () => {
  // The pair follows the shared rule on every window; nothing else decides it.
  describe("on each window", () => {
    const twoFit = (window: { width: number }) =>
      paneLayout({ width: window.width, insets: { left: 0, right: 0 }, textScale: 1 }).panes ===
      PANES.TWO;

    it.each(WINDOW_ROWS)("a record: $name $orientation ($width x $height)", async (window) => {
      await setWindow(window);
      await renderApp(recordUrl("r2"));
      expect(screen.getByTestId(UMRAH_TIME_TABLE_PART.TOTAL)).toBeOnTheScreen();
      expect(screen.queryAllByTestId(UMRAH_RECORD_ROW)).toHaveLength(
        twoFit(window) ? RECORDS.length : 0
      );
    });

    it.each(WINDOW_ROWS)("the list: $name $orientation ($width x $height)", async (window) => {
      await setWindow(window);
      await renderApp(UMRAH_HISTORY.href as string);
      expect(screen.getAllByTestId(UMRAH_RECORD_ROW)).toHaveLength(RECORDS.length);
      expect(screen.queryByTestId(UMRAH_HISTORY_FIRST) !== null).toBe(twoFit(window));
    });
  });

  it("shows the list beside a record opened by a link on a wide window", async () => {
    await setWindow(TURNED_DUO);
    const wide = await renderApp(recordUrl("r2"));
    expect(rowsBeside()).toHaveLength(RECORDS.length);
    expect(pagePane().getByTestId(UMRAH_TIME_TABLE_PART.TOTAL)).toBeOnTheScreen();
    // Back from a linked record lands on the list, not out of the app.
    expect(stackOf(wide)).toEqual([UMRAH_HISTORY.route, UMRAH_RECORD.route]);
  });

  it("shows a record opened by a link alone on a phone", async () => {
    const phone = await renderApp(recordUrl("r2"));
    expect(screen.getByTestId(UMRAH_TIME_TABLE_PART.TOTAL)).toBeOnTheScreen();
    expect(screen.queryAllByTestId(UMRAH_RECORD_ROW)).toHaveLength(0);
    expect(stackOf(phone)).toEqual([UMRAH_RECORD.route]);
  });

  it("keeps one record over the list after three rows are pressed, so back returns to the list", async () => {
    await setWindow(TURNED_DUO);
    const result = await renderApp(UMRAH_HISTORY.href as string);
    await user().press(rowOf(screen.getAllByTestId(UMRAH_RECORD_ROW), 24));
    for (const day of [23, 22, 24]) await user().press(rowOf(rowsBeside(), day));

    expect(stackOf(result)).toEqual([UMRAH_HISTORY.route, UMRAH_RECORD.route]);
    expect(pagePane().getByText("24 November 2026", { exact: false })).toBeOnTheScreen();

    await act(() => router.back());
    expect(stackOf(result)).toEqual([UMRAH_HISTORY.route]);
  });

  it("keeps the list, and where it was scrolled, when another row is pressed", async () => {
    await setWindow(TURNED_DUO);
    await renderApp(UMRAH_HISTORY.href as string);
    await user().press(rowOf(screen.getAllByTestId(UMRAH_RECORD_ROW), 24));
    const scroller = listPane().getByTestId(UMRAH_HISTORY_PART.SCROLL);
    await fireEvent.scroll(scroller, { nativeEvent: { contentOffset: { x: 0, y: 300 } } });

    await user().press(rowOf(rowsBeside(), 22));

    // The same native view keeps its own offset and the reader's place in it.
    expect(listPane().getByTestId(UMRAH_HISTORY_PART.SCROLL) === scroller).toBe(true);
    expect(pagePane().getByText("22 November 2026", { exact: false })).toBeOnTheScreen();
  });

  it("restores the settled history offset in both placements", async () => {
    const scrollTo = jest.spyOn(ScrollView.prototype, "scrollTo").mockImplementation(() => {});
    const historyScroll = () => screen.getByTestId(UMRAH_HISTORY_PART.SCROLL);
    const settleAt = async (y: number) => {
      await fireEvent(historyScroll(), "momentumScrollEnd", {
        nativeEvent: { contentOffset: { x: 0, y } },
      });
    };

    await setWindow(TURNED_DUO);
    await renderApp(UMRAH_HISTORY.href as string);
    await settleAt(120);
    await user().press(rowOf(screen.getAllByTestId(UMRAH_RECORD_ROW), 24));
    await fireEvent(historyScroll(), "contentSizeChange", 400, 900);
    expect(scrollTo).toHaveBeenLastCalledWith({ y: 120, animated: false });

    await settleAt(240);
    await act(() => router.back());
    expect(scrollTo).toHaveBeenLastCalledWith({ y: 240, animated: false });
  });

  it("leaves a record under another page alone when the window widens", async () => {
    const result = await renderApp(recordUrl("r2"));
    await act(() => router.push(UMRAH_HISTORY.href));

    await setWindow(TURNED_DUO);

    expect(stackOf(result)).toEqual([UMRAH_RECORD.route, UMRAH_HISTORY.route]);
  });

  it("does nothing when the open row is pressed again", async () => {
    await setWindow(TURNED_DUO);
    const result = await renderApp(UMRAH_HISTORY.href as string);
    await user().press(rowOf(screen.getAllByTestId(UMRAH_RECORD_ROW), 23));
    const before = result.getRouterState();

    await user().press(rowOf(rowsBeside(), 23));

    expect(result.getRouterState()).toBe(before);
  });

  it("marks the open row with a check in place of its chevron, not by tint alone", async () => {
    await setWindow(TURNED_DUO);
    await renderApp(recordUrl("r3"));
    const open = within(rowOf(rowsBeside(), 22));
    const other = within(rowOf(rowsBeside(), 24));

    expect(open.getByTestId(LIST_ROW_PART.SELECTED)).toBeOnTheScreen();
    expect(open.queryByTestId(LIST_ROW_PART.CHEVRON)).toBeNull();
    expect(other.queryByTestId(LIST_ROW_PART.SELECTED)).toBeNull();
    expect(other.getByTestId(LIST_ROW_PART.CHEVRON)).toBeOnTheScreen();
  });

  it("gives the open row no hint, since pressing it opens nothing", async () => {
    await setWindow(TURNED_DUO);
    await renderApp(recordUrl("r3"));

    expect(rowOf(rowsBeside(), 22).props.accessibilityHint).toBeUndefined();
    expect(rowOf(rowsBeside(), 24).props.accessibilityHint).toBe(t("a11y.umrah.history.rowHint"));
  });

  it("marks the open row as selected, and only that row", async () => {
    await setWindow(TURNED_DUO);
    await renderApp(recordUrl("r3"));
    const selected = rowsBeside().filter((row) => row.props.accessibilityState?.selected);
    expect(selected).toEqual([rowOf(rowsBeside(), 22)]);
  });

  it("keeps the correction sheet and its edit through an unfold and a fold", async () => {
    await renderApp(recordUrl("r1"));
    await user().press(screen.getByRole("button", { name: t("umrah.correction.title") }));
    const untouched = stepperValues();
    const [startDown] = screen.getAllByTestId(STEPPER_PART.DECREMENT, {
      includeHiddenElements: true,
    });
    await user().press(startDown);
    const edited = stepperValues();
    expect(edited).not.toEqual(untouched);

    await setWindow(TURNED_DUO);
    expect(rowsBeside()).toHaveLength(RECORDS.length);
    expect(
      screen.getByTestId(CORRECTION_SHEET_PART.SAVE, { includeHiddenElements: true })
    ).toBeTruthy();
    await setWindow(PHONE);

    expect(stepperValues()).toEqual(edited);
  });

  it("fills the page beside the history's own list before a record is chosen", async () => {
    await setWindow(TURNED_DUO);
    const result = await renderApp(UMRAH_HISTORY.href as string);
    expect(pagePane().getByTestId(UMRAH_HISTORY_FIRST)).toBeOnTheScreen();

    await user().press(rowOf(screen.getAllByTestId(UMRAH_RECORD_ROW), 24));
    await act(() => router.back());

    expect(stackOf(result)).toEqual([UMRAH_HISTORY.route]);
    expect(pagePane().getByTestId(UMRAH_HISTORY_FIRST)).toBeOnTheScreen();
  });

  it.each([
    ["no Umrah is kept yet", false],
    ["the history could not be read", true],
  ])("gives the whole window to the list when %s", async (_case, failed) => {
    useUmrahGuideStore.setState({ history: [], historyFailed: failed });
    await setWindow(TURNED_DUO);
    await renderApp(UMRAH_HISTORY.href as string);

    expect(screen.queryByTestId(PANE_PART.END)).toBeNull();
    expect(screen.getByTestId(UMRAH_HISTORY_PART.SCROLL)).toBeOnTheScreen();
  });

  it("never draws the first page on a phone", async () => {
    await renderApp(UMRAH_HISTORY.href as string);
    expect(screen.queryByTestId(UMRAH_HISTORY_FIRST)).toBeNull();
  });

  it("leads a missing record back to the one list already open", async () => {
    await setWindow(TURNED_DUO);
    const result = await renderApp(UMRAH_HISTORY.href as string);
    await user().press(rowOf(screen.getAllByTestId(UMRAH_RECORD_ROW), 24));
    await act(async () => useUmrahGuideStore.setState({ history: RECORDS.slice(1) }));

    await user().press(screen.getByRole("button", { name: t("umrah.record.openList") }));

    expect(stackOf(result)).toEqual([UMRAH_HISTORY.route]);
  });

  it("leads a missing record opened alone to its list", async () => {
    const result = await renderApp(recordUrl("gone"));
    await user().press(screen.getByRole("button", { name: t("umrah.record.openList") }));
    expect(stackOf(result)).toEqual([UMRAH_HISTORY.route]);
  });

  it("gives the record a back link on a phone and none beside its list", async () => {
    await renderApp(UMRAH_HISTORY.href as string);
    await user().press(rowOf(screen.getAllByTestId(UMRAH_RECORD_ROW), 24));
    expect(screen.getByRole("button", backToList())).toBeOnTheScreen();

    await setWindow(TURNED_DUO);
    expect(pagePane().queryByRole("button", backToList())).toBeNull();
  });

  it("keeps the list's own back link beside a record, and it leaves the list", async () => {
    await setWindow(TURNED_DUO);
    const result = await renderApp(UMRAH.href as string);
    await act(() => router.push(UMRAH_HISTORY.href));
    await user().press(rowOf(screen.getAllByTestId(UMRAH_RECORD_ROW), 23));

    await user().press(
      listPane().getByRole("button", { name: t("a11y.backTo", { screen: t(UMRAH.title) }) })
    );

    expect(stackOf(result)).toEqual([UMRAH.route]);
    expect(screen.getByTestId(UMRAH_STAND_IN)).toBeOnTheScreen();
  });

  it("draws one sky under the list and its record, so the window is one scene", async () => {
    await setWindow(TURNED_DUO);
    await renderApp(recordUrl("r2"));
    expect(rowsBeside()).toHaveLength(RECORDS.length);
    const record = within(screen.getByTestId(screenTopEdgeId(UMRAH_RECORD.route)));
    expect(record.getAllByTestId(SKY_PART.CANVAS, { includeHiddenElements: true })).toHaveLength(1);
  });

  it("sets the list on the right in Arabic", async () => {
    useAppStore.setState({ locale: AppLocale.AR });
    await setWindow(TURNED_DUO);
    await renderApp(recordUrl("r2"), true);

    const layout = await layOutHost(screen.getByTestId(PANE_PART.PAIR), {
      width: TURNED_DUO.width,
      direction: AppDirection.RTL,
      errata: YOGA_ERRATA.REACT_NATIVE,
    });
    const list = layout.span(screen.getByTestId(PANE_PART.START));
    const page = layout.span(screen.getByTestId(PANE_PART.END));
    expect(list.left).toBeGreaterThan(page.left + page.width - 1);
  });
});

// PaneRoute's own sky is bounded here, family by family, on every route.
describe("the sky of every list and page sharing a window", () => {
  /** Each family route as a sky screen of its own, the way its file draws it. */
  const renderStandIns = (initialUrl: string) =>
    renderRouter(
      {
        [LAYOUT]: () => (
          <Stack screenOptions={{ headerShown: false }} screenLayout={rootScreenLayout} />
        ),
        [UMRAH.route]: () => <Text testID={UMRAH_STAND_IN}>{UMRAH.route}</Text>,
        ...Object.fromEntries(
          PANE_FAMILIES.flatMap(({ list, pages, List }) =>
            [list, ...pages].map(({ route }) => [
              route,
              () => {
                const content = (
                  <ScreenSky>
                    <Text>{route}</Text>
                  </ScreenSky>
                );
                return List || route === list.route ? (
                  content
                ) : (
                  <UmrahPrepareTopic>{content}</UmrahPrepareTopic>
                );
              },
            ])
          )
        ),
      },
      { initialUrl, wrapper: ({ children }) => <ThemeProvider>{children}</ThemeProvider> }
    );
  const hidden = { includeHiddenElements: true };
  const skiesUnder = (route: string) =>
    within(screen.getByTestId(screenTopEdgeId(route))).queryAllByTestId(SKY_PART.CANVAS, hidden);
  const cases = PANE_FAMILIES.flatMap(({ list, pages }) =>
    [list, ...pages].flatMap((route) =>
      [PHONE, TURNED_DUO].map((window) => ({ route, window, wide: window === TURNED_DUO }))
    )
  );

  it.each(cases)("draws one sky for $route.route (wide: $wide)", async ({ route, window }) => {
    await setWindow(window);
    await renderStandIns(route.href as string);

    expect(isSkyRoute(route.route)).toBe(true);
    expect(skiesUnder(route.route)).toHaveLength(1);
    // The one sky lies behind both panes, never inside one of them.
    for (const pane of screen.queryAllByTestId(PANE_PART.START)) {
      expect(within(pane).queryAllByTestId(SKY_PART.CANVAS, hidden)).toHaveLength(0);
    }
    for (const pane of screen.queryAllByTestId(PANE_PART.END)) {
      expect(within(pane).queryAllByTestId(SKY_PART.CANVAS, hidden)).toHaveLength(0);
    }
  });

  it("adds no sky to a route outside every family", async () => {
    await setWindow(TURNED_DUO);
    await renderStandIns(UMRAH.href as string);

    expect(skiesUnder(UMRAH.route)).toHaveLength(0);
  });
});

const NAVIGATION = join(__dirname, "..");
const FILES = ["PaneRoute.tsx", "paneFamilies.ts"] as const;

/** Every component the React Compiler gave up on in a file, with its reason. */
const compileErrors = (file: string) => {
  const errors: string[] = [];
  const path = join(NAVIGATION, file);
  transformSync(readFileSync(path, "utf8"), {
    filename: path,
    babelrc: false,
    configFile: false,
    presets: [["@babel/preset-typescript", { isTSX: true, allExtensions: true }]],
    plugins: [
      [
        "babel-plugin-react-compiler",
        {
          panicThreshold: "none",
          logger: {
            logEvent: (_file: string, event: { kind: string; detail?: unknown }) => {
              if (event.kind === "CompileError") errors.push(String(event.detail));
            },
          },
        },
      ],
    ],
  });
  return errors;
};

describe("the pane routes under the React Compiler", () => {
  it.each(FILES)("compiles every component in %s", (file) => {
    expect(compileErrors(file)).toEqual([]);
  });
});

describe("the history's own screen", () => {
  it("opens a record from a row on a phone, as a page of its own", async () => {
    const result = await renderApp(UMRAH_HISTORY.href as string);
    await user().press(rowOf(screen.getAllByTestId(UMRAH_RECORD_ROW), 23));
    expect(stackOf(result)).toEqual([UMRAH_HISTORY.route, UMRAH_RECORD.route]);
    expect(screen.getByRole("button", { name: t("umrah.correction.title") })).toBeTruthy();
    expect(screen.queryByTestId(UMRAH_RECORD_PART.OLD)).toBeNull();
  });
});
