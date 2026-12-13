import { ScrollView, StyleSheet } from "react-native";
import { EDGE_FADE_LENGTH, EDGE_FADE_PART } from "@/components/ui/edge-fade-scroll";
import { fireEvent, screen, userEvent } from "@testing-library/react-native";

import { HORIZON_ARC_PART } from "@/components/athkar/looks/horizon/HorizonArc";
import {
  HORIZON_READER_PART,
  HorizonReader,
} from "@/components/athkar/looks/horizon/HorizonReader";
import { ATHKAR_LOOKS } from "@/components/athkar/looks/registry";
import type { AthkarLookProps } from "@/components/athkar/looks/types";
import { READER_PAGE_PART } from "@/components/athkar/session/ReaderPage";
import { dhikrLineHeight } from "@/components/athkar/AthkarTextDisplay";
import { TEXT_SIZE_MULTIPLIERS } from "@/constants/TextSize";
import { A11Y_ACTION } from "@/constants/Accessibility";
import { ATHKAR_LOOK } from "@/constants/AthkarLook";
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
  await renderWithTheme(<HorizonReader {...props} />);
  return { props, user: userEvent.setup() };
};

beforeAll(() => {
  useAppStore.setState({ locale: AppLocale.EN });
  usePreferencesStore.setState({ useWesternNumerals: true });
});

describe("HorizonReader", () => {
  it("is registered as a look named Horizon", () => {
    expect(ATHKAR_LOOKS[ATHKAR_LOOK.HORIZON].Reader).toBe(HorizonReader);
    expect(t(ATHKAR_LOOKS[ATHKAR_LOOK.HORIZON].name)).toBe("Horizon");
  });

  it("fades a long text at the scroll's edges, clear of the count", async () => {
    await renderReader();
    const scroll = screen.getByTestId(HORIZON_READER_PART.TEXT_SCROLL);
    expect(screen.getByTestId(EDGE_FADE_PART.MASK)).toContainElement(scroll);
    const content = StyleSheet.flatten(scroll.props.contentContainerStyle);
    expect(content.paddingTop).toBeGreaterThanOrEqual(EDGE_FADE_LENGTH);
    expect(content.paddingBottom).toBeGreaterThanOrEqual(EDGE_FADE_LENGTH);
  });

  it("opens the next dhikr at the top of the page", async () => {
    // The mock's scrollTo is shared across tests: start its calls empty.
    const scrollTo = jest.spyOn(ScrollView.prototype, "scrollTo").mockImplementation(() => {});
    scrollTo.mockClear();
    const props = { onOpenList: jest.fn(), onOpenFocus: jest.fn(), onStartAudio: jest.fn() };
    const view = await renderWithTheme(<HorizonReader session={sessionWith()} {...props} />);
    expect(scrollTo).not.toHaveBeenCalled();

    await view.rerender(
      <HorizonReader session={sessionWith({ textId: `${sample.textId}-next` })} {...props} />
    );
    expect(scrollTo).toHaveBeenCalledWith({ y: 0, animated: false });
    scrollTo.mockRestore();
  });

  it("lets a long text scroll: no press above the scroll holds the touch", async () => {
    await renderReader();
    expect(pressClaimsAbove(screen.getByTestId(HORIZON_READER_PART.TEXT_SCROLL))).toEqual([]);
  });

  it("counts a repeat when the dhikr is pressed", async () => {
    const { props } = await renderReader();
    await tapGesture(HORIZON_READER_PART.TEXT_TAP);
    expect(props.session.add).toHaveBeenCalledTimes(1);
  });

  it("counts a repeat from a screen reader's activate", async () => {
    const { props } = await renderReader();
    fireEvent(screen.getByTestId(HORIZON_READER_PART.TEXT), "accessibilityAction", ACTIVATE);
    expect(props.session.add).toHaveBeenCalledTimes(1);
  });

  it("takes no activate while audio owns the count", async () => {
    const { props } = await renderReader({ session: sessionWith({ audioOwnsCount: true }) });
    fireEvent(screen.getByTestId(HORIZON_READER_PART.TEXT), "accessibilityAction", ACTIVATE);
    expect(props.session.add).not.toHaveBeenCalled();
  });

  it("counts a repeat from VoiceOver's double tap", async () => {
    const { props } = await renderReader();
    fireEvent(screen.getByTestId(HORIZON_READER_PART.TEXT), "accessibilityTap");
    expect(props.session.add).toHaveBeenCalledTimes(1);
  });

  it("takes no double tap while audio owns the count", async () => {
    const { props } = await renderReader({ session: sessionWith({ audioOwnsCount: true }) });
    fireEvent(screen.getByTestId(HORIZON_READER_PART.TEXT), "accessibilityTap");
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
    await tapGesture(HORIZON_READER_PART.TEXT_TAP);
    expect(props.session.add).not.toHaveBeenCalled();
    expect(screen.getByText(t("athkar.session.audioCounts"))).toBeOnTheScreen();
  });

  it("takes a repeat back, and offers nothing to take back at zero", async () => {
    const { props, user } = await renderReader();
    await user.press(screen.getByRole("button", { name: t("athkar.session.undo") }));
    expect(props.session.undo).toHaveBeenCalledTimes(1);
  });

  it("disables undo with nothing counted", async () => {
    await renderReader({ session: sessionWith({ count: 0 }, false) });
    expect(screen.getByRole("button", { name: t("athkar.session.undo") })).toBeDisabled();
  });

  it("opens the session list from the sun's arc, which names the place", async () => {
    const { props, user } = await renderReader();
    const arc = screen.getByTestId(HORIZON_READER_PART.POSITION);
    expect(arc.props.accessibilityLabel).toMatch(/\d+ of \d+/);
    expect(screen.getByTestId(HORIZON_ARC_PART.SUN, hidden)).toBeOnTheScreen();
    await user.press(arc);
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
    expect(screen.getByTestId(HORIZON_READER_PART.NEXT)).toBeOnTheScreen();
    expect(screen.getByText(t("athkar.focus.next"))).toBeOnTheScreen();
  });

  it("draws the dhikr and its count alone while being tried on", async () => {
    await renderReader({ trying: true });
    expect(screen.getByTestId(HORIZON_READER_PART.TEXT)).toBeOnTheScreen();
    expect(screen.queryByTestId(HORIZON_READER_PART.NEXT)).toBeNull();
    expect(screen.queryByRole("button", { name: t("athkar.session.focus.title") })).toBeNull();
  });

  describe("on a short screen", () => {
    afterEach(() => usePreferencesStore.setState({ textSize: TextSize.DEFAULT }));

    it("sizes the text to the room the page leaves, so the count stays on screen", async () => {
      await renderReader();
      expect(dhikrTextBox().height).toBeUndefined();
      // Everything but the text takes 400 pt of a 700 pt page.
      await measureReaderRoom(
        { view: 700, content: 1200, text: 800 },
        HORIZON_READER_PART.TEXT_SCROLL
      );
      expect(dhikrTextBox().height).toBe(300);
    });

    it("settles in two layout passes: the cap arrives, the box takes it, nothing measures again", async () => {
      await renderReader();
      // The text at its own height; the rest takes 300 pt of a 600 pt page.
      await measureReaderRoom(
        { view: 600, content: 900, text: 600 },
        HORIZON_READER_PART.TEXT_SCROLL
      );
      expect(dhikrTextBox().height).toBe(300);
      // The box at the cap, the rest unchanged: the cap holds.
      await measureReaderRoom({ content: 600, text: 300 }, HORIZON_READER_PART.TEXT_SCROLL);
      expect(dhikrTextBox().height).toBe(300);
      const drawn = screen.getByTestId(EDGE_FADE_PART.MASK).props.style;
      // The same heights again draw nothing new.
      await measureReaderRoom(
        { view: 600, content: 600, text: 300 },
        HORIZON_READER_PART.TEXT_SCROLL
      );
      expect(screen.getByTestId(EDGE_FADE_PART.MASK).props.style).toBe(drawn);
    });

    it("keeps one line of the dhikr while being tried on, so the count shows above the chooser", async () => {
      await renderReader({ trying: true });
      const oneLine = dhikrLineHeight("headline") + 2 * EDGE_FADE_LENGTH;
      expect(dhikrTextBox().minHeight).toBe(oneLine);
      // Everything but the text takes 400 pt of a 300 pt page.
      await measureReaderRoom(
        { view: 300, content: 700, text: 300 },
        HORIZON_READER_PART.TEXT_SCROLL
      );
      expect(dhikrTextBox().height).toBe(oneLine);
    });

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
  });
});

describe("HorizonReader's feel", () => {
  beforeEach(clearHaptics);

  it("gives a press a light tick", async () => {
    const { props } = await renderReader();
    await tapGesture(HORIZON_READER_PART.TEXT_TAP);
    expect(props.session.add).toHaveBeenCalledTimes(1);
    expect(firedHaptics()).toEqual([HAPTIC_FEEDBACK.LIGHT]);
  });

  it("moves on from a finished dhikr at a press, with no success", async () => {
    const session = sessionWith({ count: sample.target, done: true });
    await renderReader({ session });
    await tapGesture(HORIZON_READER_PART.TEXT_TAP);
    expect(session.add).toHaveBeenCalledTimes(1);
    expect(firedHaptics()).toEqual([]);
  });

  it("counts nothing and plays nothing for a press during the pause", async () => {
    const session = sessionWith({ count: sample.target, done: true }, true, true);
    await renderReader({ session });
    await tapGesture(HORIZON_READER_PART.TEXT_TAP);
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
