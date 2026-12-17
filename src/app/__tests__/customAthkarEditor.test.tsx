// First: expo-router's testing library re-mocks Reanimated as it loads, and
// the screens must bind to the mock below, not to its empty one.
import EditCustomAthkar from "@/app/custom-athkar/[id]";
import NewCustomAthkar from "@/app/custom-athkar/new";
import { AccessibilityInfo, Alert, StyleSheet, Text } from "react-native";
import { router, usePathname } from "expo-router";
import { act, userEvent, within } from "@testing-library/react-native";
import { renderRouter, screen } from "expo-router/testing-library";
import { getTokenValue } from "tamagui";

import { CUSTOM_EDITOR_PART } from "@/components/athkar/CustomAthkarEditor";
import { CUSTOM_PREVIEW_PART } from "@/components/athkar/CustomAthkarPreview";
import { PANE_PART } from "@/components/ui/pane-pair";
import { STICKY_ACTION_PART } from "@/components/ui/sticky-action-bar";
import { MessageToast } from "@/components/feedback";
import { STEPPER_PART } from "@/components/ui/stepper";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { CUSTOM_ATHKAR_HREF, customAthkarEditHref } from "@/constants/Athkar";
import { TEXT_SIZE_MULTIPLIERS } from "@/constants/TextSize";
import { AppDirection, TextSize, type TextSizeValue } from "@/enums/app";
import i18n from "@/localization/i18n";
import { useCustomAthkarStore } from "@/stores/custom-athkar";
import { usePreferencesStore } from "@/stores/preferences";
import { controlProblems } from "@/test-helpers/controls";
import { ThemeProvider } from "@/test-helpers/theme";
import { PHONE, WINDOWS, setWindow } from "@/test-helpers/window";
import { YOGA_ERRATA, layOutHost, type Span } from "@/test-helpers/yogaPlacement";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("@gorhom/bottom-sheet", () => jest.requireActual("@/test-helpers/bottomSheetMock"));
jest.mock("@/hooks/useHaptic", () => jest.requireActual("@/test-helpers/hapticMock"));
jest.mock("@/components/feedback", () => ({
  MessageToast: { showSuccess: jest.fn(), showError: jest.fn() },
}));

const t = i18n.t.bind(i18n);

const GROUP = { id: 3, title: "After prayer", sortOrder: 0 };
/** The navigator's names: the file paths under src/app. */
const NEW_ROUTE = CUSTOM_ATHKAR_HREF.NEW.slice(1);
const EDIT_ROUTE = "custom-athkar/[id]";
const EDIT_HREF = customAthkarEditHref(GROUP.id) as string;
/** An iPhone 14's window: a phone, where only the form fits. */
const PHONE_390 = { width: 390, height: 844 };
/** The Duo's inner screen turned: wide enough for a second pane. */
const DUO_INNER_TURNED = { width: WINDOWS.duoInner.height, height: WINDOWS.duoInner.width };
/** What a reader acts on; the preview holds none of them. */
const CONTROL_ROLES = ["button", "link", "switch", "textbox"] as const;
const ITEMS = [
  { id: 30, groupId: GROUP.id, arabicText: "أستغفر الله", userCount: 3, sortOrder: 0 },
  { id: 31, groupId: GROUP.id, arabicText: "سبحان الله", userCount: 33, sortOrder: 1 },
];

const createGroup = jest.fn(async (): Promise<number | null> => 9);
const updateGroup = jest.fn(async (): Promise<boolean> => true);
const deleteGroup = jest.fn(async (): Promise<boolean> => true);

const Pathname = () => <Text testID="pathname">{usePathname()}</Text>;

const renderAt = (href: string, isRTL = false) =>
  renderRouter(
    {
      [BACK_DESTINATION.ATHKAR.route]: Pathname,
      [NEW_ROUTE]: NewCustomAthkar,
      [EDIT_ROUTE]: EditCustomAthkar,
    },
    {
      initialUrl: href,
      wrapper: ({ children }) => <ThemeProvider isRTL={isRTL}>{children}</ThemeProvider>,
    }
  );

const nameField = () => screen.getByPlaceholderText(t("athkar.customAthkar.titlePlaceholder"));
const dhikrFields = () =>
  screen.getAllByPlaceholderText(t("athkar.customAthkar.thikirPlaceholder"));
const saveButton = () => screen.getByRole("button", { name: t("athkar.customAthkar.saveGroup") });
const deleteRowButton = (number: number) =>
  screen.getByRole("button", { name: t("a11y.customAthkar.deleteRow", { number }) });
const pathname = () => screen.getByTestId("pathname");
const preview = () => screen.getByTestId(CUSTOM_PREVIEW_PART.ROOT);
/** Whether `first` ends before `next` begins. */
const endsBefore = (first: Span, next: Span) => first.left + first.width <= next.left;
/** The screen as Yoga places it in a window `width` wide. */
const laidOut = (window: { width: number }, direction: AppDirection) =>
  layOutHost(screen.getByTestId(CUSTOM_EDITOR_PART.ROOT), {
    width: window.width,
    direction,
    errata: YOGA_ERRATA.REACT_NATIVE,
  });

/** The value of the field reader focus went to last. */
const focusedValue = (focus: jest.SpyInstance) => {
  const [node] = focus.mock.lastCall ?? [];
  return (node as { props?: { value?: string } } | undefined)?.props?.value;
};

/** Confirms the group's removal in the alert it raises. */
const confirmDelete = async (alert: jest.SpyInstance) => {
  const user = userEvent.setup();
  await user.press(screen.getByRole("button", { name: t("athkar.customAthkar.deleteGroup") }));
  const buttons = alert.mock.lastCall?.[2] as { style?: string; onPress?: () => void }[];
  const confirm = buttons.find(({ style }) => style === "destructive");
  await act(async () => confirm?.onPress?.());
};

beforeEach(() => {
  jest.clearAllMocks();
  useCustomAthkarStore.setState({
    groups: [GROUP],
    items: ITEMS,
    progress: [],
    createGroup,
    updateGroup,
    deleteGroup,
  });
});

beforeEach(() => setWindow(PHONE));

// Off the sky, the header still heads the column its fields and Save sit in.
describe.each([AppDirection.LTR, AppDirection.RTL])("on an expanded window, %s", (direction) => {
  it("lines up the header, the fields and the Save bar", async () => {
    const window = WINDOWS.tabletLarge;
    await setWindow(window);
    await renderAt(CUSTOM_ATHKAR_HREF.NEW, direction === AppDirection.RTL);
    const layout = await layOutHost(screen.getByTestId(CUSTOM_EDITOR_PART.ROOT), {
      width: window.width,
      direction,
      errata: YOGA_ERRATA.REACT_NATIVE,
    });
    const header = screen.getByRole("header", { name: t("athkar.customAthkar.new") }).parent!;
    const content = layout.span(screen.getByTestId(CUSTOM_EDITOR_PART.CONTENT));

    expect(content.width).toBeLessThan(window.width);
    expect(layout.span(header)).toEqual(content);
    const inset = layout.content(screen.getByTestId(CUSTOM_EDITOR_PART.CONTENT));
    expect(layout.content(header)).toEqual(inset);
    expect(layout.content(screen.getByTestId(STICKY_ACTION_PART.CONTENT))).toEqual(inset);
  });
});

// One pane fits a phone: the pair shows the form alone, as the screen drew without one.
describe("on a phone, 390 wide", () => {
  it("draws the form the full width, its header, fields and Save bar in line, and no preview", async () => {
    await setWindow(PHONE_390);
    await renderAt(CUSTOM_ATHKAR_HREF.NEW);
    const layout = await laidOut(PHONE_390, AppDirection.LTR);
    const header = screen.getByRole("header", { name: t("athkar.customAthkar.new") }).parent!;
    const form = layout.span(screen.getByTestId(CUSTOM_EDITOR_PART.CONTENT));
    const inset = layout.content(screen.getByTestId(CUSTOM_EDITOR_PART.CONTENT));

    expect(form.width).toBe(PHONE_390.width);
    expect(layout.span(header)).toEqual(form);
    expect(layout.content(header)).toEqual(inset);
    // A phone's Save bar keeps its own, narrower, gutter.
    const barGutter = getTokenValue("$group", "space");
    expect(layout.content(screen.getByTestId(STICKY_ACTION_PART.CONTENT))).toEqual({
      left: barGutter,
      width: PHONE_390.width - 2 * barGutter,
    });
    expect(screen.getByTestId(PANE_PART.PAIR)).toBeOnTheScreen();
    expect(screen.queryByTestId(PANE_PART.END)).toBeNull();
    expect(screen.queryByTestId(CUSTOM_PREVIEW_PART.ROOT)).toBeNull();
  });

  it("takes a dhikr and asks for the name before it saves", async () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    const user = userEvent.setup();
    await setWindow(PHONE_390);
    await renderAt(CUSTOM_ATHKAR_HREF.NEW);

    await user.type(dhikrFields()[0], "الحمد لله");
    await user.press(saveButton());

    expect(alert).toHaveBeenCalledWith(t("athkar.customAthkar.nameRequired"));
    expect(createGroup).not.toHaveBeenCalled();
  });
});

// Two panes fit a wide window: the form on the start side, a preview on the end side.
describe("on a wide window", () => {
  const iPad = WINDOWS.ipad11;

  it.each([AppDirection.LTR, AppDirection.RTL])(
    "places the preview beside the form, %s",
    async (direction) => {
      await setWindow(iPad);
      await renderAt(EDIT_HREF, direction === AppDirection.RTL);
      const layout = await laidOut(iPad, direction);
      const form = layout.span(screen.getByTestId(PANE_PART.START));
      const beside = layout.span(screen.getByTestId(PANE_PART.END));
      const [start, end] = direction === AppDirection.LTR ? [form, beside] : [beside, form];

      expect(
        within(screen.getByTestId(PANE_PART.START)).getByTestId(CUSTOM_EDITOR_PART.CONTENT)
      ).toBeOnTheScreen();
      expect(
        within(screen.getByTestId(PANE_PART.END)).getByTestId(CUSTOM_PREVIEW_PART.ROOT)
      ).toBeOnTheScreen();
      expect(endsBefore(start, end)).toBe(true);
      expect(form.width + beside.width).toBeLessThan(iPad.width);
    }
  );

  it("previews a dhikr as it is typed, and nothing while it is blank", async () => {
    const user = userEvent.setup();
    await setWindow(iPad);
    await renderAt(CUSTOM_ATHKAR_HREF.NEW);

    expect(preview()).toHaveTextContent(/^\s*$/);
    await user.type(dhikrFields()[0], "باسمك اللهم");
    expect(preview()).toHaveTextContent("باسمك اللهم");

    await user.press(screen.getByRole("button", { name: t("athkar.customAthkar.addRow") }));
    expect(preview()).toHaveTextContent("باسمك اللهم");
  });

  it("previews the saved athkar and follows an edit", async () => {
    const user = userEvent.setup();
    await setWindow(iPad);
    await renderAt(EDIT_HREF);

    expect(preview()).toHaveTextContent(/أستغفر الله\s*سبحان الله/);
    await user.type(dhikrFields()[1], " وحمدك");
    expect(preview()).toHaveTextContent(/أستغفر الله\s*سبحان الله وحمدك/);
  });

  it("names the preview and leaves nothing in it to press", async () => {
    await setWindow(iPad);
    await renderAt(EDIT_HREF);
    const end = within(screen.getByTestId(PANE_PART.END));

    expect(preview()).toHaveProp("accessibilityLabel", t("a11y.customAthkar.preview"));
    for (const role of CONTROL_ROLES) expect(end.queryByRole(role)).toBeNull();
    expect(controlProblems()).toEqual([]);
  });
});

// A fold or a turn changes the panes; it must not touch the form.
describe("a window that changes width", () => {
  it("keeps the form and what was typed as the preview comes and goes", async () => {
    const user = userEvent.setup();
    await setWindow(WINDOWS.duoOuter);
    await renderAt(EDIT_HREF);
    const form = screen.getByTestId(CUSTOM_EDITOR_PART.CONTENT);
    const field = dhikrFields()[1];
    await user.type(field, " وحمدك");

    await setWindow(DUO_INNER_TURNED);
    expect(screen.getByTestId(CUSTOM_EDITOR_PART.CONTENT)).toBe(form);
    expect(dhikrFields()[1]).toBe(field);
    expect(field.props.value).toBe("سبحان الله وحمدك");
    expect(preview()).toHaveTextContent(/أستغفر الله\s*سبحان الله وحمدك/);

    await setWindow(WINDOWS.duoOuter);
    expect(screen.getByTestId(CUSTOM_EDITOR_PART.CONTENT)).toBe(form);
    expect(dhikrFields()[1]).toBe(field);
    expect(screen.queryByTestId(PANE_PART.END)).toBeNull();

    await user.press(saveButton());
    expect(updateGroup).toHaveBeenCalledWith(GROUP.id, GROUP.title, [
      { id: 30, arabicText: "أستغفر الله", userCount: 3 },
      { id: 31, arabicText: "سبحان الله وحمدك", userCount: 33 },
    ]);
  });
});

describe("new custom group", () => {
  it("saves the name and each dhikr with its repeat count, once", async () => {
    let finish: (id: number | null) => void = () => {};
    createGroup.mockImplementation(() => new Promise((done) => (finish = done)));
    const user = userEvent.setup();
    await renderAt(CUSTOM_ATHKAR_HREF.NEW);

    await user.type(nameField(), "Before sleep");
    await user.type(dhikrFields()[0], "باسمك اللهم");
    await user.press(
      screen.getAllByTestId(STEPPER_PART.INCREMENT, { includeHiddenElements: true })[0]
    );
    await user.press(screen.getByRole("button", { name: t("athkar.customAthkar.addRow") }));
    await user.type(dhikrFields()[1], "الحمد لله");
    await user.press(saveButton());
    await user.press(saveButton());
    await act(async () => finish(9));

    expect(createGroup).toHaveBeenCalledTimes(1);
    expect(createGroup).toHaveBeenCalledWith("Before sleep", [
      { arabicText: "باسمك اللهم", userCount: 2 },
      { arabicText: "الحمد لله", userCount: 1 },
    ]);
    expect(MessageToast.showSuccess).toHaveBeenCalledWith(t("athkar.customAthkar.saved"));
    expect(pathname()).toHaveTextContent(BACK_DESTINATION.ATHKAR.href as string);
  });

  it("titles the athkar section in the screen's own spelling", async () => {
    await renderAt(CUSTOM_ATHKAR_HREF.NEW);

    expect(screen.queryByText(t("athkar.customAthkar.thikirs"))).toBeNull();
    expect(screen.getAllByText(t("athkar.customAthkar.rowsSection")).length).toBeGreaterThan(0);
  });

  // A line count fixes an Android field's height; the field grows with the dhikr instead.
  it("lets a dhikr field grow with its text", async () => {
    await renderAt(CUSTOM_ATHKAR_HREF.NEW);

    expect(dhikrFields()[0].props.numberOfLines).toBeUndefined();
    expect(dhikrFields()[0]).toHaveStyle({ minHeight: getTokenValue("$24", "size") });
  });

  it("counts the rows and lets only a second row be deleted", async () => {
    const user = userEvent.setup();
    await renderAt(CUSTOM_ATHKAR_HREF.NEW);
    const deleteRow = (number: number) => t("a11y.customAthkar.deleteRow", { number });

    expect(screen.getByText(t("athkar.customAthkar.rowCount", { count: 1 }))).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: deleteRow(1) })).toBeNull();
    await user.press(screen.getByRole("button", { name: t("athkar.customAthkar.addRow") }));
    expect(screen.getByText(t("athkar.customAthkar.rowCount", { count: 2 }))).toBeOnTheScreen();

    await user.press(screen.getByRole("button", { name: deleteRow(2) }));

    expect(dhikrFields()).toHaveLength(1);
  });

  it("asks for a name before saving", async () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    const user = userEvent.setup();
    await renderAt(CUSTOM_ATHKAR_HREF.NEW);

    await user.type(dhikrFields()[0], "الحمد لله");
    await user.press(saveButton());

    expect(alert).toHaveBeenCalledWith(t("athkar.customAthkar.nameRequired"));
    expect(createGroup).not.toHaveBeenCalled();
  });

  it("asks for the text of every dhikr before saving", async () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    const user = userEvent.setup();
    await renderAt(CUSTOM_ATHKAR_HREF.NEW);

    await user.type(nameField(), "Before sleep");
    await user.press(saveButton());

    expect(alert).toHaveBeenCalledWith(t("athkar.customAthkar.textRequired"));
    expect(createGroup).not.toHaveBeenCalled();
  });

  it("stays and says so when saving fails", async () => {
    createGroup.mockResolvedValue(null);
    const user = userEvent.setup();
    await renderAt(CUSTOM_ATHKAR_HREF.NEW);

    await user.type(nameField(), "Before sleep");
    await user.type(dhikrFields()[0], "الحمد لله");
    await user.press(saveButton());

    expect(MessageToast.showError).toHaveBeenCalledWith(t("athkar.customAthkar.saveFailed"));
    expect(nameField().props.value).toBe("Before sleep");
  });

  it("frees the save button and says so when the write throws", async () => {
    createGroup.mockRejectedValueOnce(new Error("closed"));
    const user = userEvent.setup();
    await renderAt(CUSTOM_ATHKAR_HREF.NEW);

    await user.type(nameField(), "Before sleep");
    await user.type(dhikrFields()[0], "الحمد لله");
    await user.press(saveButton());

    expect(MessageToast.showError).toHaveBeenCalledWith(t("athkar.customAthkar.saveFailed"));
    expect(saveButton()).toBeEnabled();
    await user.press(saveButton());
    expect(createGroup).toHaveBeenCalledTimes(2);
  });

  it("names every control and gives it a full target", async () => {
    await renderAt(CUSTOM_ATHKAR_HREF.NEW);

    expect(controlProblems()).toEqual([]);
  });

  it("widens the repeat stepper as the text grows, never fixing its width", async () => {
    const widths: number[] = [];
    for (const size of Object.keys(TEXT_SIZE_MULTIPLIERS) as TextSizeValue[]) {
      usePreferencesStore.setState({ textSize: size });
      const view = await renderAt(CUSTOM_ATHKAR_HREF.NEW);
      const box = StyleSheet.flatten(screen.getByTestId(CUSTOM_EDITOR_PART.STEPPER).props.style);
      expect(box.width).toBeUndefined();
      widths.push(box.minWidth);
      await view.unmount();
    }
    usePreferencesStore.setState({ textSize: TextSize.DEFAULT });

    expect(widths).toEqual([...widths].sort((a, b) => a - b));
    expect(new Set(widths).size).toBe(widths.length);
  });
});

describe("editing a custom group", () => {
  it("opens with the group's name and athkar, and saves the edit", async () => {
    const user = userEvent.setup();
    await renderAt(EDIT_HREF);

    expect(nameField().props.value).toBe(GROUP.title);
    expect(dhikrFields().map((field) => field.props.value)).toEqual(["أستغفر الله", "سبحان الله"]);
    await user.clear(dhikrFields()[1]);
    await user.type(dhikrFields()[1], "الله أكبر");
    await user.press(saveButton());

    expect(updateGroup).toHaveBeenCalledWith(GROUP.id, GROUP.title, [
      { id: 30, arabicText: "أستغفر الله", userCount: 3 },
      { id: 31, arabicText: "الله أكبر", userCount: 33 },
    ]);
  });

  it("leaves without a write when nothing changed", async () => {
    const user = userEvent.setup();
    await renderAt(EDIT_HREF);

    await user.press(saveButton());

    expect(updateGroup).not.toHaveBeenCalled();
    expect(pathname()).toHaveTextContent(BACK_DESTINATION.ATHKAR.href as string);
  });

  it("stays on the screen the reader moved to while the save ran", async () => {
    let finish: (ok: boolean) => void = () => {};
    updateGroup.mockImplementation(() => new Promise((done) => (finish = done)));
    const user = userEvent.setup();
    await renderAt(BACK_DESTINATION.ATHKAR.href as string);
    await act(() => router.push(customAthkarEditHref(GROUP.id)));
    await user.type(nameField(), "!");
    await user.press(saveButton());

    await act(() => router.back());
    await act(() => router.push(CUSTOM_ATHKAR_HREF.NEW));
    await act(async () => finish(true));

    expect(screen.getByText(t("athkar.customAthkar.new"))).toBeOnTheScreen();
  });

  it.each([
    { deleted: 1, focused: ITEMS[1].arabicText },
    { deleted: 2, focused: ITEMS[0].arabicText },
  ])("moves reader focus to a neighbour when dhikr $deleted goes", async ({ deleted, focused }) => {
    const focus = jest.spyOn(AccessibilityInfo, "sendAccessibilityEvent");
    const user = userEvent.setup();
    await renderAt(EDIT_HREF);
    focus.mockClear();

    await user.press(deleteRowButton(deleted));

    expect(focus).toHaveBeenCalledWith(expect.anything(), "focus");
    expect(focusedValue(focus)).toBe(focused);
  });

  it("counts a repeat past three digits", async () => {
    useCustomAthkarStore.setState({
      items: [
        { id: 30, groupId: GROUP.id, arabicText: "أستغفر الله", userCount: 999, sortOrder: 0 },
      ],
    });
    const user = userEvent.setup();
    await renderAt(EDIT_HREF);

    await user.press(screen.getByTestId(STEPPER_PART.INCREMENT, { includeHiddenElements: true }));
    await user.press(saveButton());

    expect(updateGroup).toHaveBeenCalledWith(GROUP.id, GROUP.title, [
      { id: 30, arabicText: "أستغفر الله", userCount: 1000 },
    ]);
  });

  it("deletes the group once its removal is confirmed", async () => {
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    await renderAt(EDIT_HREF);

    await confirmDelete(alert);

    const [title, body] = alert.mock.calls[0];
    expect([title, body]).toEqual([
      t("athkar.customAthkar.deleteConfirm"),
      t("athkar.customAthkar.deleteWarning"),
    ]);
    expect(deleteGroup).toHaveBeenCalledWith(GROUP.id);
    expect(pathname()).toHaveTextContent(BACK_DESTINATION.ATHKAR.href as string);
  });

  it.each([
    ["is refused", () => deleteGroup.mockResolvedValueOnce(false)],
    ["throws", () => deleteGroup.mockRejectedValueOnce(new Error("closed"))],
  ])("stays and says so when the delete %s", async (_, fail) => {
    fail();
    const alert = jest.spyOn(Alert, "alert").mockImplementation(() => {});
    await renderAt(EDIT_HREF);

    await confirmDelete(alert);

    expect(MessageToast.showError).toHaveBeenCalledWith(t("athkar.customAthkar.deleteFailed"));
    expect(screen.getByText(t("athkar.customAthkar.edit"))).toBeOnTheScreen();
    expect(nameField().props.value).toBe(GROUP.title);
  });

  it("leaves out the note a new group shows", async () => {
    await renderAt(EDIT_HREF);

    expect(screen.queryByText(t("athkar.customAthkar.saveNote"))).toBeNull();
  });
});
