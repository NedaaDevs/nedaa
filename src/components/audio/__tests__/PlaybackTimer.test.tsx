import { Profiler } from "react";
import { AccessibilityInfo, Platform } from "react-native";
import { act, screen, userEvent } from "@testing-library/react-native";

import { TimerControl, TimerLine, TimerPage } from "@/components/audio/PlaybackTimer";
import {
  MINUTE_MS,
  SECOND_MS,
  TIMER_ITEM,
  TIMER_KIND,
  TIMER_OTHER,
  TIMER_PART,
  type TimerItem,
} from "@/constants/AudioPlayer";
import i18n from "@/localization/i18n";
import { usePlaybackTimerStore } from "@/stores/playbackTimer";
import { STEPPER_PART } from "@/components/ui/stepper";
import { renderWithTheme } from "@/test-helpers/theme";

// The native wheel draws as a plain view that keeps its props.
jest.mock("@react-native-community/datetimepicker", () => {
  const { View } = jest.requireActual("react-native");
  return { __esModule: true, default: (props: object) => <View {...props} /> };
});

// The app's returns from the background, sent by `returnToApp`.
const mockForegroundListeners = new Set<() => void>();
jest.mock("@/utils/appForeground", () => ({
  onForeground: (listener: () => void) => {
    mockForegroundListeners.add(listener);
    return { remove: () => mockForegroundListeners.delete(listener) };
  },
}));
const returnToApp = () => mockForegroundListeners.forEach((listener) => listener());

const t = i18n.t.bind(i18n);

// 21:00, a quiet evening.
const START = new Date(2026, 11, 7, 21, 0).getTime();

const store = () => usePlaybackTimerStore.getState();
const held = (minutesLeft: number) =>
  usePlaybackTimerStore.setState({
    timer: { kind: TIMER_KIND.MINUTES, minutes: 30, leftMs: minutesLeft * MINUTE_MS, since: null },
    owner: TIMER_ITEM.SURAH,
  });

beforeEach(() => {
  jest.clearAllMocks();
  jest.useFakeTimers({ now: START });
  usePlaybackTimerStore.setState({ timer: null, owner: null, playing: false });
  jest.spyOn(AccessibilityInfo, "announceForAccessibility").mockImplementation(() => {});
  jest.spyOn(AccessibilityInfo, "announceForAccessibilityWithOptions").mockImplementation(() => {});
});
afterEach(() => jest.useRealTimers());

const said = () => [
  ...jest.mocked(AccessibilityInfo.announceForAccessibility).mock.calls.map(([m]) => m),
  ...jest.mocked(AccessibilityInfo.announceForAccessibilityWithOptions).mock.calls.map(([m]) => m),
];

describe("TimerControl", () => {
  const show = (item: TimerItem = TIMER_ITEM.SURAH) =>
    renderWithTheme(<TimerControl item={item} onOpen={jest.fn()} />);

  it("says there is no timer", async () => {
    await show();
    const control = screen.getByTestId(TIMER_PART.CONTROL);
    expect(control).toHaveTextContent(
      `${t("quran.listen.timer.name")}${t("audioPlayer.timer.none")}`
    );
    expect(control).toHaveAccessibleName(
      t("a11y.join", { first: t("quran.listen.timer.name"), second: t("audioPlayer.timer.none") })
    );
  });

  it("shows the minutes left short, and says them in a sentence", async () => {
    held(12);
    await show();
    const control = screen.getByTestId(TIMER_PART.CONTROL);
    expect(control).toHaveTextContent(t("quran.listen.timer.minutesShort", { m: "12" }), {
      exact: false,
    });
    expect(control).toHaveAccessibleName(
      t("a11y.join", {
        first: t("quran.listen.timer.name"),
        second: t("audioPlayer.timer.left", { count: 12 }),
      })
    );
  });

  it("counts down while the audio plays", async () => {
    usePlaybackTimerStore.setState({
      playing: true,
      timer: { kind: TIMER_KIND.MINUTES, minutes: 15, leftMs: 15 * MINUTE_MS, since: START },
    });
    await show();
    await act(async () => jest.advanceTimersByTime(MINUTE_MS));
    expect(screen.getByTestId(TIMER_PART.CONTROL)).toHaveTextContent(
      t("quran.listen.timer.minutesShort", { m: "14" }),
      { exact: false }
    );
  });

  it("says the last minute as one minute, as the line does", async () => {
    held(0.5);
    await renderWithTheme(
      <>
        <TimerControl item={TIMER_ITEM.SURAH} onOpen={jest.fn()} />
        <TimerLine item={TIMER_ITEM.SURAH} />
      </>
    );
    expect(screen.getByTestId(TIMER_PART.CONTROL)).toHaveTextContent(
      t("quran.listen.timer.minutesShort", { m: "1" }),
      { exact: false }
    );
    expect(screen.getByText(t("audioPlayer.timer.left", { count: 1 }))).toBeTruthy();
  });

  it("draws again only when the shown words can change", async () => {
    const renders = jest.fn();
    store().setClock(new Date(2026, 11, 7, 23, 0).getTime(), TIMER_ITEM.SURAH);
    await renderWithTheme(
      <Profiler id="control" onRender={renders}>
        <TimerControl item={TIMER_ITEM.SURAH} onOpen={jest.fn()} />
      </Profiler>
    );
    renders.mockClear();

    await act(async () => jest.advanceTimersByTime(5 * MINUTE_MS));

    expect(renders).not.toHaveBeenCalled();
  });

  it("moves a counting length on at the minute's turn, not before", async () => {
    usePlaybackTimerStore.setState({
      timer: { kind: TIMER_KIND.MINUTES, minutes: 15, leftMs: 15 * MINUTE_MS, since: START },
    });
    const renders = jest.fn();
    await renderWithTheme(
      <Profiler id="control" onRender={renders}>
        <TimerControl item={TIMER_ITEM.SURAH} onOpen={jest.fn()} />
      </Profiler>
    );
    renders.mockClear();

    await act(async () => jest.advanceTimersByTime(MINUTE_MS - 1));
    expect(renders).not.toHaveBeenCalled();
    await act(async () => jest.advanceTimersByTime(1));
    expect(screen.getByTestId(TIMER_PART.CONTROL)).toHaveTextContent(
      t("quran.listen.timer.minutesShort", { m: "14" }),
      { exact: false }
    );
  });

  it("reads the clock again after a pause, so the minute turns on time", async () => {
    const minutes15 = { kind: TIMER_KIND.MINUTES, minutes: 15 } as const;
    usePlaybackTimerStore.setState({
      timer: { ...minutes15, leftMs: 15 * MINUTE_MS, since: START },
    });
    await renderWithTheme(<TimerControl item={TIMER_ITEM.SURAH} onOpen={jest.fn()} />);
    const shows = (m: string) =>
      expect(screen.getByTestId(TIMER_PART.CONTROL)).toHaveTextContent(
        t("quran.listen.timer.minutesShort", { m }),
        { exact: false }
      );

    // Plays 20 s, rests 30 s, then plays on with 14 min 40 s left.
    await act(async () => jest.advanceTimersByTime(20 * SECOND_MS));
    const left = 15 * MINUTE_MS - 20 * SECOND_MS;
    await act(async () =>
      usePlaybackTimerStore.setState({ timer: { ...minutes15, leftMs: left, since: null } })
    );
    await act(async () => jest.advanceTimersByTime(30 * SECOND_MS));
    await act(async () =>
      usePlaybackTimerStore.setState({ timer: { ...minutes15, leftMs: left, since: Date.now() } })
    );

    await act(async () => jest.advanceTimersByTime(40 * SECOND_MS - 1));
    shows("15");
    await act(async () => jest.advanceTimersByTime(1));
    shows("14");
  });

  it("names the end of the surah", async () => {
    store().setItemEnd(TIMER_ITEM.SURAH);
    await show();
    expect(screen.getByTestId(TIMER_PART.CONTROL)).toHaveTextContent(
      t("quran.listen.timer.endOfSurah"),
      { exact: false }
    );
  });

  it("names the end of the athkar", async () => {
    store().setItemEnd(TIMER_ITEM.SURAH);
    await show(TIMER_ITEM.ATHKAR);
    expect(screen.getByTestId(TIMER_PART.CONTROL)).toHaveTextContent(
      t("audioPlayer.timer.athkarEnd"),
      { exact: false }
    );
  });
});

describe("TimerPage", () => {
  const onDone = jest.fn();
  const show = (item: TimerItem = TIMER_ITEM.SURAH) =>
    renderWithTheme(<TimerPage item={item} onDone={onDone} />);
  // A row's name starts with its title; its help line follows.
  const choose = (title: string) =>
    userEvent.press(screen.getByRole("radio", { name: new RegExp(`^${title}`) }));

  beforeEach(() => onDone.mockClear());

  it("sets a length at one tap and goes back", async () => {
    await show();
    await choose(t("audioPlayer.timer.minutes", { count: 30 }));
    expect(store().timer).toEqual(
      expect.objectContaining({ kind: TIMER_KIND.MINUTES, minutes: 30 })
    );
    expect(onDone).toHaveBeenCalled();
  });

  it("marks the running choice", async () => {
    usePlaybackTimerStore.setState({
      timer: { kind: TIMER_KIND.MINUTES, minutes: 45, leftMs: MINUTE_MS, since: null },
    });
    await show();
    expect(
      screen.getByRole("radio", { name: t("audioPlayer.timer.minutes", { count: 45 }) })
    ).toBeSelected();
  });

  it("cancels the timer with No timer", async () => {
    held(10);
    await show();
    await choose(t("audioPlayer.timer.none"));
    expect(store().timer).toBeNull();
    expect(onDone).toHaveBeenCalled();
  });

  it("stops at the end of this surah", async () => {
    await show();
    await choose(t("audioPlayer.timer.surahEnd"));
    expect(store().timer).toEqual({ kind: TIMER_KIND.ITEM_END });
    expect(onDone).toHaveBeenCalled();
  });

  it("offers the end of the athkar in place of the surah's", async () => {
    await show(TIMER_ITEM.ATHKAR);
    expect(screen.queryByText(t("audioPlayer.timer.surahEnd"))).toBeNull();
    await choose(t("audioPlayer.timer.athkarEnd"));
    expect(store().timer).toEqual({ kind: TIMER_KIND.ITEM_END });
  });

  it("sets another length in five-minute steps", async () => {
    await show();
    await choose(t("audioPlayer.timer.other"));
    expect(onDone).not.toHaveBeenCalled();
    const length = screen.getByRole("adjustable", { name: t("audioPlayer.timer.length") });
    expect(length).toHaveAccessibilityValue({
      text: t("audioPlayer.timer.minutes", { count: TIMER_OTHER.FIRST }),
    });
    await userEvent.press(
      screen.getByTestId(STEPPER_PART.INCREMENT, { includeHiddenElements: true })
    );
    await userEvent.press(screen.getByRole("button", { name: t("audioPlayer.timer.set") }));
    expect(store().timer).toEqual(
      expect.objectContaining({ minutes: TIMER_OTHER.FIRST + TIMER_OTHER.STEP })
    );
    expect(onDone).toHaveBeenCalled();
  });

  describe("on Android", () => {
    const os = Platform.OS;
    beforeEach(() => {
      Platform.OS = "android";
    });
    afterEach(() => {
      Platform.OS = os;
    });

    it("opens the time dialog again from the row after a pick", async () => {
      await show();
      await choose(t("audioPlayer.timer.atTime"));
      const picker = screen.getByTestId(TIMER_PART.CLOCK_PICKER);
      await act(async () => picker.props.onValueChange({}, new Date(2026, 11, 7, 23, 0)));
      expect(screen.queryByTestId(TIMER_PART.CLOCK_PICKER)).toBeNull();

      await choose(t("audioPlayer.timer.atTime"));

      expect(screen.getByTestId(TIMER_PART.CLOCK_PICKER)).toBeOnTheScreen();
    });
  });

  it("sets a clock time, tomorrow when today's has passed", async () => {
    await show();
    await choose(t("audioPlayer.timer.atTime"));
    const picker = screen.getByTestId(TIMER_PART.CLOCK_PICKER);
    expect(picker).toHaveProp("accessibilityLabel", t("a11y.audioPlayer.timerClock"));
    // 06:00 has passed today, so the timer stops tomorrow morning.
    await act(async () => picker.props.onValueChange({}, new Date(2026, 11, 7, 6, 0)));
    await userEvent.press(screen.getByRole("button", { name: t("audioPlayer.timer.set") }));
    expect(store().timer).toEqual({
      kind: TIMER_KIND.CLOCK,
      at: new Date(2026, 11, 8, 6, 0).getTime(),
    });
  });
});

describe("TimerLine", () => {
  const show = (waiting = false) =>
    renderWithTheme(<TimerLine item={TIMER_ITEM.SURAH} waiting={waiting} />);

  it("draws nothing without a timer", async () => {
    await show();
    expect(screen.queryByTestId(TIMER_PART.LINE)).toBeNull();
  });

  it("says what is left, with a cancel button", async () => {
    held(12);
    await show();
    expect(screen.getByTestId(TIMER_PART.LINE)).toHaveTextContent(
      t("audioPlayer.timer.left", { count: 12 }),
      { exact: false }
    );
    const cancel = screen.getByRole("button", { name: t("audioPlayer.timer.cancel") });
    expect(cancel).toHaveProp("accessibilityHint", t("a11y.audioPlayer.timerCancelHint"));
    await userEvent.press(cancel);
    expect(store().timer).toBeNull();
    expect(said()).toContain(t("audioPlayer.timer.cancelled"));
  });

  it("says a new timer once, not each minute", async () => {
    await show();
    await act(async () => store().setItemEnd(TIMER_ITEM.SURAH));
    expect(said()).toEqual([t("audioPlayer.timer.stopsSurahEnd")]);
  });

  it("says a clock time for tomorrow", async () => {
    store().setClock(new Date(2026, 11, 8, 6, 0).getTime(), TIMER_ITEM.SURAH);
    await show();
    const line = screen.getByTestId(TIMER_PART.LINE);
    expect(line).toHaveTextContent(t("audioPlayer.timer.stopsTomorrow", { clock: "" }), {
      exact: false,
    });
    expect(line).toHaveTextContent(/6:00/);
  });

  it("reads the clock again when the app returns, so tomorrow turns to today", async () => {
    store().setClock(new Date(2026, 11, 8, 6, 0).getTime(), TIMER_ITEM.SURAH);
    await show();

    // Away overnight: no timer of the app's ran while the clock went on.
    jest.setSystemTime(new Date(2026, 11, 8, 0, 30));
    await act(async () => returnToApp());

    const line = screen.getByTestId(TIMER_PART.LINE);
    expect(line).toHaveTextContent(t("audioPlayer.timer.stopsAt", { clock: "" }), {
      exact: false,
    });
    expect(line).not.toHaveTextContent(t("audioPlayer.timer.stopsTomorrow", { clock: "" }), {
      exact: false,
    });
  });

  it("says a waiting length starts with the next surah", async () => {
    held(30);
    await show(true);
    expect(screen.getByTestId(TIMER_PART.LINE)).toHaveTextContent(
      t("audioPlayer.timer.pending", { length: t("audioPlayer.timer.minutes", { count: 30 }) }),
      { exact: false }
    );
  });
});

describe("a count of no whole minutes", () => {
  it.each(["en", "ar"])("reads as less than a minute in %s", (lng) => {
    const minutes = i18n.t("audioPlayer.timer.minutes", { lng, count: 0 });
    const left = i18n.t("audioPlayer.timer.left", { lng, count: 0 });
    expect(minutes).toBe(i18n.t("audioPlayer.timer.minutes_zero", { lng }));
    expect(left).toBe(i18n.t("audioPlayer.timer.left_zero", { lng }));
    expect(`${minutes} ${left}`).not.toMatch(/0/);
    if (lng === "ar") expect(minutes).toBe("أقل من دقيقة");
  });
});
