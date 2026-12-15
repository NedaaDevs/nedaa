import { act, fireEvent, screen, userEvent, within } from "@testing-library/react-native";
import { createRef } from "react";
import { Text, type ViewInstance } from "react-native";
import { State } from "react-native-gesture-handler";
import { fireGestureHandler, getByGestureTestId } from "react-native-gesture-handler/jest-utils";

import { ENGINE_SLIDER } from "@/components/quran/engine/chrome/EnginePageSlider";
import Tray, { TRAY_PART } from "@/components/quran/engine/chrome/Tray";
import { TOTAL_PAGES } from "@/constants/Quran";
import { TrayItem } from "@/enums/quranReader";
import i18n from "@/localization/i18n";
import { controlProblems } from "@/test-helpers/controls";
import { refTestID } from "@/test-helpers/hostRef";
import { renderWithTheme } from "@/test-helpers/theme";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("@/hooks/useHaptic", () => jest.requireActual("@/test-helpers/hapticMock"));
jest.mock("@/services/quran-engine/engineAtlas", () =>
  jest.requireActual("@/test-helpers/engineAtlasMock")
);

const ALL_ACTIONS = {
  [TrayItem.SETTINGS]: jest.fn(),
  [TrayItem.INDEX]: jest.fn(),
  [TrayItem.LISTEN]: jest.fn(),
  [TrayItem.HIDE]: jest.fn(),
};

type Overrides = Partial<Parameters<typeof Tray>[0]>;

const renderTray = (overrides: Overrides = {}, isRTL = false) =>
  renderWithTheme(
    <Tray
      page={42}
      spread={false}
      onTurn={jest.fn()}
      actions={ALL_ACTIONS}
      onSlidingChange={jest.fn()}
      {...overrides}
    />,
    { isRTL }
  );

// A track this wide leaves 300 pt between page 604 (left) and page 1 (right).
// The rows a test hands the tray, beside the tray's own parts.
const ROW = { PLAYER: "player-row", MODE: "mode-row" } as const;
/** Finds the nodes with any of these test ids, in tree order. */
const idsIn = (...ids: string[]) => new RegExp(`^(${ids.join("|")})$`);

const TRACK_WIDTH = 316;

const layOutTrack = () =>
  fireEvent(screen.getByTestId(ENGINE_SLIDER.TRACK), "layout", {
    nativeEvent: { layout: { x: 0, y: 0, width: TRACK_WIDTH, height: 40 } },
  });

// A finger lands at `from` and leaves at `to`, in pt from the track's left.
const drag = (from: number, to: number, last: State = State.END) =>
  act(() =>
    fireGestureHandler(getByGestureTestId(ENGINE_SLIDER.PAN), [
      { state: State.BEGAN, x: from },
      { state: State.ACTIVE, x: from },
      { state: State.ACTIVE, x: to },
      { state: last, x: to },
    ])
  );

const buttonNames = () =>
  within(screen.getByTestId(TRAY_PART.ACTIONS))
    .getAllByRole("button")
    .map((b) => b.props.accessibilityLabel);

describe("Tray", () => {
  it("shows Index, Listen, Hide ayahs, then Settings", async () => {
    await renderTray();

    expect(buttonNames()).toEqual([
      i18n.t("quran.library.index"),
      i18n.t("quran.ayahSheet.listen"),
      i18n.t("quran.hideAyahs.title"),
      i18n.t("settings.title"),
    ]);
  });

  it("puts a mode's row in the slider's place", async () => {
    await renderTray({ mode: <Text testID="mode-row">hiding</Text> });

    const frame = within(screen.getByTestId(TRAY_PART.FRAME));
    const order = frame
      .getAllByTestId(/^(mode-row|reader-tray-slider|reader-tray-actions)$/)
      .map((node) => node.props.testID);
    expect(order).toEqual(["mode-row", TRAY_PART.ACTIONS]);
  });

  it("marks Hide ayahs selected while hiding, and names what a press does", async () => {
    await renderTray({ hiding: true });

    const hide = screen.getByTestId(`${TRAY_PART.ACTIONS}-${TrayItem.HIDE}`);
    expect(hide).toBeSelected();
    expect(hide).toHaveProp("accessibilityHint", i18n.t("a11y.quran.trayHideOnHint"));
  });

  it("offers Hide ayahs unselected while not hiding", async () => {
    await renderTray();

    const hide = screen.getByTestId(`${TRAY_PART.ACTIONS}-${TrayItem.HIDE}`);
    expect(hide).not.toBeSelected();
    expect(hide).toHaveProp("accessibilityHint", i18n.t("a11y.quran.trayHideHint"));
  });

  it("draws the player row first, above the slider", async () => {
    await renderTray({ player: <Text testID={ROW.PLAYER}>playing</Text> });

    const frame = within(screen.getByTestId(TRAY_PART.FRAME));
    const order = frame
      .getAllByTestId(idsIn(ROW.PLAYER, TRAY_PART.SLIDER, TRAY_PART.ACTIONS))
      .map((node) => node.props.testID);
    expect(order).toEqual([ROW.PLAYER, TRAY_PART.SLIDER, TRAY_PART.ACTIONS]);
  });

  const rows = () =>
    within(screen.getByTestId(TRAY_PART.FRAME))
      .getAllByTestId(idsIn(ROW.PLAYER, ROW.MODE, TRAY_PART.SLIDER, TRAY_PART.ACTIONS))
      .map((node) => node.props.testID);
  const modeRow = <Text testID={ROW.MODE}>mode</Text>;
  const player = <Text testID={ROW.PLAYER}>playing</Text>;

  it("keeps the slider under a mode's row", async () => {
    await renderTray({ modeRow, player });
    expect(rows()).toEqual([ROW.MODE, TRAY_PART.SLIDER, TRAY_PART.ACTIONS]);
  });

  it("gives the mode's row place to the player while it shows", async () => {
    await renderTray({ modeRow, player, playerShows: true });
    expect(rows()).toEqual([ROW.PLAYER, TRAY_PART.SLIDER, TRAY_PART.ACTIONS]);
  });

  it("leaves out an action it was not given, with no gap in its place", async () => {
    await renderTray({ actions: { [TrayItem.SETTINGS]: jest.fn() } });

    expect(buttonNames()).toEqual([i18n.t("settings.title")]);
    expect(screen.getByTestId(TRAY_PART.ACTIONS).children).toHaveLength(1);
  });

  it("runs an action on a press", async () => {
    const index = jest.fn();
    await renderTray({ actions: { [TrayItem.INDEX]: index } });

    await userEvent.press(screen.getByRole("button", { name: i18n.t("quran.library.index") }));

    expect(index).toHaveBeenCalledTimes(1);
  });

  it("names Listen by what a press does: the page's recitation, or the player", async () => {
    const { rerender } = await renderTray();
    const listen = () => screen.getByTestId(`${TRAY_PART.ACTIONS}-${TrayItem.LISTEN}`);
    expect(listen()).toHaveProp("accessibilityLabel", i18n.t("quran.ayahSheet.listen"));
    expect(listen()).toHaveProp("accessibilityHint", i18n.t("a11y.quran.trayListenHint"));

    await rerender(
      <Tray
        page={42}
        spread={false}
        onTurn={jest.fn()}
        actions={ALL_ACTIONS}
        onSlidingChange={jest.fn()}
        playerShows
      />
    );
    expect(listen()).toHaveProp("accessibilityLabel", i18n.t("audioPlayer.group"));
    expect(listen()).toHaveProp("accessibilityHint", i18n.t("a11y.audioPlayer.openHint"));
  });

  it("gives each action a named 44 pt target", async () => {
    await renderTray();

    expect(controlProblems()).toEqual([]);
  });

  it.each([
    ["English", false],
    ["Arabic", true],
  ])("turns to page 1 at the right end of the slider in %s", async (_, isRTL) => {
    const onTurn = jest.fn();
    await renderTray({ onTurn }, isRTL);
    await layOutTrack();

    await drag(TRACK_WIDTH / 2, TRACK_WIDTH * 2);
    await drag(TRACK_WIDTH / 2, -TRACK_WIDTH * 2);

    expect(onTurn.mock.calls).toEqual([[1], [TOTAL_PAGES]]);
  });

  it("hands a sheet's opener the button that opened it", async () => {
    const opener = createRef<ViewInstance>();
    await renderTray({ openers: { [TrayItem.SETTINGS]: opener } });

    expect(refTestID(opener.current)).toBe(`${TRAY_PART.ACTIONS}-${TrayItem.SETTINGS}`);
  });

  it("turns one page each way from the screen reader's adjust actions", async () => {
    const onTurn = jest.fn();
    await renderTray({ onTurn });
    const slider = screen.getByRole("adjustable");

    await fireEvent(slider, "accessibilityAction", { nativeEvent: { actionName: "increment" } });
    await fireEvent(slider, "accessibilityAction", { nativeEvent: { actionName: "decrement" } });

    expect(onTurn.mock.calls).toEqual([[43], [41]]);
    expect(slider.props.accessibilityValue).toMatchObject({ min: 1, max: TOTAL_PAGES, now: 42 });
  });

  it.each([
    [1, "decrement"],
    [TOTAL_PAGES, "increment"],
  ])("never turns past page %s", async (page, actionName) => {
    const onTurn = jest.fn();
    await renderTray({ onTurn, page });

    await fireEvent(screen.getByRole("adjustable"), "accessibilityAction", {
      nativeEvent: { actionName },
    });

    expect(onTurn).not.toHaveBeenCalled();
  });

  it("ignores an adjust action it does not offer", async () => {
    const onTurn = jest.fn();
    await renderTray({ onTurn });

    await fireEvent(screen.getByRole("adjustable"), "accessibilityAction", {
      nativeEvent: { actionName: "activate" },
    });

    expect(onTurn).not.toHaveBeenCalled();
  });

  it("reports the slider held from the finger landing to the drag ending", async () => {
    const onSlidingChange = jest.fn();
    const onTurn = jest.fn();
    await renderTray({ onSlidingChange, onTurn });
    await layOutTrack();

    await drag(TRACK_WIDTH / 2, TRACK_WIDTH * 2);

    expect(onSlidingChange.mock.calls).toEqual([[true], [false]]);
    expect(onTurn).toHaveBeenCalledWith(1);
  });

  it("ends the hold when the system cancels the drag", async () => {
    const onSlidingChange = jest.fn();
    await renderTray({ onSlidingChange });
    await layOutTrack();

    await drag(TRACK_WIDTH / 2, TRACK_WIDTH, State.CANCELLED);

    expect(onSlidingChange.mock.calls).toEqual([[true], [false]]);
  });
});
