import { ScrollView, StyleSheet } from "react-native";
import { EDGE_FADE_LENGTH, EDGE_FADE_PART } from "@/components/ui/edge-fade-scroll";
import { fireEvent, screen, userEvent, within } from "@testing-library/react-native";

import { SUBHA_KNOTS_PART } from "@/components/athkar/looks/subha/SubhaKnots";
import { SUBHA_READER_PART, SubhaReader } from "@/components/athkar/looks/subha/SubhaReader";
import { ATHKAR_LOOKS } from "@/components/athkar/looks/registry";
import { SUBHA_SLAB_PART } from "@/components/athkar/looks/subha/SubhaSlab";
import { SUBHA_STRING_PART } from "@/components/athkar/looks/subha/SubhaString";
import type { AthkarLookProps } from "@/components/athkar/looks/types";
import { READER_PAGE_PART } from "@/components/athkar/session/ReaderPage";
import { dhikrLineHeight } from "@/components/athkar/AthkarTextDisplay";
import { TEXT_SIZE_MULTIPLIERS } from "@/constants/TextSize";
import { A11Y_ACTION } from "@/constants/Accessibility";
import { ATHKAR_LOOK } from "@/constants/AthkarLook";
import { MARK_STATE } from "@/constants/AthkarSession";
import { SUBHA_SLAB } from "@/constants/AthkarSubha";
import { AppLocale, TextSize } from "@/enums/app";
import type { AthkarSession } from "@/hooks/useAthkarSession";
import i18n from "@/localization/i18n";
import { useAppStore } from "@/stores/app";
import { usePreferencesStore } from "@/stores/preferences";
import { HAPTIC_FEEDBACK } from "@/constants/Haptics";
import { clearHaptics, firedHaptics } from "@/test-helpers/hapticMock";
import { pressClaimsAbove, tapGesture } from "@/test-helpers/pressTarget";
import { dhikrTextBox, measureReaderRoom } from "@/test-helpers/readerRoom";
import { renderWithTheme } from "@/test-helpers/theme";
import { SAMPLE_SESSION } from "@/utils/athkarSampleSession";

jest.mock("expo-blur", () => jest.requireActual("@/test-helpers/blurMock"));
jest.mock("@/hooks/useHaptic", () => jest.requireActual("@/test-helpers/hapticMock"));
jest.mock("@/utils/appLogger", () => ({
  AppLogger: { create: () => ({ i: jest.fn(), w: jest.fn(), e: jest.fn() }) },
}));
jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));

const t = i18n.t.bind(i18n);
const ACTIVATE = { nativeEvent: { actionName: A11Y_ACTION.ACTIVATE } };
const hidden = { includeHiddenElements: true };
const sample = SAMPLE_SESSION.current!;

type Over = Partial<NonNullable<AthkarSession["current"]>>;

const sessionWith = (over: Over = {}, canUndo = true, advancePending = false): AthkarSession => {
  const current = { ...sample, ...over };
  return {
    ...SAMPLE_SESSION,
    current,
    canUndo,
    canTap: !current.audioOwnsCount && current.count < current.target,
    advancePending,
    add: jest.fn(),
    undo: jest.fn(),
  };
};

const renderReader = async (over: Partial<AthkarLookProps> = {}) => {
  const props: AthkarLookProps = {
    session: sessionWith(),
    onOpenList: jest.fn(),
    onOpenFocus: jest.fn(),
    onStartAudio: jest.fn(),
    ...over,
  };
  const view = await renderWithTheme(<SubhaReader {...props} />);
  return { props, view, user: userEvent.setup() };
};

beforeAll(() => {
  useAppStore.setState({ locale: AppLocale.EN });
  usePreferencesStore.setState({ useWesternNumerals: true });
});

describe("SubhaReader", () => {
  it("is registered as a look named Subha", () => {
    expect(ATHKAR_LOOKS[ATHKAR_LOOK.SUBHA].Reader).toBe(SubhaReader);
    expect(t(ATHKAR_LOOKS[ATHKAR_LOOK.SUBHA].name)).toBe("Subha");
    expect(i18n.getFixedT(AppLocale.AR)(ATHKAR_LOOKS[ATHKAR_LOOK.SUBHA].name)).toBe("السبحة");
  });

  it("leaves the sun to the page sky", () => {
    expect(ATHKAR_LOOKS[ATHKAR_LOOK.SUBHA].drawsSun).toBe(false);
  });

  it("opens the next dhikr at the top of the page", async () => {
    // The mock's scrollTo is shared across tests: start its calls empty.
    const scrollTo = jest.spyOn(ScrollView.prototype, "scrollTo").mockImplementation(() => {});
    scrollTo.mockClear();
    const props = { onOpenList: jest.fn(), onOpenFocus: jest.fn(), onStartAudio: jest.fn() };
    const view = await renderWithTheme(<SubhaReader session={sessionWith()} {...props} />);
    expect(scrollTo).not.toHaveBeenCalled();

    await view.rerender(
      <SubhaReader session={sessionWith({ textId: `${sample.textId}-next` })} {...props} />
    );
    expect(scrollTo).toHaveBeenCalledWith({ y: 0, animated: false });
    scrollTo.mockRestore();
  });

  it("draws the count as beads on a string inside the dhikr's slab", async () => {
    await renderReader();
    const front = screen.getByTestId(SUBHA_SLAB_PART.FRONT);
    expect(within(front).getByTestId(SUBHA_STRING_PART.STRING, hidden)).toBeOnTheScreen();
    expect(within(front).getByTestId(SUBHA_READER_PART.TEXT)).toBeOnTheScreen();
  });

  it("keeps a dhikr's string through its count and starts the next on a fresh one", async () => {
    const { props, view } = await renderReader();
    const string = () => screen.getByTestId(SUBHA_STRING_PART.STRING, hidden);
    const first = string();
    const counted = sessionWith({ count: sample.count + 1 });
    await view.rerender(<SubhaReader {...props} session={counted} />);
    expect(string()).toBe(first);
    const item = { ...sample.item, id: "another-dhikr" };
    await view.rerender(<SubhaReader {...props} session={sessionWith({ item })} />);
    expect(string()).not.toBe(first);
  });

  it("stacks a slab behind for each dhikr still to come, up to two", async () => {
    await renderReader();
    const waiting = SAMPLE_SESSION.marks.filter(({ state }) => state === MARK_STATE.REMAINING);
    expect(waiting.length).toBeGreaterThan(0);
    expect(screen.queryAllByTestId(SUBHA_SLAB_PART.BEHIND, hidden)).toHaveLength(
      Math.min(waiting.length, SUBHA_SLAB.BEHIND.length)
    );
  });

  it("opens each new text of the dhikr at its top", async () => {
    const props = { onOpenList: jest.fn(), onOpenFocus: jest.fn(), onStartAudio: jest.fn() };
    const view = await renderWithTheme(<SubhaReader session={sessionWith()} {...props} />);
    const before = screen.getByTestId(SUBHA_READER_PART.SCROLL);
    await view.rerender(
      <SubhaReader session={sessionWith({ textId: `${sample.textId}-next` })} {...props} />
    );
    expect(screen.getByTestId(SUBHA_READER_PART.SCROLL)).not.toBe(before);
  });

  it("fades a long text at the scroll's edges, clear of the count", async () => {
    await renderReader();
    const scroll = screen.getByTestId(SUBHA_READER_PART.SCROLL);
    expect(screen.getByTestId(EDGE_FADE_PART.MASK)).toContainElement(scroll);
    const content = StyleSheet.flatten(scroll.props.contentContainerStyle);
    expect(content.paddingTop).toBeGreaterThanOrEqual(EDGE_FADE_LENGTH);
    expect(content.paddingBottom).toBeGreaterThanOrEqual(EDGE_FADE_LENGTH);
  });

  it("lets a long text scroll: no press above the scroll holds the touch", async () => {
    await renderReader();
    expect(pressClaimsAbove(screen.getByTestId(SUBHA_READER_PART.SCROLL))).toEqual([]);
  });

  it("counts a repeat when the dhikr is pressed", async () => {
    const { props } = await renderReader();
    await tapGesture(SUBHA_READER_PART.TEXT_TAP);
    expect(props.session.add).toHaveBeenCalledTimes(1);
  });

  it("counts a repeat from a screen reader's activate", async () => {
    const { props } = await renderReader();
    fireEvent(screen.getByTestId(SUBHA_READER_PART.TEXT), "accessibilityAction", ACTIVATE);
    expect(props.session.add).toHaveBeenCalledTimes(1);
  });

  it("takes no activate while audio owns the count", async () => {
    const { props } = await renderReader({ session: sessionWith({ audioOwnsCount: true }) });
    fireEvent(screen.getByTestId(SUBHA_READER_PART.TEXT), "accessibilityAction", ACTIVATE);
    expect(props.session.add).not.toHaveBeenCalled();
  });

  it("counts a repeat from VoiceOver's double tap", async () => {
    const { props } = await renderReader();
    fireEvent(screen.getByTestId(SUBHA_READER_PART.TEXT), "accessibilityTap");
    expect(props.session.add).toHaveBeenCalledTimes(1);
  });

  it("takes no double tap while audio owns the count", async () => {
    const { props } = await renderReader({ session: sessionWith({ audioOwnsCount: true }) });
    fireEvent(screen.getByTestId(SUBHA_READER_PART.TEXT), "accessibilityTap");
    expect(props.session.add).not.toHaveBeenCalled();
  });

  it("writes the count against its target under the dhikr", async () => {
    await renderReader();
    expect(screen.getByText(`${sample.count}`)).toBeOnTheScreen();
    expect(
      screen.getByText(t("athkar.focus.ofTarget", { target: `${sample.target}` }))
    ).toBeOnTheScreen();
  });

  it("takes no press while audio owns the count, and says why", async () => {
    const { props } = await renderReader({ session: sessionWith({ audioOwnsCount: true }) });
    await tapGesture(SUBHA_READER_PART.TEXT_TAP);
    expect(props.session.add).not.toHaveBeenCalled();
    expect(screen.getByText(t("athkar.session.audioCounts"))).toBeOnTheScreen();
  });

  it("takes a repeat back", async () => {
    const { props, user } = await renderReader();
    await user.press(screen.getByRole("button", { name: t("athkar.session.undo") }));
    expect(props.session.undo).toHaveBeenCalledTimes(1);
  });

  it("disables undo with nothing counted", async () => {
    await renderReader({ session: sessionWith({ count: 0 }, false) });
    expect(screen.getByRole("button", { name: t("athkar.session.undo") })).toBeDisabled();
  });

  it("opens the session list from the knots, which name the place", async () => {
    const { props, user } = await renderReader();
    const knots = screen.getByTestId(SUBHA_READER_PART.POSITION);
    expect(knots.props.accessibilityLabel).toMatch(/\d+ of \d+/);
    expect(screen.getByTestId(SUBHA_KNOTS_PART.CURRENT, hidden)).toBeOnTheScreen();
    await user.press(knots);
    expect(props.onOpenList).toHaveBeenCalledTimes(1);
  });

  it("opens Focus and starts the audio from the foot of the reader", async () => {
    const { props, user } = await renderReader();
    await user.press(screen.getByRole("button", { name: t("athkar.session.focus.title") }));
    expect(props.onOpenFocus).toHaveBeenCalledTimes(1);
    await user.press(screen.getByRole("button", { name: t("a11y.athkar.startAudioSession") }));
    expect(props.onStartAudio).toHaveBeenCalledTimes(1);
  });

  it("names the next dhikr", async () => {
    await renderReader();
    expect(screen.getByTestId(SUBHA_READER_PART.NEXT)).toBeOnTheScreen();
    expect(screen.getByText(t("athkar.focus.next"))).toBeOnTheScreen();
  });

  it("draws the dhikr and its count alone while being tried on", async () => {
    await renderReader({ trying: true });
    expect(screen.getByTestId(SUBHA_READER_PART.TEXT)).toBeOnTheScreen();
    expect(screen.queryByTestId(SUBHA_READER_PART.NEXT)).toBeNull();
    expect(screen.queryByRole("button", { name: t("athkar.session.focus.title") })).toBeNull();
  });

  describe("on a short screen", () => {
    it("caps the text at the room the page leaves, so the beads stay on screen", async () => {
      await renderReader();
      expect(dhikrTextBox().maxHeight).toBeUndefined();
      // Everything but the text takes 400 pt of a 700 pt page.
      await measureReaderRoom({ view: 700, content: 1200, text: 800 }, SUBHA_READER_PART.SCROLL);
      expect(dhikrTextBox().maxHeight).toBe(300);
    });

    it("settles in two layout passes: the cap arrives, the box takes it, nothing measures again", async () => {
      await renderReader();
      // The text at its own height; the rest takes 300 pt of a 600 pt page.
      await measureReaderRoom({ view: 600, content: 900, text: 600 }, SUBHA_READER_PART.SCROLL);
      expect(dhikrTextBox().maxHeight).toBe(300);
      // The box at the cap, the rest unchanged: the cap holds.
      await measureReaderRoom({ content: 600, text: 300 }, SUBHA_READER_PART.SCROLL);
      expect(dhikrTextBox().maxHeight).toBe(300);
      const drawn = screen.getByTestId(EDGE_FADE_PART.MASK).props.style;
      // The same heights again draw nothing new.
      await measureReaderRoom({ view: 600, content: 600, text: 300 }, SUBHA_READER_PART.SCROLL);
      expect(screen.getByTestId(EDGE_FADE_PART.MASK).props.style).toBe(drawn);
    });

    it("keeps one line of the dhikr while being tried on, so the beads show above the chooser", async () => {
      await renderReader({ trying: true });
      const oneLine = dhikrLineHeight("headline") + 2 * EDGE_FADE_LENGTH;
      expect(dhikrTextBox().minHeight).toBe(oneLine);
      // Everything but the text takes 400 pt of a 300 pt page.
      await measureReaderRoom({ view: 300, content: 700, text: 300 }, SUBHA_READER_PART.SCROLL);
      expect(dhikrTextBox().maxHeight).toBe(oneLine);
    });

    afterEach(() => usePreferencesStore.setState({ textSize: TextSize.DEFAULT }));

    it.each(Object.values(TextSize))(
      "keeps the text at least three lines tall at the %s text size, and lets the page scroll",
      async (size) => {
        usePreferencesStore.setState({ textSize: size });
        await renderReader();
        const scroll = StyleSheet.flatten(screen.getByTestId(EDGE_FADE_PART.MASK).props.style);
        const m = TEXT_SIZE_MULTIPLIERS[size];
        // Three lines at the dhikr's line height, clear of the fades at both ends.
        expect(scroll.minHeight).toBe(3 * dhikrLineHeight("headline") * m + 2 * EDGE_FADE_LENGTH);
        expect(screen.getByTestId(READER_PAGE_PART.SCROLL)).toContainElement(
          screen.getByTestId(EDGE_FADE_PART.MASK)
        );
      }
    );

    it("centres a short dhikr in the whole of its box", async () => {
      await renderReader();
      const scroll = screen.getByTestId(SUBHA_READER_PART.SCROLL);
      // The content fills the floor's box, so centring places the text at its middle.
      expect(StyleSheet.flatten(scroll.props.contentContainerStyle)).toMatchObject({
        flexGrow: 1,
        justifyContent: "center",
      });
    });
  });
});

describe("SubhaReader's feel", () => {
  beforeEach(clearHaptics);

  it("gives a press a light tick", async () => {
    const { props } = await renderReader();
    await tapGesture(SUBHA_READER_PART.TEXT_TAP);
    expect(props.session.add).toHaveBeenCalledTimes(1);
    expect(firedHaptics()).toEqual([HAPTIC_FEEDBACK.LIGHT]);
  });

  it("moves on from a finished dhikr at a press, with no success", async () => {
    const session = sessionWith({ count: sample.target, done: true });
    await renderReader({ session });
    await tapGesture(SUBHA_READER_PART.TEXT_TAP);
    expect(session.add).toHaveBeenCalledTimes(1);
    expect(firedHaptics()).toEqual([]);
  });

  it("counts nothing and plays nothing for a press during the pause", async () => {
    const session = sessionWith({ count: sample.target, done: true }, true, true);
    await renderReader({ session });
    await tapGesture(SUBHA_READER_PART.TEXT_TAP);
    expect(session.add).not.toHaveBeenCalled();
    expect(firedHaptics()).toEqual([]);
  });

  it("gives an undo its own feel", async () => {
    const { props, user } = await renderReader();
    await user.press(screen.getByRole("button", { name: t("athkar.session.undo") }));
    expect(props.session.undo).toHaveBeenCalledTimes(1);
    expect(firedHaptics()).toEqual([HAPTIC_FEEDBACK.RIGID]);
  });
});
