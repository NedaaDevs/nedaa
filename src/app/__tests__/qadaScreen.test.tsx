// First: expo-router's testing library re-mocks Reanimated as it loads, and
// the screens must bind to the mock below, not to its empty one.
import QadaHome from "@/app/(tabs)/qada";
import QadaBatches from "@/app/qada-batches";
import { AccessibilityInfo, StyleSheet, Text } from "react-native";
import { Stack, router, usePathname } from "expo-router";
import { Tabs } from "expo-router/js-tabs";
import { act, fireEvent, render, userEvent, within } from "@testing-library/react-native";
import { renderRouter, screen } from "expo-router/testing-library";
import { SafeAreaInsetsContext, SafeAreaProvider } from "react-native-safe-area-context";

import { AddBatchSheet } from "@/components/Qada/AddBatchSheet";
import { ACTIONSHEET_PART } from "@/components/ui/actionsheet";
import { PANE_PART } from "@/components/ui/pane-pair";
import { screenGutterWidth } from "@/components/ui/screen-content";
import { SECTION_PART } from "@/components/ui/section";
import { A11Y_ACTION } from "@/constants/Accessibility";
import { BACK_DESTINATION, TAB_GROUP } from "@/constants/BackDestinations";
import { EXPANDED_WIDTH } from "@/constants/ExpandedWidth";
import { PANES } from "@/constants/Panes";
import { QADA_ENTRY_STATUS, QADA_ENTRY_TYPE, QADA_SCREEN_PART } from "@/constants/Qada";
import { QADA_LARGE } from "@/constants/QadaLarge";
import { TOAST_KIND } from "@/constants/Toast";
import { AppDirection, AppLocale } from "@/enums/app";
import i18n from "@/localization/i18n";
import {
  QadaDB,
  type DeletedQadaEntry,
  type EditedQadaEntry,
  type QadaHistory,
} from "@/services/qada-db";
import { useAppStore } from "@/stores/app";
import { useQadaStore } from "@/stores/qada";
import { useToastStore } from "@/stores/toast";
import { MIN_TARGET, controlProblems, drawnWidthOf } from "@/test-helpers/controls";
import { growingDownColumns, hostNodesIn } from "@/test-helpers/text";
import { ThemeProvider } from "@/test-helpers/theme";
import { FoldProvider } from "@/hooks/useFold";
import {
  division,
  regionsMock,
  reportRegions,
  resetRegions,
} from "@/test-helpers/reservedRegionsMock";
import { PHONE, WINDOWS, WINDOW_ROWS, cappedSpan, setWindow } from "@/test-helpers/window";
import { YOGA_ERRATA, layOutHost, layOutHostRows } from "@/test-helpers/yogaPlacement";
import { countText } from "@/utils/digits";
import { paneLayout } from "@/utils/paneLayout";
import { qadaLarge } from "@/utils/qadaLarge";

jest.mock("react-native-reserved-regions", () =>
  jest.requireActual("@/test-helpers/reservedRegionsMock")
);
jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("@gorhom/bottom-sheet", () => jest.requireActual("@/test-helpers/bottomSheetMock"));
// hijri-native is a native module; each UTC day maps to its own Hijri day.
jest.mock("@/utils/date", () => ({
  ...jest.requireActual("@/utils/date"),
  HijriNative: {
    fromTimestamp: (seconds: number) => ({
      year: 1448,
      month: 2,
      day: new Date(seconds * 1000).getUTCDate(),
    }),
    addDays: (date: { day: number }, days: number) => ({ ...date, day: date.day + days }),
  },
}));
jest.mock("@/services/qada-db", () => {
  const actual = jest.requireActual("@/services/qada-db");
  return {
    ...actual,
    QadaDB: { ...actual.QadaDB, getCompletions: jest.fn(), getNewestCompletionId: jest.fn() },
  };
});

const t = i18n.t.bind(i18n);
// An open sheet hides the screen behind it from a reader; tests look past that.
const HIDDEN = { includeHiddenElements: true };
/** A spoken name that opens with this text, whatever follows it. */
const opensWith = (text: string) => new RegExp(`^${text}`);
const DAY_MS = 86_400_000;
const isoDaysAgo = (days: number) => new Date(Date.now() - days * DAY_MS).toISOString();

const row = (fields: Partial<QadaHistory> & Pick<QadaHistory, "id" | "count">): QadaHistory => ({
  type: QADA_ENTRY_TYPE.ADDED,
  status: QADA_ENTRY_STATUS.PENDING,
  created_at: isoDaysAgo(10),
  updated_at: isoDaysAgo(1),
  ...fields,
});

const OLDER = row({ id: 1, count: 3, notes: "Ramadan 1446", created_at: isoDaysAgo(40) });
const NEWER = row({ id: 2, count: 2, created_at: isoDaysAgo(5) });
const DONE = row({ id: 3, count: 2, notes: "Travel", status: QADA_ENTRY_STATUS.COMPLETED });
const COMPLETION = row({
  id: 9,
  count: 1,
  type: QADA_ENTRY_TYPE.COMPLETED,
  created_at: isoDaysAgo(2),
});

/** The ledger id the record button's write returns. */
const RECORDED_ID = 42;

const completeEntry = jest.fn(async (): Promise<number | null> => RECORDED_ID);
const restoreDay = jest.fn(async () => true);
const deleteEntryWithUndo = jest.fn(async (): Promise<DeletedQadaEntry | null> => null);
const restoreDeletedEntry = jest.fn(async () => true);
const updateEntry = jest.fn(async (): Promise<EditedQadaEntry | null> => null);
const restoreEditedEntry = jest.fn(async () => true);
const addMissed = jest.fn(async () => true);
/** The ledger id a batch's record-all write returns. */
const RECORDED_ALL_ID = 43;
const completeSpecificEntry = jest.fn(async (): Promise<number | null> => RECORDED_ALL_ID);

const seed = (history: QadaHistory[], totals: { missed: number; completed: number }) => {
  const pending = history.filter(({ status }) => status === QADA_ENTRY_STATUS.PENDING);
  useQadaStore.setState({
    history,
    pendingEntries: pending,
    writes: 0,
    loaded: true,
    totalMissed: totals.missed,
    totalCompleted: totals.completed,
    totalOriginal: totals.missed + totals.completed,
    completeEntry,
    restoreDay,
    deleteEntryWithUndo,
    restoreDeletedEntry,
    updateEntry,
    restoreEditedEntry,
    addMissed,
    completeSpecificEntry,
  });
};

const Pathname = () => <Text testID="pathname">{usePathname()}</Text>;

const renderAt = (href: string, withFold = false) =>
  renderRouter(
    {
      [BACK_DESTINATION.QADA.route]: () => (
        <>
          <QadaHome />
          <Pathname />
        </>
      ),
      [BACK_DESTINATION.QADA_BATCHES.route]: () => (
        <>
          <QadaBatches />
          <Pathname />
        </>
      ),
    },
    {
      initialUrl: href,
      wrapper: ({ children }) => (
        <ThemeProvider>
          {withFold ? (
            <SafeAreaInsetsContext value={{ top: 0, right: 0, bottom: 0, left: 0 }}>
              <FoldProvider>{children}</FoldProvider>
            </SafeAreaInsetsContext>
          ) : (
            children
          )}
        </ThemeProvider>
      ),
    }
  );

/** A page any flow can push over the ledger page. */
const ON_TOP = "on-top";

/** The app's shape: a root stack of the tabs and pages pushed over them. */
const renderInApp = (href: string) =>
  renderRouter(
    {
      _layout: () => <Stack screenOptions={{ headerShown: false }} />,
      "(tabs)/_layout": () => (
        <Tabs>
          <Tabs.Screen name="index" />
          <Tabs.Screen name="qada" />
        </Tabs>
      ),
      [BACK_DESTINATION.HOME.route]: Pathname,
      [BACK_DESTINATION.QADA.route]: () => (
        <>
          <QadaHome />
          <Pathname />
        </>
      ),
      [BACK_DESTINATION.QADA_BATCHES.route]: () => (
        <>
          <QadaBatches />
          <Pathname />
        </>
      ),
      [ON_TOP]: Pathname,
    },
    { initialUrl: href, wrapper: ({ children }) => <ThemeProvider>{children}</ThemeProvider> }
  );

/** The root stack's route names, bottom first. */
const rootStack = (result: Awaited<ReturnType<typeof renderInApp>>) =>
  result.getRouterState()?.routes[0]?.state?.routes.map(({ name }) => name) ?? [];

const renderHome = () => renderAt(BACK_DESTINATION.QADA.href as string);
const renderBatches = () => renderAt(BACK_DESTINATION.QADA_BATCHES.href as string);

/** The hero's one spoken name: the figure and its caption together. */
const heroLabel = (count: number) => t("a11y.qada.daysLeft", { count });
/** A stored instant as the mocked Hijri calendar writes it: the UTC day of month 2. */
const hijriDayOf = (iso: string) => `${new Date(iso).getUTCDate()} ${t("hijriMonths.1")}`;

const ramadan = (year: number) => t("qada.ramadanOf", { year });
const submitButton = (days: number) =>
  screen.getByRole("button", { name: t("qada.addBatch.add", { count: days }) });

const undoButton = () => screen.queryByRole("button", { name: t("athkar.session.undo") });
const recordButton = () => screen.getByRole("button", { name: t("qada.home.recordFast") });

describe("Qada home", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useAppStore.setState({ locale: AppLocale.EN });
    useToastStore.setState({ toast: null });
    useQadaStore.setState({ hasError: false });
    jest.mocked(QadaDB.getCompletions).mockResolvedValue([COMPLETION]);
    jest.mocked(QadaDB.getNewestCompletionId).mockResolvedValue(RECORDED_ID);
  });
  afterEach(() => act(() => i18n.changeLanguage(AppLocale.EN)));

  it("leads with the days remaining and what is completed", async () => {
    seed([NEWER, OLDER], { missed: 5, completed: 2 });
    await renderHome();

    expect(screen.getByRole("header", { name: t("qada.home.title") })).toBeTruthy();
    expect(screen.getByLabelText(heroLabel(5))).toBeTruthy();
    expect(screen.getByText(t("qada.home.madeUpOf", { count: 7, done: 2 }))).toBeTruthy();
    expect(controlProblems()).toEqual([]);
  });

  it("leaves the completed line out while nothing is completed", async () => {
    seed([OLDER], { missed: 3, completed: 0 });
    await renderHome();

    expect(screen.queryByText(t("qada.home.madeUpOf", { count: 3, done: 0 }))).toBeNull();
  });

  it("records a day off the oldest open batch and undoes that very day", async () => {
    seed([NEWER, OLDER], { missed: 5, completed: 2 });
    await renderHome();

    await userEvent.press(recordButton());

    expect(completeEntry).toHaveBeenCalledWith(OLDER.id);
    expect(screen.getByText(OLDER.notes!)).toBeTruthy();

    await userEvent.press(undoButton()!);

    expect(restoreDay).toHaveBeenCalledWith(RECORDED_ID, OLDER.id);
    expect(undoButton()).toBeNull();
  });

  it("says the day came back and moves focus to the record button", async () => {
    const focus = jest.spyOn(AccessibilityInfo, "sendAccessibilityEvent");
    const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
    seed([NEWER, OLDER], { missed: 5, completed: 2 });
    await renderHome();
    await userEvent.press(recordButton());

    await userEvent.press(undoButton()!);

    expect(announce).toHaveBeenLastCalledWith(t("a11y.qada.daysReturned", { count: 1 }));
    expect(focus).toHaveBeenCalledWith(expect.anything(), "focus");
  });

  it("gives Undo a target 44 pt wide, though its word is short", async () => {
    seed([NEWER, OLDER], { missed: 5, completed: 2 });
    await renderHome();
    await userEvent.press(recordButton());

    expect(drawnWidthOf(undoButton()!.props.style)).toBeGreaterThanOrEqual(MIN_TARGET);
  });

  it("keeps Undo after the last owed day, and undoing it brings the record button back", async () => {
    const focus = jest.spyOn(AccessibilityInfo, "sendAccessibilityEvent");
    const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
    const LAST = row({ id: 9, count: 1, notes: "Last one" });
    seed([LAST], { missed: 1, completed: 4 });
    completeEntry.mockImplementationOnce(async () => {
      const made = { ...LAST, status: QADA_ENTRY_STATUS.COMPLETED };
      useQadaStore.setState((s) => ({
        writes: s.writes + 1,
        history: [made],
        pendingEntries: [],
        totalMissed: 0,
        totalCompleted: 5,
      }));
      return RECORDED_ID;
    });
    restoreDay.mockImplementationOnce(async () => {
      useQadaStore.setState((s) => ({
        writes: s.writes + 1,
        history: [LAST],
        pendingEntries: [LAST],
        totalMissed: 1,
        totalCompleted: 4,
      }));
      return true;
    });
    await renderHome();

    await userEvent.press(recordButton());

    expect(screen.getByRole("header", { name: t("qada.home.done.title") })).toBeTruthy();
    expect(undoButton()).toBeTruthy();
    expect(announce).toHaveBeenLastCalledWith(t("a11y.qada.recordedFrom", { name: LAST.notes }));

    focus.mockClear();
    await userEvent.press(undoButton()!);

    expect(screen.getByLabelText(heroLabel(1))).toBeTruthy();
    expect(undoButton()).toBeNull();
    expect(announce).toHaveBeenLastCalledWith(t("a11y.qada.daysReturned", { count: 1 }));
    expect(focus).toHaveBeenCalledWith(expect.anything(), "focus");
  });

  it("orders the done state: title, blessing, context, undo line, row, then Add", async () => {
    const LAST = row({ id: 9, count: 1, notes: "Last one" });
    seed([LAST], { missed: 1, completed: 4 });
    completeEntry.mockImplementationOnce(async () => {
      useQadaStore.setState((s) => ({
        writes: s.writes + 1,
        history: [{ ...LAST, status: QADA_ENTRY_STATUS.COMPLETED }],
        pendingEntries: [],
        totalMissed: 0,
        totalCompleted: 5,
      }));
      return RECORDED_ID;
    });
    await renderHome();
    await userEvent.press(recordButton());

    const column = screen.getByTestId(QADA_SCREEN_PART.COLUMN);
    const order = hostNodesIn(column);
    const parts = [
      screen.getByText(t("qada.home.done.title")),
      screen.getByText(t("qada.home.done.body")),
      screen.getByText(t("qada.home.madeUpOf", { count: 5, done: 5 })),
      undoButton()!,
      screen.getByRole("button", { name: opensWith(t("qada.home.owedAndMadeUp")) }),
      screen.getByRole("button", { name: t("qada.home.empty.add") }),
    ].map((view) => order.indexOf(view));

    expect(parts.every((index) => index >= 0)).toBe(true);
    expect(parts).toEqual([...parts].sort((a, b) => a - b));
    expect(growingDownColumns(column)).toEqual([]);
  });

  it("names the batch it recorded from after the batch is gone", async () => {
    seed([NEWER, OLDER], { missed: 5, completed: 2 });
    await renderHome();
    await userEvent.press(recordButton());

    await act(() => useQadaStore.setState({ history: [NEWER], pendingEntries: [NEWER] }));

    expect(screen.getByText(OLDER.notes!)).toBeTruthy();
  });

  it("drops the undo after any other write, even one that leaves the totals", async () => {
    seed([NEWER, OLDER], { missed: 5, completed: 2 });
    await renderHome();
    await userEvent.press(recordButton());
    expect(undoButton()).toBeTruthy();

    await act(() => useQadaStore.setState((state) => ({ writes: state.writes + 1 })));

    expect(undoButton()).toBeNull();
  });

  it("restores nothing once a newer day is recorded", async () => {
    jest.mocked(QadaDB.getNewestCompletionId).mockResolvedValue(RECORDED_ID + 1);
    seed([NEWER, OLDER], { missed: 5, completed: 2 });
    await renderHome();
    await userEvent.press(recordButton());

    await userEvent.press(undoButton()!);

    expect(restoreDay).not.toHaveBeenCalled();
    expect(undoButton()).toBeNull();
  });

  it("keeps the undo when the newest day cannot be read", async () => {
    jest.mocked(QadaDB.getNewestCompletionId).mockResolvedValueOnce(null);
    seed([NEWER, OLDER], { missed: 5, completed: 2 });
    await renderHome();
    await userEvent.press(recordButton());

    await userEvent.press(undoButton()!);

    expect(restoreDay).not.toHaveBeenCalled();
    expect(undoButton()).toBeTruthy();

    await userEvent.press(undoButton()!);

    expect(restoreDay).toHaveBeenCalledWith(RECORDED_ID, OLDER.id);
  });

  it("offers no undo when another write lands while the day records", async () => {
    let finish = (_id: number | null) => {};
    completeEntry.mockImplementationOnce(
      () => new Promise<number | null>((resolve) => (finish = resolve))
    );
    seed([NEWER, OLDER], { missed: 5, completed: 2 });
    await renderHome();

    await userEvent.press(recordButton());
    // The record's own write, and one more from elsewhere.
    await act(() => useQadaStore.setState((state) => ({ writes: state.writes + 2 })));
    await act(async () => finish(RECORDED_ID));

    expect(undoButton()).toBeNull();
  });

  it("says what undo does to the day", async () => {
    seed([NEWER, OLDER], { missed: 5, completed: 2 });
    await renderHome();

    await userEvent.press(recordButton());

    expect(undoButton()!.props.accessibilityHint).toBe(t("a11y.qada.returnDaysHint", { count: 1 }));
  });

  it("reads the batches itself, and offers neither setup nor the days until they land", async () => {
    const loadData = jest.fn().mockResolvedValue(undefined);
    useQadaStore.setState({
      history: [],
      pendingEntries: [],
      loaded: false,
      loadData,
      totalMissed: 5,
      totalCompleted: 0,
      totalOriginal: 5,
      completeEntry,
      writes: 0,
    });
    await renderHome();

    expect(loadData).toHaveBeenCalledTimes(1);

    expect(screen.queryByText(t("qada.home.empty.title"))).toBeNull();
    expect(screen.queryByRole("button", { name: t("qada.home.empty.add") })).toBeNull();
    expect(screen.queryByRole("button", { name: t("qada.home.recordFast") })).toBeNull();

    await act(() =>
      useQadaStore.setState({ history: [OLDER], pendingEntries: [OLDER], loaded: true })
    );

    expect(screen.getByLabelText(heroLabel(5))).toBeTruthy();
    expect(recordButton()).toBeTruthy();
  });

  it("offers no undo and says so when the day was not recorded", async () => {
    completeEntry.mockResolvedValueOnce(null);
    seed([NEWER, OLDER], { missed: 5, completed: 2 });
    await renderHome();

    await userEvent.press(recordButton());

    expect(undoButton()).toBeNull();
    expect(useToastStore.getState().toast).toMatchObject({
      kind: TOAST_KIND.ERROR,
      message: t("qada.saveFailed"),
    });
  });

  it("says an undo was not saved and keeps Undo", async () => {
    restoreDay.mockResolvedValueOnce(false);
    seed([NEWER, OLDER], { missed: 5, completed: 2 });
    await renderHome();
    await userEvent.press(recordButton());

    await userEvent.press(undoButton()!);

    expect(undoButton()).toBeTruthy();
    expect(useToastStore.getState().toast).toMatchObject({
      kind: TOAST_KIND.ERROR,
      message: t("qada.saveFailed"),
    });
  });

  it("offers a retry, not setup, when the batches fail to load", async () => {
    const loadData = jest.fn().mockResolvedValue(undefined);
    useQadaStore.setState({
      history: [],
      pendingEntries: [],
      loaded: false,
      hasError: true,
      loadData,
      writes: 0,
    });
    await renderHome();

    expect(screen.getByText(t("qada.home.loadFailed.title"))).toBeTruthy();
    expect(screen.queryByText(t("qada.home.empty.title"))).toBeNull();
    expect(screen.queryByRole("button", { name: t("qada.home.empty.add") })).toBeNull();

    await userEvent.press(screen.getByRole("button", { name: t("common.retry") }));

    expect(loadData).toHaveBeenCalledTimes(2);
  });

  it("counts open batches that the history does not hold", async () => {
    useQadaStore.setState({
      history: [],
      pendingEntries: [OLDER],
      totalMissed: 3,
      totalCompleted: 0,
      totalOriginal: 3,
      completeEntry,
      writes: 0,
      loaded: true,
    });
    await renderHome();

    await userEvent.press(recordButton());

    expect(screen.getByText(OLDER.notes!)).toBeTruthy();
  });

  describe.each([AppLocale.EN, AppLocale.AR])("the figure in %s", (locale) => {
    beforeEach(async () => {
      useAppStore.setState({ locale });
      await act(() => i18n.changeLanguage(locale));
    });

    it.each([1, 2, 3, 11, 100])("draws %i days as the figure over its caption", async (count) => {
      seed([row({ id: 5, count })], { missed: count, completed: 0 });
      await renderHome();

      const hero = screen.getByLabelText(heroLabel(count));
      const figure = within(hero).getByText(countText(count, locale, false));
      expect(figure.props).toMatchObject({ numberOfLines: 1, adjustsFontSizeToFit: true });
      expect(within(hero).getByText(t("qada.home.daysLeft", { count }))).toBeTruthy();
    });

    it("draws no figure once every day is made up", async () => {
      seed([DONE], { missed: 0, completed: 2 });
      await renderHome();

      expect(screen.getByText(t("qada.home.done.title"))).toBeTruthy();
      expect(screen.queryByLabelText(heroLabel(0))).toBeNull();
      expect(screen.queryByText(countText(0, locale, false))).toBeNull();
    });
  });

  it("speaks the figure and its caption as one stop", async () => {
    seed([NEWER, OLDER], { missed: 5, completed: 2 });
    await renderHome();

    const hero = screen.getByLabelText(heroLabel(5));
    expect(hero.props.accessible).toBe(true);
    expect(within(hero).getByText("5")).toBeTruthy();
    expect(within(hero).getByText(t("qada.home.daysLeft", { count: 5 }))).toBeTruthy();
  });

  it("flows from the days to their context, the record button, its undo line, then the row", async () => {
    seed([NEWER, OLDER], { missed: 5, completed: 2 });
    await renderHome();
    await userEvent.press(recordButton());

    const order = hostNodesIn(screen.getByTestId(QADA_SCREEN_PART.COLUMN));
    const at = (view: Parameters<typeof order.indexOf>[0]) => order.indexOf(view);
    const parts = [
      screen.getByLabelText(heroLabel(5)),
      screen.getByText(t("qada.home.madeUpOf", { count: 7, done: 2 })),
      screen.getByText(t("qada.home.lastMadeUp", { date: hijriDayOf(COMPLETION.created_at) })),
      recordButton(),
      undoButton()!,
      screen.getByRole("button", { name: opensWith(t("qada.home.owedAndMadeUp")) }),
    ].map(at);

    expect(parts.every((index) => index >= 0)).toBe(true);
    expect(parts).toEqual([...parts].sort((a, b) => a - b));
  });

  it("says a day made up today as today", async () => {
    jest
      .mocked(QadaDB.getCompletions)
      .mockResolvedValue([{ ...COMPLETION, created_at: new Date().toISOString() }]);
    seed([NEWER, OLDER], { missed: 5, completed: 2 });
    await renderHome();

    expect(screen.getByText(t("qada.home.lastMadeUpToday"))).toBeTruthy();
    expect(QadaDB.getCompletions).toHaveBeenCalledWith(1);
  });

  it("leaves the last-made-up line out until a day is made up", async () => {
    jest.mocked(QadaDB.getCompletions).mockResolvedValue([]);
    seed([OLDER], { missed: 3, completed: 0 });
    await renderHome();

    expect(screen.queryByText(opensWith(t("qada.home.lastMadeUp", { date: "" })))).toBeNull();
  });

  it("shows the row to the rest without a count", async () => {
    seed([NEWER, OLDER], { missed: 5, completed: 2 });
    await renderHome();

    const rowButton = screen.getByRole("button", { name: opensWith(t("qada.home.owedAndMadeUp")) });
    expect(within(rowButton).queryByText("2")).toBeNull();
    expect(rowButton.props.accessibilityLabel ?? "").not.toMatch(/\d/);
  });

  // Nothing in the column grows, so the parts sit together under the header and
  // the free sky falls below them, on every window.
  describe("the column on each window", () => {
    afterEach(() => setWindow(PHONE));

    it.each(WINDOW_ROWS)("$name $orientation ($width x $height)", async (window) => {
      await setWindow(window);
      seed([NEWER, OLDER], { missed: 5, completed: 2 });
      await renderHome();

      const column = screen.getByTestId(QADA_SCREEN_PART.COLUMN);
      // The ledger's rows fill their own swipe track; nothing else grows.
      const ledger = screen.queryByTestId(QADA_SCREEN_PART.LEDGER);
      expect(growingDownColumns(column)).toEqual(ledger ? growingDownColumns(ledger) : []);

      const layout = await layOutHost(screen.getByTestId(PANE_PART.PAIR), {
        width: window.width,
        direction: AppDirection.LTR,
        errata: YOGA_ERRATA.REACT_NATIVE,
      });
      // Beside the ledger, the column fills the start pane.
      const panes = paneLayout({
        width: window.width,
        insets: { left: 0, right: 0 },
        textScale: 1,
      });
      const large = qadaLarge({ window, frame: window.width, textScale: 1, folded: false });
      const room =
        panes.panes === PANES.TWO && !large?.stack
          ? { left: panes.lead, width: panes.start }
          : cappedSpan(window, large?.stack?.column ?? EXPANDED_WIDTH.COLUMN);
      const gutter = screenGutterWidth();
      expect(layout.content(column)).toEqual({
        left: room.left + gutter,
        width: room.width - 2 * gutter,
      });
    });
  });

  describe("on a window with room for two panes", () => {
    const TURNED_DUO = { width: WINDOWS.duoInner.height, height: WINDOWS.duoInner.width };
    beforeEach(() => setWindow(TURNED_DUO));
    afterEach(() => setWindow(PHONE));

    it("lists what is owed beside the days, with no row to open it", async () => {
      seed([NEWER, OLDER], { missed: 5, completed: 2 });
      await renderHome();

      const ledger = within(screen.getByTestId(PANE_PART.END));
      expect(ledger.getByText(t("qada.batches.owed"))).toBeOnTheScreen();
      expect(ledger.getByText(ramadan(1446))).toBeOnTheScreen();
      expect(
        screen.queryByRole("button", { name: opensWith(t("qada.home.owedAndMadeUp")) })
      ).toBeNull();
      expect(
        within(screen.getByTestId(PANE_PART.START)).getByLabelText(heroLabel(5))
      ).toBeOnTheScreen();
    });

    it("sets both pane titles on one line, below the start's back row", async () => {
      seed([NEWER, OLDER], { missed: 5, completed: 2 });
      await renderHome();

      const pair = screen.getByTestId(PANE_PART.PAIR);
      const rows = await layOutHostRows(pair, {
        width: TURNED_DUO.width,
        direction: AppDirection.LTR,
        errata: YOGA_ERRATA.REACT_NATIVE,
      });
      const counter = rows(screen.getByRole("header", { name: t("qada.home.title") }));
      const ledger = rows(screen.getByRole("header", { name: t("qada.home.owedAndMadeUp") }));
      const back = rows(
        screen.getByRole("button", {
          name: t("a11y.backTo", { screen: t(BACK_DESTINATION.TOOLS.title) }),
        })
      );
      expect(ledger.top).toBe(counter.top);
      expect(counter.top).toBeGreaterThanOrEqual(back.top + back.height);
    });

    it("keeps every control on a 44 pt target with a day just recorded", async () => {
      seed([NEWER, OLDER], { missed: 5, completed: 2 });
      await renderHome();
      await userEvent.press(recordButton());

      expect(undoButton()).toBeOnTheScreen();
      expect(controlProblems()).toEqual([]);
    });

    it("closes the page of what is owed when the window widens, so the ledger shows once", async () => {
      await setWindow(PHONE);
      seed([NEWER, OLDER], { missed: 5, completed: 2 });
      await renderHome();
      await userEvent.press(
        screen.getByRole("button", { name: opensWith(t("qada.home.owedAndMadeUp")) })
      );
      expect(screen.getAllByTestId("pathname")[0].props.children).toBe(
        BACK_DESTINATION.QADA_BATCHES.href
      );

      await setWindow(TURNED_DUO);

      expect(
        screen.getAllByTestId("pathname").map(({ props }) => props.children as string)
      ).toEqual([BACK_DESTINATION.QADA.href]);
      expect(
        screen.getAllByText(t("qada.batches.owed"), { includeHiddenElements: true })
      ).toHaveLength(1);
    });

    it("closes only the page of what is owed when it widens under another page", async () => {
      await setWindow(PHONE);
      seed([NEWER, OLDER], { missed: 5, completed: 2 });
      const result = await renderInApp(BACK_DESTINATION.QADA.href as string);
      await userEvent.press(
        screen.getByRole("button", { name: opensWith(t("qada.home.owedAndMadeUp")) })
      );
      await act(() => router.push(`./${ON_TOP}`));

      await setWindow(TURNED_DUO);

      expect(rootStack(result)).toEqual([TAB_GROUP, ON_TOP]);
      expect(result.getPathname()).toBe(`/${ON_TOP}`);
    });

    it("lands on the counter with the ledger from a link over another tab", async () => {
      seed([NEWER, OLDER], { missed: 5, completed: 2 });
      const result = await renderInApp(BACK_DESTINATION.HOME.href as string);

      await act(() => router.push(BACK_DESTINATION.QADA_BATCHES.href));

      expect(rootStack(result)).toEqual([TAB_GROUP]);
      expect(result.getPathname()).toBe(BACK_DESTINATION.QADA.href);
      expect(
        within(screen.getByTestId(PANE_PART.END)).getByText(t("qada.batches.owed"))
      ).toBeOnTheScreen();
    });

    it("keeps the page and what was typed in an edit while the window widens", async () => {
      await setWindow(PHONE);
      seed([NEWER, OLDER], { missed: 5, completed: 2 });
      const result = await renderInApp(BACK_DESTINATION.QADA_BATCHES.href as string);
      await userEvent.press(screen.getAllByRole("button", { name: opensWith(OLDER.notes!) })[0]);
      await userEvent.press(screen.getByRole("button", { name: t("qada.batch.edit") }));
      await userEvent.type(screen.getByLabelText(t("qada.addBatch.name")), " home");

      await setWindow(TURNED_DUO);
      expect(result.getPathname()).toBe(BACK_DESTINATION.QADA_BATCHES.href);
      expect(screen.getByLabelText(t("qada.addBatch.name")).props.value).toBe(
        `${OLDER.notes} home`
      );

      await userEvent.press(screen.getByRole("button", { name: t("common.cancel") }));
      expect(result.getPathname()).toBe(BACK_DESTINATION.QADA.href);
    });

    it("waits for a fold report before redirecting a cold-linked ledger", async () => {
      seed([NEWER, OLDER], { missed: 5, completed: 2 });
      regionsMock.ready = false;
      try {
        const href = BACK_DESTINATION.QADA_BATCHES.href as string;
        const result = await renderAt(href, true);
        expect(result.getPathname()).toBe(href);

        await reportRegions([
          division({
            x: Math.floor(TURNED_DUO.width / 4),
            y: 0,
            width: 40,
            height: TURNED_DUO.height,
          }),
        ]);
        expect(result.getPathname()).toBe(href);

        await reportRegions([]);
        expect(result.getPathname()).toBe(BACK_DESTINATION.QADA.href);
      } finally {
        resetRegions();
      }
    });

    it("opens the counter, with the ledger beside it, from a link to what is owed", async () => {
      seed([NEWER, OLDER], { missed: 5, completed: 2 });
      await renderBatches();

      expect(
        screen.getAllByTestId("pathname").map(({ props }) => props.children as string)
      ).toEqual([BACK_DESTINATION.QADA.href]);
      expect(
        within(screen.getByTestId(PANE_PART.END)).getByText(t("qada.batches.owed"))
      ).toBeOnTheScreen();
    });

    it("gives the whole window to the counter while nothing is owed or made up", async () => {
      seed([], { missed: 0, completed: 0 });
      await renderHome();

      expect(screen.getByText(t("qada.home.empty.title"))).toBeOnTheScreen();
      expect(screen.queryByTestId(PANE_PART.END)).toBeNull();
    });

    it("shows one add once every day is made up: the ledger's", async () => {
      seed([DONE], { missed: 0, completed: DONE.count });
      await renderHome();

      const adds = screen.getAllByRole("button", { name: t("qada.home.empty.add") });
      expect(adds).toHaveLength(1);
      expect(
        within(screen.getByTestId(PANE_PART.END)).getByRole("button", {
          name: t("qada.home.empty.add"),
        })
      ).toBe(adds[0]);
      await userEvent.press(adds[0]);
      expect(screen.getByText(t("qada.addBatch.missedDays"))).toBeOnTheScreen();
    });

    it("keeps an open edit and what was typed while the window drops to one pane", async () => {
      const named = row({ id: 5, count: 3, notes: "Travel" });
      seed([named], { missed: named.count, completed: 0 });
      await renderHome();
      const ledger = within(screen.getByTestId(PANE_PART.END));
      await userEvent.press(ledger.getAllByRole("button", { name: opensWith("Travel") })[0]);
      await userEvent.press(screen.getByRole("button", { name: t("qada.batch.edit") }));
      await userEvent.type(screen.getByLabelText(t("qada.addBatch.name")), " home");

      // The open sheet hides the screen behind it from the reader.
      const hidden = { includeHiddenElements: true };
      await setWindow(WINDOWS.duoInner);
      expect(screen.queryByTestId(PANE_PART.END, hidden)).toBeNull();
      expect(screen.getByLabelText(t("qada.addBatch.name")).props.value).toBe("Travel home");

      await setWindow(TURNED_DUO);
      expect(screen.getByTestId(PANE_PART.END, hidden)).toBeOnTheScreen();
      expect(screen.getByLabelText(t("qada.addBatch.name")).props.value).toBe("Travel home");
    });

    it("moves the reader to the counter once the sheet that deleted the last batch is gone", async () => {
      const focus = jest.spyOn(AccessibilityInfo, "sendAccessibilityEvent");
      seed([OLDER], { missed: OLDER.count, completed: 0 });
      deleteEntryWithUndo.mockImplementationOnce(async () => {
        seed([], { missed: 0, completed: 0 });
        return { entry: OLDER, deletedAt: new Date().toISOString(), removed: OLDER.count };
      });
      await renderHome();
      const ledger = within(screen.getByTestId(PANE_PART.END));
      await userEvent.press(ledger.getAllByRole("button", { name: opensWith(OLDER.notes!) })[0]);
      // Whether the sheet still covers the app as each focus move is sent.
      const sheetUp: boolean[] = [];
      focus.mockImplementation(() => {
        sheetUp.push(screen.queryByTestId(ACTIONSHEET_PART.LAYER, HIDDEN) !== null);
      });

      await userEvent.press(screen.getByRole("button", { name: t("qada.batch.delete") }));

      expect(screen.queryByTestId(PANE_PART.END, HIDDEN)).toBeNull();
      const [node, event] = focus.mock.lastCall ?? [];
      expect(event).toBe("focus");
      expect(sheetUp.at(-1)).toBe(false);
      // The counter's heading, standing in for the figure while nothing is owed.
      expect(node).toMatchObject({ props: { children: t("qada.home.empty.title") } });
      focus.mockRestore();
    });

    it("leaves the reader's focus alone when the window drops to one pane", async () => {
      const focus = jest.spyOn(AccessibilityInfo, "sendAccessibilityEvent");
      seed([NEWER, OLDER], { missed: 5, completed: 2 });
      await renderHome();
      focus.mockClear();

      await setWindow(WINDOWS.duoInner);

      expect(screen.queryByTestId(PANE_PART.END)).toBeNull();
      expect(focus).not.toHaveBeenCalled();
    });

    it("waits for the batches before it draws, so the counter does not move", async () => {
      seed([NEWER, OLDER], { missed: 5, completed: 2 });
      const loadData = jest.fn(async () => {});
      useQadaStore.setState({ loaded: false, history: [], pendingEntries: [], loadData });
      await renderHome();

      expect(loadData).toHaveBeenCalled();
      expect(screen.queryByTestId(PANE_PART.PAIR)).toBeNull();

      await act(async () => seed([NEWER, OLDER], { missed: 5, completed: 2 }));
      expect(screen.getByTestId(PANE_PART.END)).toBeOnTheScreen();
    });
  });

  describe("on a large upright window", () => {
    afterEach(() => setWindow(PHONE));
    const UPRIGHT = [
      ["an iPad", WINDOWS.ipad13],
      ["an open Duo", WINDOWS.duoInner],
    ] as const;

    it.each(UPRIGHT)("stacks what is owed under the days on %s", async (_name, window) => {
      await setWindow(window);
      seed([NEWER, OLDER], { missed: 5, completed: 2 });
      await renderHome();

      const column = within(screen.getByTestId(QADA_SCREEN_PART.COLUMN));
      expect(column.getByLabelText(heroLabel(5))).toBeOnTheScreen();
      expect(column.getByRole("header", { name: t("qada.home.owedAndMadeUp") })).toBeOnTheScreen();
      expect(column.getByText(t("qada.batches.owed"))).toBeOnTheScreen();
      expect(screen.queryByTestId(PANE_PART.END)).toBeNull();
      expect(
        screen.queryByRole("button", { name: opensWith(t("qada.home.owedAndMadeUp")) })
      ).toBeNull();
    });

    it.each(UPRIGHT)("keeps every control on a 44 pt target on %s", async (_name, window) => {
      await setWindow(window);
      seed([NEWER, OLDER], { missed: 5, completed: 2 });
      await renderHome();
      await userEvent.press(recordButton());

      expect(undoButton()).toBeOnTheScreen();
      expect(controlProblems()).toEqual([]);
    });

    it.each(UPRIGHT)("sets the button beside the days on %s", async (_name, window) => {
      await setWindow(window);
      seed([NEWER, OLDER], { missed: 5, completed: 2 });
      await renderHome();

      const layout = { width: window.width, direction: AppDirection.LTR };
      const pair = screen.getByTestId(PANE_PART.PAIR);
      const rows = await layOutHostRows(pair, { ...layout, errata: YOGA_ERRATA.REACT_NATIVE });
      const button = rows(recordButton());
      const ledger = rows(screen.getByText(t("qada.batches.owed")));
      const lastLine = rows(screen.getByText(opensWith(t("qada.home.lastMadeUp", { date: "" }))));
      // Each box rounds to the grid on its own.
      const apart = button.top + button.height - (lastLine.top + lastLine.height);
      expect(Math.abs(apart)).toBeLessThanOrEqual(1);
      expect(ledger.top).toBeGreaterThan(button.top + button.height);
    });

    it.each(UPRIGHT)("gives the figure a line its digits fit in on %s", async (_name, window) => {
      await setWindow(window);
      seed([NEWER, OLDER], { missed: 5, completed: 2 });
      await renderHome();

      const figure = within(screen.getByLabelText(heroLabel(5))).getByText(
        countText(5, AppLocale.EN, false)
      );
      const { fontSize, lineHeight } = StyleSheet.flatten(figure.props.style);
      expect(lineHeight).toBeGreaterThanOrEqual(Number(fontSize) * 1.25);
    });

    it.each(UPRIGHT)("sizes a long count itself on %s", async (_name, window) => {
      await setWindow(window);
      seed([{ ...OLDER, count: 1284 }], { missed: 1284, completed: 0 });
      await renderHome();

      const text = countText(1284, AppLocale.EN, false);
      const figure = within(screen.getByLabelText(heroLabel(1284))).getByText(text);
      const { counter } = qadaLarge({ window, frame: window.width, textScale: 1, folded: false })
        ?.stack ?? { counter: 0 };
      const { fontSize } = StyleSheet.flatten(figure.props.style);
      // Shrunk by the system, the digits drop in their line onto the caption.
      expect(figure.props.adjustsFontSizeToFit).toBeFalsy();
      expect(Number(fontSize) * QADA_LARGE.digit.share * text.length).toBeLessThanOrEqual(counter);
    });

    it.each(UPRIGHT)("keeps a thousands comma off the caption on %s", async (_name, window) => {
      await setWindow(window);
      seed([{ ...OLDER, count: 1284 }], { missed: 1284, completed: 0 });
      await renderHome();

      const layout = { width: window.width, direction: AppDirection.LTR };
      const pair = screen.getByTestId(PANE_PART.PAIR);
      const rows = await layOutHostRows(pair, { ...layout, errata: YOGA_ERRATA.REACT_NATIVE });
      const figure = rows(screen.getByText(countText(1284, AppLocale.EN, false)));
      const caption = rows(screen.getByText(t("qada.home.daysLeft", { count: 1284 })));
      expect(caption.top).toBeGreaterThanOrEqual(figure.top + figure.height - 1);
    });

    it("leaves the ledger where it is when a day is recorded", async () => {
      await setWindow(WINDOWS.ipad13);
      seed([NEWER, OLDER], { missed: 5, completed: 2 });
      await renderHome();
      const ledgerTop = async () => {
        const rows = await layOutHostRows(screen.getByTestId(PANE_PART.PAIR), {
          width: WINDOWS.ipad13.width,
          direction: AppDirection.LTR,
          errata: YOGA_ERRATA.REACT_NATIVE,
        });
        return rows(screen.getByText(t("qada.batches.owed"))).top;
      };
      const before = await ledgerTop();

      await userEvent.press(recordButton());

      expect(undoButton()).toBeOnTheScreen();
      expect(await ledgerTop()).toBe(before);
    });

    it("shows one add once every day is made up: the ledger's", async () => {
      await setWindow(WINDOWS.ipad13);
      seed([DONE], { missed: 0, completed: DONE.count });
      await renderHome();

      expect(screen.getByRole("header", { name: t("qada.home.done.title") })).toBeOnTheScreen();
      expect(screen.getAllByRole("button", { name: t("qada.home.empty.add") })).toHaveLength(1);
    });

    it("has no ledger while nothing is owed or made up", async () => {
      await setWindow(WINDOWS.ipad13);
      seed([], { missed: 0, completed: 0 });
      await renderHome();

      expect(screen.getByText(t("qada.home.empty.title"))).toBeOnTheScreen();
      expect(screen.queryByRole("header", { name: t("qada.home.owedAndMadeUp") })).toBeNull();
      expect(screen.getAllByRole("button", { name: t("qada.home.empty.add") })).toHaveLength(1);
    });

    it("waits for the batches before it draws, so the counter does not move", async () => {
      await setWindow(WINDOWS.duoInner);
      seed([NEWER, OLDER], { missed: 5, completed: 2 });
      useQadaStore.setState({
        loaded: false,
        history: [],
        pendingEntries: [],
        loadData: jest.fn(async () => {}),
      });
      await renderHome();

      expect(screen.queryByTestId(PANE_PART.PAIR)).toBeNull();
    });

    it("opens the counter over the ledger from a link to what is owed", async () => {
      await setWindow(WINDOWS.duoInner);
      seed([NEWER, OLDER], { missed: 5, completed: 2 });
      await renderBatches();

      expect(
        screen.getAllByTestId("pathname").map(({ props }) => props.children as string)
      ).toEqual([BACK_DESTINATION.QADA.href]);
      expect(screen.getAllByText(t("qada.batches.owed"), HIDDEN)).toHaveLength(1);
    });

    it("moves the reader to the counter once the last batch is deleted", async () => {
      await setWindow(WINDOWS.duoInner);
      const focus = jest.spyOn(AccessibilityInfo, "sendAccessibilityEvent");
      seed([OLDER], { missed: OLDER.count, completed: 0 });
      await renderHome();
      focus.mockClear();

      await act(async () => seed([], { missed: 0, completed: 0 }));

      const [node] = focus.mock.lastCall ?? [];
      expect(node).toMatchObject({ props: { children: t("qada.home.empty.title") } });
      focus.mockRestore();
    });
  });

  describe("across the two-pane threshold while open", () => {
    // Too short for the large layout, so only the panes decide.
    const AT = { width: 696, height: 600 };
    const SHORT = { width: 695, height: 600 };
    afterEach(() => setWindow(PHONE));

    const opener = () =>
      screen.queryByRole("button", { name: opensWith(t("qada.home.owedAndMadeUp")) });

    it.each([
      ["widening", SHORT, AT],
      ["narrowing", AT, SHORT],
    ])("%s, the ledger and its row swap places", async (_name, from, to) => {
      seed([NEWER, OLDER], { missed: 5, completed: 2 });
      await setWindow(from);
      await renderHome();
      const wide = from === AT;
      expect(screen.queryByTestId(PANE_PART.END) !== null).toBe(wide);
      expect(opener() === null).toBe(wide);

      await setWindow(to);
      expect(screen.queryByTestId(PANE_PART.END) !== null).toBe(!wide);
      expect(opener() === null).toBe(!wide);
      expect(screen.getByLabelText(heroLabel(5))).toBeOnTheScreen();

      await setWindow(from);
      expect(screen.queryByTestId(PANE_PART.END) !== null).toBe(wide);
    });
  });

  it("keeps the ledger a row away on a phone", async () => {
    seed([NEWER, OLDER], { missed: 5, completed: 2 });
    await renderHome();

    expect(screen.queryByTestId(PANE_PART.END)).toBeNull();
    expect(screen.queryByText(t("qada.batches.owed"))).toBeNull();
    expect(
      screen.getByRole("button", { name: opensWith(t("qada.home.owedAndMadeUp")) })
    ).toBeOnTheScreen();
  });

  it("opens the batches from its one row", async () => {
    seed([NEWER, OLDER], { missed: 5, completed: 2 });
    await renderHome();

    await userEvent.press(
      screen.getByRole("button", { name: opensWith(t("qada.home.owedAndMadeUp")) })
    );

    expect(screen.getByTestId("pathname")).toHaveTextContent(
      BACK_DESTINATION.QADA_BATCHES.href as string
    );
  });

  it("says how qada works and offers to add the missed days while there are none", async () => {
    seed([], { missed: 0, completed: 0 });
    await renderHome();

    expect(screen.getByRole("header", { name: t("qada.home.empty.title") })).toBeTruthy();
    expect(screen.getByText(t("qada.home.empty.body"))).toBeTruthy();
    expect(screen.queryByRole("button", { name: t("qada.home.recordFast") })).toBeNull();
    expect(screen.getAllByRole("button", { name: t("qada.home.empty.add") })).toHaveLength(1);

    await userEvent.press(screen.getByRole("button", { name: t("qada.home.empty.add") }));

    expect(screen.getByText(t("qada.addBatch.missedDays"))).toBeTruthy();
  });

  it("names the latest Ramadan that has begun unless another is chosen", async () => {
    seed([], { missed: 0, completed: 0 });
    await renderHome();
    await userEvent.press(screen.getByRole("button", { name: t("qada.home.empty.add") }));

    // The mocked calendar is in Safar 1448, so Ramadan 1447 is the latest begun.
    expect(screen.getByRole("radio", { name: ramadan(1447) })).toBeSelected();
    expect(screen.getByRole("radio", { name: ramadan(1446) })).not.toBeSelected();
    await userEvent.press(screen.getByRole("radio", { name: t("qada.days", { count: 30 }) }));
    await userEvent.press(submitButton(30));

    expect(addMissed).toHaveBeenCalledWith(30, undefined, 1447);
  });

  it("names the Ramadan before it when that one is chosen", async () => {
    seed([], { missed: 0, completed: 0 });
    await renderHome();
    await userEvent.press(screen.getByRole("button", { name: t("qada.home.empty.add") }));

    await userEvent.press(screen.getByRole("radio", { name: ramadan(1446) }));
    await userEvent.press(submitButton(1));

    expect(addMissed).toHaveBeenCalledWith(1, undefined, 1446);
  });

  it("names a batch in the reader's own words under Other", async () => {
    seed([], { missed: 0, completed: 0 });
    await renderHome();
    await userEvent.press(screen.getByRole("button", { name: t("qada.home.empty.add") }));
    expect(screen.queryByLabelText(t("qada.addBatch.name"))).toBeNull();
    expect(screen.queryByText(t("qada.addBatch.name"))).toBeNull();

    await userEvent.press(screen.getByRole("radio", { name: t("qada.days", { count: 3 }) }));
    expect(screen.getByRole("radio", { name: t("qada.days", { count: 3 }) })).toBeSelected();
    await userEvent.press(screen.getByRole("radio", { name: t("qada.addBatch.otherRamadan") }));
    const note = screen.getByLabelText(t("qada.addBatch.name"));
    expect(StyleSheet.flatten(note.props.style).minHeight).toBeGreaterThanOrEqual(MIN_TARGET);
    await userEvent.type(note, "Travel");
    await userEvent.press(submitButton(3));

    expect(addMissed).toHaveBeenCalledWith(3, "Travel");
  });

  // A keyboard raises only the sheet's foot: on a short screen it covers the body's end.
  it("keeps the note field and the add button in the sheet's foot, above a keyboard", async () => {
    seed([], { missed: 0, completed: 0 });
    await renderHome();
    await userEvent.press(screen.getByRole("button", { name: t("qada.home.empty.add") }));
    await userEvent.press(screen.getByRole("radio", { name: t("qada.addBatch.otherRamadan") }));

    const foot = screen.getByTestId(ACTIONSHEET_PART.FOOTER);
    expect(
      within(foot).getByRole("button", { name: t("qada.addBatch.add", { count: 1 }) })
    ).toBeTruthy();
    // The card says what the field is for, as the body's cards do.
    expect(within(foot).getByText(t("qada.addBatch.name"))).toBeTruthy();
    expect(within(foot).getByLabelText(t("qada.addBatch.name")).props.placeholder).toBe(
      t("qada.addBatch.nameHint")
    );
  });

  it("offers three, seven and thirty days as quick sizes", async () => {
    seed([], { missed: 0, completed: 0 });
    await renderHome();
    await userEvent.press(screen.getByRole("button", { name: t("qada.home.empty.add") }));

    // The stepper shares the name; the quick sizes are the choice among them.
    const [sizes] = screen
      .getAllByLabelText(t("qada.addBatch.days"))
      .filter((element) => element.props.accessibilityRole === "radiogroup");
    expect(
      within(sizes)
        .getAllByRole("radio")
        .map((chip) => chip.props.accessibilityLabel)
    ).toEqual([3, 7, 30].map((count) => t("qada.days", { count })));
  });

  it("adds one batch however fast the button is pressed", async () => {
    let finish = (_added: boolean) => {};
    addMissed.mockImplementationOnce(() => new Promise<boolean>((resolve) => (finish = resolve)));
    seed([], { missed: 0, completed: 0 });
    await renderHome();
    await userEvent.press(screen.getByRole("button", { name: t("qada.home.empty.add") }));

    const submit = submitButton(1);
    await userEvent.press(submit);
    await userEvent.press(submit);
    await act(async () => finish(true));

    expect(addMissed).toHaveBeenCalledTimes(1);
  });

  it("meets the control checklist with the add sheet open", async () => {
    seed([], { missed: 0, completed: 0 });
    await renderHome();
    await userEvent.press(screen.getByRole("button", { name: t("qada.home.empty.add") }));

    // The scrim fills the screen; under jest it has no frame to measure.
    const scrim = `${t("a11y.dismiss")}: under 44pt`;
    expect(controlProblems().filter((problem) => problem !== scrim)).toEqual([]);
  });

  it("marks every day made up with praise and a prayer for acceptance", async () => {
    seed([DONE], { missed: 0, completed: 2 });
    await renderHome();

    expect(screen.getByText(t("qada.home.done.title"))).toBeTruthy();
    expect(screen.getByText(t("qada.home.done.body"))).toBeTruthy();
    expect(screen.getByText(t("qada.home.madeUpOf", { count: 2, done: 2 }))).toBeTruthy();
    expect(
      screen.getByRole("button", { name: opensWith(t("qada.home.owedAndMadeUp")) })
    ).toBeTruthy();
    expect(screen.getByRole("button", { name: t("qada.home.empty.add") })).toBeTruthy();
    expect(screen.queryByRole("button", { name: t("qada.home.recordFast") })).toBeNull();
  });
});

describe("Qada batches", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useAppStore.setState({ locale: AppLocale.EN });
    useToastStore.setState({ toast: null });
    jest.mocked(QadaDB.getCompletions).mockResolvedValue([COMPLETION]);
  });

  const removeHint = (count: number) => t("a11y.qada.returnDaysHint", { count });
  const saveFailed = { kind: TOAST_KIND.ERROR, message: t("qada.saveFailed") };

  it("offers Undo after deleting a batch and restores that deletion", async () => {
    seed([NEWER, OLDER], { missed: 5, completed: 2 });
    const deletion = {
      entry: OLDER,
      deletedAt: new Date().toISOString(),
      removed: OLDER.count,
    };
    deleteEntryWithUndo.mockResolvedValueOnce(deletion);
    await renderBatches();
    await userEvent.press(screen.getAllByRole("button", { name: opensWith(OLDER.notes!) })[0]);

    await userEvent.press(screen.getByRole("button", { name: t("qada.batch.delete") }));

    expect(deleteEntryWithUndo).toHaveBeenCalledWith(OLDER.id);
    const toast = useToastStore.getState().toast;
    expect(toast).toMatchObject({
      message: t("qada.removed"),
      action: { label: t("athkar.session.undo") },
    });
    expect(toast).not.toHaveProperty("durationMs");
    const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
    await act(async () => toast!.action!.onPress());
    expect(restoreDeletedEntry).toHaveBeenCalledWith(deletion);
    expect(announce).toHaveBeenLastCalledWith(t("a11y.qada.batchReturned"));
  });

  it("says a removed batch could not be brought back", async () => {
    seed([NEWER, OLDER], { missed: 5, completed: 2 });
    deleteEntryWithUndo.mockResolvedValueOnce({
      entry: OLDER,
      deletedAt: new Date().toISOString(),
      removed: OLDER.count,
    });
    restoreDeletedEntry.mockResolvedValueOnce(false);
    await renderBatches();
    await userEvent.press(screen.getAllByRole("button", { name: opensWith(OLDER.notes!) })[0]);
    await userEvent.press(screen.getByRole("button", { name: t("qada.batch.delete") }));

    const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
    await act(async () => useToastStore.getState().toast!.action!.onPress());

    expect(useToastStore.getState().toast).toMatchObject(saveFailed);
    expect(announce).not.toHaveBeenCalledWith(t("a11y.qada.batchReturned"));
  });

  it("offers no Undo when deleting a batch fails", async () => {
    seed([NEWER, OLDER], { missed: 5, completed: 2 });
    await renderBatches();
    await userEvent.press(screen.getAllByRole("button", { name: opensWith(OLDER.notes!) })[0]);

    await userEvent.press(screen.getByRole("button", { name: t("qada.batch.delete") }));

    expect(deleteEntryWithUndo).toHaveBeenCalledWith(OLDER.id);
    expect(useToastStore.getState().toast).toMatchObject(saveFailed);
    expect(useToastStore.getState().toast?.action).toBeUndefined();
  });

  it("says a batch action was not saved", async () => {
    completeEntry.mockResolvedValueOnce(null);
    seed([NEWER, OLDER], { missed: 5, completed: 2 });
    await renderBatches();

    await userEvent.press(screen.getAllByRole("button", { name: opensWith(OLDER.notes!) })[0]);
    await userEvent.press(screen.getByRole("button", { name: t("qada.batch.recordOne") }));

    expect(useToastStore.getState().toast).toMatchObject(saveFailed);
  });

  it("offers Undo after recording one day and gives the day back to that batch", async () => {
    seed([NEWER, OLDER], { missed: 5, completed: 2 });
    await renderBatches();
    await userEvent.press(screen.getAllByRole("button", { name: opensWith(OLDER.notes!) })[0]);

    await userEvent.press(screen.getByRole("button", { name: t("qada.batch.recordOne") }));

    expect(completeEntry).toHaveBeenCalledWith(OLDER.id);
    const toast = useToastStore.getState().toast;
    expect(toast).toMatchObject({
      kind: TOAST_KIND.INFO,
      message: t("qada.batch.recorded", { count: 1, name: OLDER.notes }),
      action: { label: t("athkar.session.undo") },
    });
    const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
    await act(async () => toast!.action!.onPress());
    expect(restoreDay).toHaveBeenCalledWith(RECORDED_ID, OLDER.id);
    expect(announce).toHaveBeenLastCalledWith(t("a11y.qada.daysReturned", { count: 1 }));
  });

  it("offers Undo after recording every day and gives them back to that batch", async () => {
    seed([NEWER, OLDER], { missed: 5, completed: 2 });
    await renderBatches();
    await userEvent.press(screen.getAllByRole("button", { name: opensWith(OLDER.notes!) })[0]);

    await userEvent.press(screen.getByRole("button", { name: t("qada.batch.recordAll") }));

    expect(completeSpecificEntry).toHaveBeenCalledWith(OLDER.id);
    const toast = useToastStore.getState().toast;
    expect(toast).toMatchObject({
      message: t("qada.batch.recorded", { count: OLDER.count, name: OLDER.notes }),
      action: { label: t("athkar.session.undo") },
    });
    const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
    await act(async () => toast!.action!.onPress());
    expect(restoreDay).toHaveBeenCalledWith(RECORDED_ALL_ID, OLDER.id);
    expect(announce).toHaveBeenLastCalledWith(t("a11y.qada.daysReturned", { count: OLDER.count }));
  });

  it("names an unnamed batch in the toast", async () => {
    seed([NEWER, OLDER], { missed: 5, completed: 2 });
    await renderBatches();
    await userEvent.press(
      screen.getAllByRole("button", { name: opensWith(t("qada.batch.unnamed")) })[0]
    );

    await userEvent.press(screen.getByRole("button", { name: t("qada.batch.recordOne") }));

    expect(useToastStore.getState().toast?.message).toBe(
      t("qada.batch.recorded", { count: 1, name: t("qada.batch.unnamed") })
    );
  });

  it("says an undone record could not be saved", async () => {
    restoreDay.mockResolvedValueOnce(false);
    seed([NEWER, OLDER], { missed: 5, completed: 2 });
    await renderBatches();
    await userEvent.press(screen.getAllByRole("button", { name: opensWith(OLDER.notes!) })[0]);
    await userEvent.press(screen.getByRole("button", { name: t("qada.batch.recordAll") }));

    const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
    await act(async () => useToastStore.getState().toast!.action!.onPress());

    expect(useToastStore.getState().toast).toMatchObject(saveFailed);
    expect(announce).not.toHaveBeenCalled();
  });

  it("offers no Undo when recording every day fails", async () => {
    completeSpecificEntry.mockResolvedValueOnce(null);
    seed([NEWER, OLDER], { missed: 5, completed: 2 });
    await renderBatches();
    await userEvent.press(screen.getAllByRole("button", { name: opensWith(OLDER.notes!) })[0]);

    await userEvent.press(screen.getByRole("button", { name: t("qada.batch.recordAll") }));

    expect(useToastStore.getState().toast).toMatchObject(saveFailed);
    expect(useToastStore.getState().toast?.action).toBeUndefined();
  });

  it("offers Record all only when the batch has more than one day", async () => {
    const single = row({ id: 5, count: 1, notes: "Single", created_at: isoDaysAgo(50) });
    seed([NEWER, single], { missed: 3, completed: 0 });
    await renderBatches();

    await userEvent.press(screen.getAllByRole("button", { name: opensWith(single.notes!) })[0]);

    expect(screen.getByRole("button", { name: t("qada.batch.recordOne") })).toBeTruthy();
    expect(screen.queryByRole("button", { name: t("qada.batch.recordAll") })).toBeNull();
  });

  it("says a recorded day could not be returned", async () => {
    restoreDay.mockResolvedValueOnce(false);
    seed([NEWER, OLDER], { missed: 5, completed: 2 });
    await renderBatches();

    const day = await screen.findByHintText(removeHint(COMPLETION.count));
    await act(() =>
      fireEvent(day, "accessibilityAction", { nativeEvent: { actionName: A11Y_ACTION.REMOVE } })
    );

    expect(useToastStore.getState().toast).toMatchObject(saveFailed);
  });

  it("tells a failed history read from an empty one, and reads again on retry", async () => {
    jest.mocked(QadaDB.getCompletions).mockRejectedValueOnce(new Error("read failed"));
    seed([OLDER], { missed: 3, completed: 0 });
    await renderBatches();

    expect(await screen.findByText(t("qada.history.loadFailed.title"))).toBeTruthy();
    expect(screen.queryByText(t("qada.noHistory"))).toBeNull();
    expect(controlProblems()).toEqual([]);

    await userEvent.press(screen.getByRole("button", { name: t("common.retry") }));

    expect(await screen.findByHintText(removeHint(COMPLETION.count))).toBeTruthy();
    expect(screen.queryByText(t("qada.history.loadFailed.title"))).toBeNull();
  });

  it("names a batch by its Ramadan in the reader's language", async () => {
    seed([row({ id: 4, count: 30, ramadan_year: 1446 })], { missed: 30, completed: 0 });
    await renderBatches();

    expect(screen.getByRole("button", { name: opensWith(ramadan(1446)) })).toBeTruthy();
  });

  it("lists every batch, oldest first, and opens an open one's actions", async () => {
    seed([DONE, NEWER, OLDER], { missed: 5, completed: 2 });
    await renderBatches();

    const open = screen.getAllByRole("button", {
      name: new RegExp(`^(${OLDER.notes}|${t("qada.batch.unnamed")})`),
    });
    expect(open.map((button) => button.props.accessibilityLabel)).toEqual([
      expect.stringMatching(opensWith(OLDER.notes!)),
      expect.stringMatching(opensWith(t("qada.batch.unnamed"))),
    ]);
    expect(open[0].props.accessibilityHint).toBe(t("a11y.qada.batchActionsHint"));
    expect(screen.queryByRole("button", { name: new RegExp(DONE.notes!) })).toBeNull();
    expect(screen.queryByRole("header", { name: DONE.notes! })).toBeNull();
    expect(screen.getByLabelText(opensWith(DONE.notes!))).toBeTruthy();

    await userEvent.press(open[0]);

    expect(screen.getByRole("button", { name: t("qada.batch.recordOne") })).toBeTruthy();
    expect(screen.getByRole("button", { name: t("qada.batch.recordAll") })).toBeTruthy();
    expect(screen.getByRole("button", { name: t("qada.batch.delete") })).toBeTruthy();
  });

  it("keeps what is owed apart from what is made up", async () => {
    seed([DONE, NEWER, OLDER], { missed: 5, completed: 2 });
    await renderBatches();
    await screen.findByHintText(removeHint(COMPLETION.count));
    const section = (title: string) =>
      screen
        .getAllByTestId(SECTION_PART.FRAME)
        .find((frame) => within(frame).queryByRole("header", { name: title }))!;

    expect(screen.getByRole("header", { name: t("qada.home.owedAndMadeUp") })).toBeTruthy();
    const owed = section(t("qada.batches.owed"));
    expect(within(owed).getByRole("button", { name: opensWith(OLDER.notes!) })).toBeTruthy();
    expect(within(owed).getByRole("button", { name: t("qada.home.empty.add") })).toBeTruthy();
    expect(within(owed).queryByLabelText(opensWith(DONE.notes!))).toBeNull();
    const madeUp = section(t("qada.batches.madeUp"));
    expect(within(madeUp).getByLabelText(opensWith(DONE.notes!))).toBeTruthy();
    expect(within(madeUp).getByHintText(removeHint(COMPLETION.count))).toBeTruthy();
    expect(within(madeUp).queryByRole("button", { name: opensWith(OLDER.notes!) })).toBeNull();
  });

  it("returns a recorded day through the row's remove action", async () => {
    seed([NEWER, OLDER], { missed: 5, completed: 2 });
    await renderBatches();

    const day = await screen.findByHintText(removeHint(COMPLETION.count));
    await act(() =>
      fireEvent(day, "accessibilityAction", { nativeEvent: { actionName: A11Y_ACTION.REMOVE } })
    );

    expect(restoreDay).toHaveBeenCalledWith(COMPLETION.id);
  });

  it("says so when no day is recorded yet", async () => {
    jest.mocked(QadaDB.getCompletions).mockResolvedValue([]);
    seed([OLDER], { missed: 3, completed: 0 });
    await renderBatches();

    expect(await screen.findByText(t("qada.noHistory"))).toBeTruthy();
  });

  // Removing a recorded day can send it to another batch, so a finished batch
  // may have no recorded day left.
  it("says no history only when nothing at all is made up", async () => {
    jest.mocked(QadaDB.getCompletions).mockResolvedValue([]);
    seed([DONE, OLDER], { missed: 3, completed: 2 });
    await renderBatches();
    await screen.findByText(DONE.notes!);
    await act(async () => {});

    expect(QadaDB.getCompletions).toHaveBeenCalled();
    expect(screen.queryByText(t("qada.noHistory"))).toBeNull();
  });

  it("says nothing about the history until it is read", async () => {
    let finish = (_rows: QadaHistory[]) => {};
    jest
      .mocked(QadaDB.getCompletions)
      .mockImplementationOnce(() => new Promise<QadaHistory[]>((resolve) => (finish = resolve)));
    seed([OLDER], { missed: 3, completed: 0 });
    await renderBatches();

    expect(screen.queryByText(t("qada.noHistory"))).toBeNull();

    await act(async () => finish([]));

    expect(await screen.findByText(t("qada.noHistory"))).toBeTruthy();
  });

  it("meets the control checklist", async () => {
    seed([DONE, NEWER, OLDER], { missed: 5, completed: 2 });
    await renderBatches();
    await screen.findByHintText(removeHint(COMPLETION.count));

    expect(controlProblems()).toEqual([]);
  });
});

const METRICS = {
  frame: { x: 0, y: 0, width: 390, height: 844 },
  insets: { top: 0, left: 0, right: 0, bottom: 0 },
};

describe("editing a batch", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useAppStore.setState({ locale: AppLocale.EN });
    useToastStore.setState({ toast: null });
    jest.mocked(QadaDB.getCompletions).mockResolvedValue([]);
  });

  const MISTYPED = row({ id: 4, count: 300, ramadan_year: 1447 });
  const saveButton = () => screen.getByRole("button", { name: t("common.save") });
  const editBatch = async (batch: QadaHistory, name: string) => {
    seed([batch], { missed: batch.count, completed: 0 });
    await renderBatches();
    await userEvent.press(screen.getAllByRole("button", { name: opensWith(name) })[0]);
    await userEvent.press(screen.getByRole("button", { name: t("qada.batch.edit") }));
  };

  it("opens the batch filled in and saves the change, with Undo", async () => {
    const edited: EditedQadaEntry = {
      entry: MISTYPED,
      change: { count: 30, notes: null, ramadanYear: 1446 },
      editedAt: new Date().toISOString(),
    };
    updateEntry.mockResolvedValueOnce(edited);
    await editBatch(MISTYPED, ramadan(1447));

    expect(screen.getByRole("radio", { name: ramadan(1447) })).toBeSelected();
    expect(screen.getByText(t("qada.editBatch.daysLeft"))).toBeTruthy();
    await userEvent.press(screen.getByRole("radio", { name: t("qada.days", { count: 30 }) }));
    await userEvent.press(screen.getByRole("radio", { name: ramadan(1446) }));
    await userEvent.press(saveButton());

    expect(updateEntry).toHaveBeenCalledWith(MISTYPED, edited.change);
    expect(addMissed).not.toHaveBeenCalled();
    const toast = useToastStore.getState().toast;
    expect(toast).toMatchObject({
      message: t("qada.batch.edited"),
      action: { label: t("athkar.session.undo") },
    });
    const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
    await act(async () => toast!.action!.onPress());
    expect(restoreEditedEntry).toHaveBeenCalledWith(edited);
    expect(announce).toHaveBeenLastCalledWith(t("a11y.qada.editUndone"));
  });

  it("keeps a batch's older Ramadan among the choices", async () => {
    await editBatch({ ...MISTYPED, ramadan_year: 1440 }, ramadan(1440));

    expect(screen.getByRole("radio", { name: ramadan(1440) })).toBeSelected();
    expect(screen.getByRole("radio", { name: ramadan(1447) })).not.toBeSelected();
  });

  it("fills in a batch named in the reader's own words, and saves nothing unchanged", async () => {
    const named = row({ id: 5, count: 3, notes: "Travel" });
    await editBatch(named, "Travel");

    expect(screen.getByRole("radio", { name: t("qada.addBatch.otherRamadan") })).toBeSelected();
    const note = screen.getByLabelText(t("qada.addBatch.name"));
    expect(note.props.value).toBe("Travel");
    expect(screen.getByText(t("qada.addBatch.name"))).toBeTruthy();
    expect(note.props.placeholder).toBe(t("qada.addBatch.nameHint"));
    // The keyboard waits for a tap, so the filled-in sheet shows whole.
    expect(note.props.autoFocus).toBe(false);
    await userEvent.press(saveButton());

    expect(updateEntry).not.toHaveBeenCalled();
    expect(useToastStore.getState().toast).toBeNull();
  });

  it("says an edit could not be saved", async () => {
    await editBatch(MISTYPED, ramadan(1447));
    await userEvent.press(screen.getByRole("radio", { name: t("qada.days", { count: 30 }) }));
    await userEvent.press(saveButton());

    expect(useToastStore.getState().toast).toMatchObject({
      kind: TOAST_KIND.ERROR,
      message: t("qada.saveFailed"),
    });
  });
});

describe("the add sheet", () => {
  beforeEach(() => {
    jest.clearAllMocks();
    useAppStore.setState({ locale: AppLocale.EN });
    seed([], { missed: 0, completed: 0 });
  });

  const addSheet = (onClose: () => void, open: boolean, batch: QadaHistory | null = null) => (
    <SafeAreaProvider initialMetrics={METRICS}>
      <ThemeProvider>
        <AddBatchSheet open={open} onClose={onClose} batch={batch} />
      </ThemeProvider>
    </SafeAreaProvider>
  );

  it("opens Add at one day after an edit is cancelled", async () => {
    const onClose = jest.fn();
    const batch = row({ id: 4, count: 7, ramadan_year: 1447 });
    // The screen mounts the sheet closed; each opening seeds the form.
    const { rerender } = await render(addSheet(onClose, false));
    await rerender(addSheet(onClose, true, batch));
    await userEvent.press(screen.getByRole("button", { name: i18n.t("common.cancel") }));
    await rerender(addSheet(onClose, false, batch));
    await rerender(addSheet(onClose, true));
    expect(screen.getByRole("button", { name: t("qada.addBatch.add", { count: 1 }) })).toBeTruthy();
  });

  // The sheet stays on screen while it slides away, and its button still takes taps.
  it("adds nothing more while it closes", async () => {
    await render(
      <SafeAreaProvider initialMetrics={METRICS}>
        <ThemeProvider>
          <AddBatchSheet open onClose={jest.fn()} />
        </ThemeProvider>
      </SafeAreaProvider>
    );
    const submit = submitButton(1);

    await userEvent.press(submit);
    await userEvent.press(submit);

    expect(addMissed).toHaveBeenCalledTimes(1);
  });

  it("adds again once it opens again", async () => {
    const sheet = (open: boolean) => (
      <SafeAreaProvider initialMetrics={METRICS}>
        <ThemeProvider>
          <AddBatchSheet open={open} onClose={jest.fn()} />
        </ThemeProvider>
      </SafeAreaProvider>
    );
    const { rerender } = await render(sheet(true));
    await userEvent.press(submitButton(1));

    await act(() => rerender(sheet(false)));
    await act(() => rerender(sheet(true)));
    await userEvent.press(submitButton(1));

    expect(addMissed).toHaveBeenCalledTimes(2);
  });
});
