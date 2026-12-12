import { act, fireEvent, screen, userEvent, within } from "@testing-library/react-native";
import { State } from "react-native-gesture-handler";
import { fireGestureHandler, getByGestureTestId } from "react-native-gesture-handler/jest-utils";

import { PAGE_SLIDER_GESTURE, PAGE_SLIDER_PART } from "@/components/quran/PageSlider";
import Tray, { TRAY_PART } from "@/components/quran/engine/chrome/Tray";
import { TOTAL_PAGES } from "@/constants/Quran";
import { QuranTheme } from "@/enums/quran";
import { TrayItem } from "@/enums/quranReader";
import i18n from "@/localization/i18n";
import { controlProblems } from "@/test-helpers/controls";
import { renderWithTheme } from "@/test-helpers/theme";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));
jest.mock("@/hooks/useHaptic", () => jest.requireActual("@/test-helpers/hapticMock"));
jest.mock("@/services/quran-content-db", () => ({
  QuranContentDB: { openQuranDb: async () => ({ getAllAsync: async () => [] }) },
}));

const ALL_ACTIONS = {
  [TrayItem.SETTINGS]: jest.fn(),
  [TrayItem.INDEX]: jest.fn(),
};

type Overrides = Partial<Parameters<typeof Tray>[0]>;

const renderTray = (overrides: Overrides = {}, isRTL = false) =>
  renderWithTheme(
    <Tray
      page={42}
      quranTheme={QuranTheme.LIGHT}
      onTurn={jest.fn()}
      actions={ALL_ACTIONS}
      onSlidingChange={jest.fn()}
      {...overrides}
    />,
    { isRTL }
  );

// A track this wide leaves 300 pt between page 604 (left) and page 1 (right).
const TRACK_WIDTH = 316;

const layOutTrack = () =>
  fireEvent(screen.getByTestId(PAGE_SLIDER_PART.TRACK), "layout", {
    nativeEvent: { layout: { x: 0, y: 0, width: TRACK_WIDTH, height: 40 } },
  });

// A finger lands at `from` and leaves at `to`, in pt from the track's left.
const drag = (from: number, to: number, last: State = State.END) =>
  act(() =>
    fireGestureHandler(getByGestureTestId(PAGE_SLIDER_GESTURE.PAN), [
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
  it("shows Index, then Settings", async () => {
    await renderTray();

    expect(buttonNames()).toEqual([i18n.t("quran.library.index"), i18n.t("settings.title")]);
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

    await drag(TRACK_WIDTH / 2, TRACK_WIDTH);
    await drag(TRACK_WIDTH / 2, 0);

    expect(onTurn.mock.calls).toEqual([[1], [TOTAL_PAGES]]);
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

    await drag(TRACK_WIDTH / 2, TRACK_WIDTH);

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
