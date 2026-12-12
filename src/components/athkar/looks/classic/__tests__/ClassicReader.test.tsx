import { AccessibilityInfo, Dimensions, Platform, ScrollView, StyleSheet } from "react-native";
import { EDGE_FADE_LENGTH, EDGE_FADE_PART } from "@/components/ui/edge-fade-scroll";

import { screen, userEvent, within } from "@testing-library/react-native";

import {
  CLASSIC_READER_PART,
  ClassicReader,
} from "@/components/athkar/looks/classic/ClassicReader";
import { dhikrLineHeight } from "@/components/athkar/AthkarTextDisplay";
import { COUNT_RING_PART } from "@/components/athkar/looks/classic/CountRing";
import type { AthkarLookProps } from "@/components/athkar/looks/types";
import { CLASSIC_RING, dhikrTextFloor } from "@/components/athkar/session/readerRoom";
import { ringDiameter } from "@/components/ui/ring";
import { CHOOSER_SHORT_SCREEN } from "@/constants/AthkarLookChooser";
import { TEXT_SIZE_MULTIPLIERS } from "@/constants/TextSize";
import { SESSION_STATUS } from "@/constants/AthkarSession";
import { HAPTIC_FEEDBACK, type HapticFeedback } from "@/constants/Haptics";
import { AppLocale, PlatformType, TextSize } from "@/enums/app";
import type { AthkarSession } from "@/hooks/useAthkarSession";
import i18n from "@/localization/i18n";
import { useAppStore } from "@/stores/app";
import { useAthkarStore } from "@/stores/athkar";
import { usePreferencesStore } from "@/stores/preferences";
import { dhikrTextBox, measureReaderRoom } from "@/test-helpers/readerRoom";
import { renderWithTheme } from "@/test-helpers/theme";
import { positionMarks, type SessionItem } from "@/utils/athkarSession";
import { LTR_ISOLATE } from "@/utils/digits";
import { DEFAULT_ATHKAR_GROUP_ORDER } from "@/constants/Athkar";
import { keyText } from "@/utils/athkarText";

const mockHaptics: Partial<Record<HapticFeedback, jest.Mock>> = {};

jest.mock("@/hooks/useHaptic", () => ({
  useHaptic: (type: HapticFeedback) => (mockHaptics[type] ??= jest.fn()),
}));
// The text display reads the athkar store, which opens a database jest lacks.
jest.mock("@/utils/appLogger", () => ({
  AppLogger: { create: () => ({ i: jest.fn(), w: jest.fn(), e: jest.fn() }) },
}));
jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));

const TOTAL = 18;
const TARGET = 3;
const PLACE = 8;
const PERCENT = /%/;

/** A text key no locale holds, so it draws as written. */
const textOf = (i: number) => `dhikr ${i + 1}`;

const items = (): SessionItem[] =>
  Array.from({ length: TOTAL }, (_, i) => ({
    id: `${i}`,
    target: TARGET,
    texts: [keyText(textOf(i))],
    itemsPerRound: 1,
    groupOrder: DEFAULT_ATHKAR_GROUP_ORDER,
  }));

const held = (text: string) => `${LTR_ISOLATE.OPEN}${text}${LTR_ISOLATE.CLOSE}`;

type SessionOptions = {
  place?: number;
  count?: number;
  textKey?: string;
  nextKey?: string;
  last?: boolean;
  advancePending?: boolean;
  audioOwnsCount?: boolean;
  arrivals?: number;
};

const sessionOf = ({
  place = PLACE,
  count = 1,
  textKey = textOf(place),
  nextKey = textOf(place + 1),
  last = false,
  advancePending = false,
  audioOwnsCount = false,
  arrivals = 0,
}: SessionOptions = {}): AthkarSession => {
  const list = items();
  const counts = { [list[place].id]: count };
  return {
    status: SESSION_STATUS.READY,
    items: list,
    counts,
    index: place,
    current: {
      item: list[place],
      textId: textKey,
      text: keyText(textKey),
      count,
      target: TARGET,
      done: count >= TARGET,
      audioOwnsCount,
    },
    next: last ? null : { text: keyText(nextKey) },
    marks: positionMarks(list, counts, place),
    canUndo: count > 0,
    undoLast: null,
    canTap: !audioOwnsCount && count < TARGET,
    advancePending,
    arrivals,
    canStep: { previous: true, next: !last },
    add: jest.fn(),
    addMany: jest.fn(),
    undo: jest.fn(),
    jumpTo: jest.fn(),
    step: jest.fn(),
  };
};

const propsOf = (options?: SessionOptions): AthkarLookProps => ({
  session: sessionOf(options),
  onOpenList: jest.fn(),
  onOpenFocus: jest.fn(),
  onStartAudio: jest.fn(),
});

const renderReader = async (options?: SessionOptions, trying?: boolean) => {
  const props = propsOf(options);
  await renderWithTheme(<ClassicReader {...props} trying={trying} />);
  return props;
};

const ring = () => screen.getByRole("button", { name: new RegExp(i18n.t("a11y.athkar.addCount")) });
const undo = () => screen.getByRole("button", { name: i18n.t("athkar.session.undo") });

beforeAll(() => {
  useAppStore.setState({ locale: AppLocale.EN });
  usePreferencesStore.setState({ useWesternNumerals: true });
});

beforeEach(() => {
  Object.values(mockHaptics).forEach((haptic) => haptic.mockClear());
  // A test that moves the place announces it; the next test starts unheard.
  jest.mocked(AccessibilityInfo.announceForAccessibility).mockClear();
});

describe("ClassicReader", () => {
  it("draws the current dhikr from its text key", async () => {
    await renderReader();
    const text = within(screen.getByTestId(CLASSIC_READER_PART.TEXT_SCROLL));
    expect(text.getByText(textOf(PLACE))).toBeOnTheScreen();
  });

  it("keeps a long dhikr whole in the scroll view, with the ring below it", async () => {
    const long = Array.from({ length: 600 }, (_, i) => `word${i}`).join(" ");
    await renderReader({ textKey: long });
    const text = within(screen.getByTestId(CLASSIC_READER_PART.TEXT_SCROLL));
    expect(text.getByText(long)).toBeOnTheScreen();
    expect(ring()).toBeOnTheScreen();
  });

  it("opens the next dhikr at the top of the page", async () => {
    // The mock's scrollTo is shared across tests: start its calls empty.
    const scrollTo = jest.spyOn(ScrollView.prototype, "scrollTo").mockImplementation(() => {});
    scrollTo.mockClear();
    const props = { onOpenList: jest.fn(), onOpenFocus: jest.fn(), onStartAudio: jest.fn() };
    const view = await renderWithTheme(<ClassicReader session={sessionOf()} {...props} />);
    expect(scrollTo).not.toHaveBeenCalled();

    await view.rerender(<ClassicReader session={sessionOf({ place: PLACE + 1 })} {...props} />);
    expect(scrollTo).toHaveBeenCalledWith({ y: 0, animated: false });
    scrollTo.mockRestore();
  });

  it("fades a long text at the scroll's edges, clear of the count", async () => {
    await renderReader();
    const scroll = screen.getByTestId(CLASSIC_READER_PART.TEXT_SCROLL);
    expect(screen.getByTestId(EDGE_FADE_PART.MASK)).toContainElement(scroll);
    const content = StyleSheet.flatten(scroll.props.contentContainerStyle);
    expect(content.paddingTop).toBeGreaterThanOrEqual(EDGE_FADE_LENGTH);
    expect(content.paddingBottom).toBeGreaterThanOrEqual(EDGE_FADE_LENGTH);
  });

  it("adds one on a ring press", async () => {
    const { session } = await renderReader();
    await userEvent.press(ring());
    expect(session.add).toHaveBeenCalledTimes(1);
  });

  it("shows the count over its target inside the ring, with no second count and no caption", async () => {
    await renderReader({ count: 2 });
    // Spoken as words; the drawn figures keep the slash.
    expect(ring()).toHaveAccessibilityValue({
      text: i18n.t("a11y.athkar.cardProgress", { current: "2", total: `${TARGET}` }),
    });
    expect(within(ring()).getByText("2")).toBeOnTheScreen();
    expect(
      within(ring()).getByText(i18n.t("athkar.focus.ofTarget", { target: `${TARGET}` }))
    ).toBeOnTheScreen();
    expect(screen.queryByText(held(`2 / ${TARGET}`))).toBeNull();
    expect(screen.queryByText(i18n.t("athkar.focus.tapToIncrement"))).toBeNull();
    expect(ring()).toHaveProp("accessibilityHint", i18n.t("athkar.focus.tapToIncrement"));
  });

  it("holds the ring during the pause before the next dhikr, and keeps undo", async () => {
    const { session } = await renderReader({ count: TARGET, advancePending: true });
    expect(ring()).toBeDisabled();
    await userEvent.press(ring());
    expect(session.add).not.toHaveBeenCalled();
    expect(screen.queryByText(i18n.t("athkar.session.thikrDone"))).toBeNull();
    expect(ring()).toHaveProp("accessibilityHint", i18n.t("athkar.session.thikrDone"));
    await userEvent.press(undo());
    expect(session.undo).toHaveBeenCalledTimes(1);
  });

  it("holds the ring while audio counts, and says why on screen and to a screen reader", async () => {
    const { session } = await renderReader({ audioOwnsCount: true });
    expect(ring()).toBeDisabled();
    expect(screen.getByText(i18n.t("athkar.session.audioCounts"))).toBeOnTheScreen();
    expect(ring()).toHaveProp("accessibilityHint", i18n.t("athkar.session.audioCounts"));
    await userEvent.press(ring());
    expect(session.add).not.toHaveBeenCalled();
  });

  describe("on a short card", () => {
    const ringWidth = () =>
      StyleSheet.flatten(screen.getByTestId(COUNT_RING_PART.RING).props.style).width;
    const measurePage = (view: number, content: number) =>
      measureReaderRoom({ view, content }, CLASSIC_READER_PART.TEXT_SCROLL);
    const measure = (room: { view: number; content: number; text: number }) =>
      measureReaderRoom(room, CLASSIC_READER_PART.TEXT_SCROLL);
    afterEach(() => usePreferencesStore.setState({ textSize: TextSize.DEFAULT }));

    it.each(Object.values(TextSize))(
      "keeps three lines of the dhikr clear of the fades at the %s text size",
      async (size) => {
        usePreferencesStore.setState({ textSize: size });
        await renderReader();
        const scroll = StyleSheet.flatten(screen.getByTestId(EDGE_FADE_PART.MASK).props.style);
        const m = TEXT_SIZE_MULTIPLIERS[size];
        expect(scroll.minHeight).toBe(3 * dhikrLineHeight("headline") * m + 2 * EDGE_FADE_LENGTH);
      }
    );

    it("keeps one line of the dhikr while being tried on, so the ring shows above the chooser", async () => {
      await renderReader(undefined, true);
      const oneLine = dhikrLineHeight("headline") + 2 * EDGE_FADE_LENGTH;
      expect(dhikrTextBox().minHeight).toBe(oneLine);
      // Everything but the text takes 400 pt of a 300 pt page.
      await measure({ view: 300, content: 700, text: 300 });
      expect(dhikrTextBox().height).toBe(oneLine);
    });

    it("settles in two layout passes: the cap arrives, the box takes it, nothing measures again", async () => {
      await renderReader();
      // The text at its own height; the rest takes 300 pt of a 600 pt page.
      await measureReaderRoom(
        { view: 600, content: 900, text: 600 },
        CLASSIC_READER_PART.TEXT_SCROLL
      );
      expect(dhikrTextBox().height).toBe(300);
      // The box at the cap, the rest unchanged: the cap holds.
      await measureReaderRoom({ content: 600, text: 300 }, CLASSIC_READER_PART.TEXT_SCROLL);
      expect(dhikrTextBox().height).toBe(300);
      const drawn = screen.getByTestId(EDGE_FADE_PART.MASK).props.style;
      // The same heights again draw nothing new.
      await measureReaderRoom(
        { view: 600, content: 600, text: 300 },
        CLASSIC_READER_PART.TEXT_SCROLL
      );
      expect(screen.getByTestId(EDGE_FADE_PART.MASK).props.style).toBe(drawn);
    });

    it("keeps the full ring while the text box is still unmeasured", async () => {
      await renderReader();
      await measurePage(700, 700);
      expect(ringWidth()).toBe(ringDiameter(CLASSIC_RING.FULL));
    });

    it("sizes the text to the room the page leaves, so the ring stays on screen", async () => {
      await renderReader();
      expect(dhikrTextBox().height).toBeUndefined();
      // Everything but the text takes 400 pt of a 700 pt page.
      await measure({ view: 700, content: 1200, text: 800 });
      expect(dhikrTextBox().height).toBe(300);
    });

    it("draws the full ring while the text has its room", async () => {
      await renderReader();
      await measure({ view: 700, content: 700, text: 300 });
      expect(ringWidth()).toBe(ringDiameter(CLASSIC_RING.FULL));
    });

    it("steps the ring down when the text would fall under its floor, and holds it there", async () => {
      await renderReader();
      await measure({ view: 402, content: 402, text: 60 });
      expect(ringWidth()).toBe(ringDiameter(CLASSIC_RING.COMPACT));
      // Measured again with the compact ring, the page still lacks room for the full one.
      await measure({ view: 402, content: 486, text: dhikrTextFloor(1) });
      expect(ringWidth()).toBe(ringDiameter(CLASSIC_RING.COMPACT));
    });
  });

  it("takes one back on undo", async () => {
    const { session } = await renderReader();
    await userEvent.press(undo());
    expect(session.undo).toHaveBeenCalledTimes(1);
  });

  it("disables undo at a count of zero", async () => {
    const { session } = await renderReader({ count: 0 });
    expect(undo()).toBeDisabled();
    await userEvent.press(undo());
    expect(session.undo).not.toHaveBeenCalled();
  });

  it("opens the list from the position", async () => {
    const { onOpenList } = await renderReader();
    const position = screen.getByRole("button", {
      name: i18n.t("athkar.audio.thikrProgress", { current: `${PLACE + 1}`, total: `${TOTAL}` }),
    });
    expect(within(position).getByText(held(`${PLACE + 1} / ${TOTAL}`))).toBeOnTheScreen();
    expect(position).toHaveProp("accessibilityHint", i18n.t("a11y.athkar.sessionListHint"));
    await userEvent.press(position);
    expect(onOpenList).toHaveBeenCalledTimes(1);
  });

  it("opens Focus from the Focus row", async () => {
    const { onOpenFocus } = await renderReader();
    await userEvent.press(
      screen.getByRole("button", { name: new RegExp(i18n.t("athkar.session.focus.title")) })
    );
    expect(onOpenFocus).toHaveBeenCalledTimes(1);
  });

  it("starts the audio session from the audio button", async () => {
    const { onStartAudio } = await renderReader();
    await userEvent.press(
      screen.getByRole("button", { name: i18n.t("a11y.athkar.startAudioSession") })
    );
    expect(onStartAudio).toHaveBeenCalledTimes(1);
  });

  it("names the dhikr that opens next", async () => {
    await renderReader();
    const next = within(screen.getByTestId(CLASSIC_READER_PART.NEXT));
    expect(next.getByText(i18n.t("athkar.focus.next"))).toBeOnTheScreen();
    expect(next.getByText(textOf(PLACE + 1))).toBeOnTheScreen();
  });

  describe("a next dhikr that holds a translation and its Arabic", () => {
    const ARABIC = "سبحان الله";
    const TRANSLATION = "Glory be to Allah";
    const nextKey = `${TRANSLATION}\n${ARABIC}`;
    const showTranslation = (show: boolean) =>
      useAthkarStore.setState((s) => ({ settings: { ...s.settings, showTranslation: show } }));
    const next = () => within(screen.getByTestId(CLASSIC_READER_PART.NEXT));

    it("is named by its translation where translations show", async () => {
      showTranslation(true);
      await renderReader({ nextKey });
      expect(next().getByText(TRANSLATION)).toBeOnTheScreen();
    });

    it("is named by its Arabic where translations are hidden", async () => {
      showTranslation(false);
      await renderReader({ nextKey });
      expect(next().getByText(ARABIC)).toBeOnTheScreen();
    });
  });

  it("says the last open dhikr is the last", async () => {
    await renderReader({ last: true });
    const next = within(screen.getByTestId(CLASSIC_READER_PART.NEXT));
    expect(next.getByText(i18n.t("athkar.session.lastThikr"))).toBeOnTheScreen();
    expect(next.queryByText(i18n.t("athkar.focus.next"))).toBeNull();
  });

  describe("what it says", () => {
    // React Native's jest setup holds this as one mock for the whole file.
    const announce = jest.mocked(AccessibilityInfo.announceForAccessibility);
    const counted = (count: number) =>
      i18n.t("a11y.athkar.cardProgress", { current: `${count}`, total: `${TARGET}` });
    const placed = (place: number) =>
      i18n.t("athkar.audio.thikrProgress", { current: `${place + 1}`, total: `${TOTAL}` });
    const said = () => announce.mock.calls.map(([line]) => line);

    beforeEach(() => announce.mockClear());
    afterEach(() => announce.mockClear());

    it("says each new count", async () => {
      const view = await renderWithTheme(<ClassicReader {...propsOf({ count: 1 })} />);
      await view.rerender(<ClassicReader {...propsOf({ count: 2 })} />);
      expect(said()).toEqual([counted(2)]);
    });

    it("leaves a count audio made unsaid, and once audio stops", async () => {
      const view = await renderWithTheme(
        <ClassicReader {...propsOf({ count: 1, audioOwnsCount: true })} />
      );
      await view.rerender(<ClassicReader {...propsOf({ count: 2, audioOwnsCount: true })} />);
      await view.rerender(<ClassicReader {...propsOf({ count: 2 })} />);
      expect(said()).toEqual([]);
    });

    it("says the place a dhikr opens at while audio counts", async () => {
      const view = await renderWithTheme(
        <ClassicReader {...propsOf({ count: 2, audioOwnsCount: true })} />
      );
      await view.rerender(
        <ClassicReader {...propsOf({ place: PLACE + 1, count: 0, audioOwnsCount: true })} />
      );
      expect(said()).toEqual([placed(PLACE + 1)]);
    });

    it("says the place of a dhikr that opens at the count of the last", async () => {
      const view = await renderWithTheme(<ClassicReader {...propsOf({ count: 1 })} />);
      await view.rerender(<ClassicReader {...propsOf({ place: PLACE + 1, count: 1 })} />);
      expect(said()).toEqual([placed(PLACE + 1)]);
    });

    it("says a count undone to nothing, not the place", async () => {
      const view = await renderWithTheme(<ClassicReader {...propsOf({ count: 1 })} />);
      await view.rerender(<ClassicReader {...propsOf({ count: 0 })} />);
      expect(said()).toEqual([counted(0)]);
    });

    it("says a count made by hand after one audio made", async () => {
      const view = await renderWithTheme(<ClassicReader {...propsOf({ count: 1 })} />);
      await view.rerender(<ClassicReader {...propsOf({ count: 2, audioOwnsCount: true })} />);
      await view.rerender(<ClassicReader {...propsOf({ count: 2 })} />);
      expect(said()).toEqual([]);
      await view.rerender(<ClassicReader {...propsOf({ count: 1 })} />);
      expect(said()).toEqual([counted(1)]);
    });
  });

  it("keeps the dhikr and its count alone while the look is tried on", async () => {
    const { session } = await renderReader(undefined, true);
    expect(screen.queryByTestId(CLASSIC_READER_PART.FOCUS)).toBeNull();
    expect(screen.queryByTestId(CLASSIC_READER_PART.NEXT)).toBeNull();
    expect(
      screen.queryByRole("button", { name: i18n.t("a11y.athkar.startAudioSession") })
    ).toBeNull();
    await userEvent.press(ring());
    expect(session.add).toHaveBeenCalledTimes(1);
  });

  it("writes and speaks no percent", async () => {
    await renderReader({ count: 2 });
    expect(screen.queryByText(PERCENT)).toBeNull();
    expect(screen.queryByLabelText(PERCENT)).toBeNull();
    expect(screen.queryByHintText(PERCENT)).toBeNull();
  });

  /** The feels that fired, each with its number of calls. */
  const fired = () =>
    Object.fromEntries(
      Object.entries(mockHaptics)
        .filter(([, haptic]) => haptic.mock.calls.length > 0)
        .map(([type, haptic]) => [type, haptic.mock.calls.length])
    );

  it("gives a tap a light tick", async () => {
    await renderReader({ count: TARGET - 2 });
    await userEvent.press(ring());
    expect(fired()).toEqual({ [HAPTIC_FEEDBACK.LIGHT]: 1 });
  });

  it("gives the tap that reaches the target success alone", async () => {
    await renderReader({ count: TARGET - 1 });
    await userEvent.press(ring());
    expect(fired()).toEqual({ [HAPTIC_FEEDBACK.SUCCESS]: 1 });
  });

  it("gives an undo its own feel", async () => {
    await renderReader();
    await userEvent.press(undo());
    expect(fired()).toEqual({ [HAPTIC_FEEDBACK.RIGID]: 1 });
  });

  it("ticks as the session's own move lands on the next dhikr", async () => {
    const view = await renderWithTheme(
      <ClassicReader {...propsOf({ count: TARGET, advancePending: true })} />
    );
    await view.rerender(
      <ClassicReader {...propsOf({ place: PLACE + 1, count: 0, arrivals: 1 })} />
    );
    expect(fired()).toEqual({ [HAPTIC_FEEDBACK.SELECTION]: 1 });
  });

  it("moves on from a finished dhikr at a press, with no success", async () => {
    const { session } = await renderReader({ count: TARGET });
    expect(ring()).not.toBeDisabled();
    await userEvent.press(ring());
    expect(session.add).toHaveBeenCalledTimes(1);
    expect(fired()).toEqual({});
  });

  it("counts nothing and plays nothing for a press during the pause", async () => {
    const { session } = await renderReader({ count: TARGET, advancePending: true });
    await userEvent.press(ring());
    expect(session.add).not.toHaveBeenCalled();
    expect(fired()).toEqual({});
  });

  it("does not tick for a move by hand", async () => {
    const view = await renderWithTheme(<ClassicReader {...propsOf()} />);
    await view.rerender(<ClassicReader {...propsOf({ place: PLACE + 1, count: 0 })} />);
    expect(fired()).toEqual({});
  });

  it("opens each dhikr at the top of its text", async () => {
    const props = propsOf();
    const view = await renderWithTheme(<ClassicReader {...props} />);
    const scroller = screen.getByTestId(CLASSIC_READER_PART.TEXT_SCROLL);
    await view.rerender(<ClassicReader {...props} session={sessionOf({ count: 1 })} />);
    expect(screen.getByTestId(CLASSIC_READER_PART.TEXT_SCROLL)).toBe(scroller);

    // A new scroller starts at the top; a kept one holds the last dhikr's offset.
    await view.rerender(<ClassicReader {...props} session={sessionOf({ textKey: textOf(0) })} />);
    expect(screen.getByTestId(CLASSIC_READER_PART.TEXT_SCROLL)).not.toBe(scroller);
  });

  // A live region speaks on Android only; VoiceOver hears it said.
  it("says the count on iOS as it changes, and nothing on opening", async () => {
    Platform.OS = PlatformType.IOS;
    const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
    const props = propsOf({ count: 1 });
    const view = await renderWithTheme(<ClassicReader {...props} />);
    expect(announce).not.toHaveBeenCalled();
    await view.rerender(<ClassicReader {...props} session={sessionOf({ count: 2 })} />);
    expect(announce).toHaveBeenCalledWith(
      i18n.t("a11y.athkar.cardProgress", { current: "2", total: `${TARGET}` })
    );
    announce.mockRestore();
  });
});

describe("the undo row while a look is tried", () => {
  let windowSize: jest.SpyInstance;
  const short = () => {
    const tall = Dimensions.get("window");
    windowSize = jest
      .spyOn(Dimensions, "get")
      .mockReturnValue({ ...tall, width: 375, height: CHOOSER_SHORT_SCREEN - 33 });
  };
  afterEach(() => windowSize?.mockRestore());
  const queryUndo = () => screen.queryByRole("button", { name: i18n.t("athkar.session.undo") });

  it("leaves the row out on a short screen, and brings it back once the chooser closes", async () => {
    short();
    const props = propsOf();
    const { rerender } = await renderWithTheme(<ClassicReader {...props} trying />);
    expect(queryUndo()).toBeNull();

    await rerender(<ClassicReader {...props} />);
    expect(undo()).toBeOnTheScreen();
  });

  it("keeps the row on a taller screen", async () => {
    await renderReader(undefined, true);
    expect(undo()).toBeOnTheScreen();
  });
});
