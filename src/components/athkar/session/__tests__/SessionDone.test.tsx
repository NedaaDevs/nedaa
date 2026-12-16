import { act, screen, userEvent } from "@testing-library/react-native";
import { AccessibilityInfo, Platform } from "react-native";

import {
  SESSION_DONE_ID,
  SESSION_DONE_PART,
  SessionDone,
} from "@/components/athkar/session/SessionDone";
import { AppDirection, AppLocale, PlatformType } from "@/enums/app";
import type { StreakRun } from "@/hooks/useAthkarStreakRun";
import i18n from "@/localization/i18n";
import { useAppStore } from "@/stores/app";
import { usePreferencesStore } from "@/stores/preferences";
import { layOut } from "@/test-helpers/layout";
import { hostNodesIn, styleOf } from "@/test-helpers/text";
import { renderWithTheme } from "@/test-helpers/theme";
import { YOGA_ERRATA, layOutHostRows } from "@/test-helpers/yogaPlacement";

const MESSAGE = "Morning athkar complete for today";
const NEXT = "Evening athkar start at Asr";
const t = i18n.t.bind(i18n);

type Options = {
  onUndo?: (() => void) | null;
  next?: string;
  onSeeAll?: () => void;
  streak?: StreakRun;
  announce?: boolean;
  front?: boolean;
};

const card = ({
  onUndo = null,
  next,
  onSeeAll = jest.fn(),
  streak,
  announce = false,
  front = true,
}: Options = {}) => (
  <SessionDone
    message={MESSAGE}
    announce={announce}
    front={front}
    onSeeAll={onSeeAll}
    onUndo={onUndo}
    next={next}
    streak={streak}
  />
);
const renderDone = (options?: Options) => renderWithTheme(card(options));

beforeAll(() => useAppStore.setState({ locale: AppLocale.EN }));

describe("SessionDone", () => {
  it("shows the message it is given, a check and the blessing", async () => {
    await renderDone();
    expect(screen.getByTestId(SESSION_DONE_ID)).toBeOnTheScreen();
    expect(
      screen.getByTestId(SESSION_DONE_PART.MARK, { includeHiddenElements: true })
    ).toBeOnTheScreen();
    expect(screen.getByText(MESSAGE)).toBeOnTheScreen();
    expect(screen.getByText(t("athkar.focus.mayAllahAccept"))).toBeOnTheScreen();
  });

  it("opens the list from See all", async () => {
    const onSeeAll = jest.fn();
    await renderDone({ onSeeAll });
    await userEvent.press(screen.getByRole("button", { name: t("athkar.done.seeAll") }));
    expect(onSeeAll).toHaveBeenCalledTimes(1);
  });

  it("offers undoing the last count only when there is one to undo", async () => {
    const onUndo = jest.fn();
    const { rerender } = await renderDone({ onUndo });
    await userEvent.press(screen.getByRole("button", { name: t("athkar.done.undoLast") }));
    expect(onUndo).toHaveBeenCalledTimes(1);

    await rerender(card());
    expect(screen.queryByRole("button", { name: t("athkar.done.undoLast") })).toBeNull();
  });

  it("tells a screen reader what each action does", async () => {
    await renderDone({ onUndo: jest.fn() });
    const seeAll = screen.getByRole("button", { name: t("athkar.done.seeAll") });
    const undo = screen.getByRole("button", { name: t("athkar.done.undoLast") });

    expect(seeAll.props.accessibilityHint).toBe(t("a11y.athkar.sessionListHint"));
    expect(undo.props.accessibilityHint).toBe(t("a11y.athkar.undoLastHint"));
  });

  it("names when the other period starts, under the card, when it is given", async () => {
    await renderDone({ next: NEXT });
    expect(screen.getByText(NEXT)).toBeOnTheScreen();
  });

  it("draws no next-period line without one", async () => {
    await renderDone();
    expect(screen.queryByTestId(SESSION_DONE_PART.NEXT)).toBeNull();
  });

  // Written out, so a wrong form or a missing key fails here.
  const RUNS = {
    [AppLocale.EN]: [
      [0, "No streak yet"],
      [1, "First day of your streak"],
      [2, "2 days in a row"],
      [3, "3 days in a row"],
      [11, "11 days in a row"],
      [100, "100 days in a row"],
    ],
    [AppLocale.AR]: [
      [0, "لم تبدأ سلسلتك بعد"],
      [1, "اليوم الأول في سلسلتك"],
      [2, "يومان متتاليان"],
      [3, "3 أيام متتالية"],
      [11, "11 يومًا متتاليًا"],
      [100, "100 يوم متتالٍ"],
    ],
  } as const;

  describe.each([AppLocale.EN, AppLocale.AR] as const)("the streak line in %s", (locale) => {
    const { useWesternNumerals } = usePreferencesStore.getState();
    beforeAll(async () => {
      usePreferencesStore.setState({ useWesternNumerals: true });
      await act(() => i18n.changeLanguage(locale));
    });
    afterAll(async () => {
      usePreferencesStore.setState({ useWesternNumerals });
      await act(() => i18n.changeLanguage(AppLocale.EN));
    });

    it.each(RUNS[locale])("says a streak of %i", async (days, line) => {
      await renderDone({ streak: { days, credited: true } });
      expect(screen.getByTestId(SESSION_DONE_PART.STREAK)).toHaveTextContent(line);
    });
  });

  it("draws no streak line for a session that keeps none", async () => {
    await renderDone();
    expect(screen.queryByTestId(SESSION_DONE_PART.STREAK)).toBeNull();
  });

  describe("a streak credited while the card is in use", () => {
    const WIDTH = 360;
    const PENDING: StreakRun = { days: 12, credited: false };
    const CREDITED: StreakRun = { days: 12, credited: true };
    const LINE = t("athkar.streak.run", { count: 12 });
    const PLATFORM = Platform.OS;
    const onUndo = jest.fn();
    const button = (key: string) => screen.getByRole("button", { name: t(key) });
    const places = async () => {
      const root = screen.getByTestId(SESSION_DONE_ID);
      const rows = await layOutHostRows(root, {
        width: WIDTH,
        direction: AppDirection.LTR,
        errata: YOGA_ERRATA.REACT_NATIVE,
      });
      return {
        card: rows(root),
        seeAll: rows(button("athkar.done.seeAll")),
        undo: rows(button("athkar.done.undoLast")),
      };
    };
    afterEach(() => {
      Platform.OS = PLATFORM;
    });

    it("moves neither button nor the card's edges", async () => {
      await renderDone({ onUndo, next: NEXT, streak: PENDING });
      expect(screen.queryByText(LINE)).toBeNull();
      expect(styleOf(screen.getByText(LINE, { includeHiddenElements: true })).opacity).toBe(0);
      const before = await places();
      expect(before.undo.top).toBeGreaterThan(before.seeAll.top);

      await screen.rerender(card({ onUndo, next: NEXT, streak: CREDITED }));
      expect(screen.getByText(LINE)).toBeVisible();
      expect(await places()).toEqual(before);
    });

    it("is said once on iOS, after the finish", async () => {
      Platform.OS = PlatformType.IOS;
      const announce = jest.mocked(AccessibilityInfo.announceForAccessibilityWithOptions);
      announce.mockClear();
      await renderDone({ announce: true, streak: PENDING });
      expect(announce).not.toHaveBeenCalled();

      await screen.rerender(card({ announce: true, streak: CREDITED }));
      await screen.rerender(card({ announce: true, onUndo, streak: { ...CREDITED } }));
      expect(announce.mock.calls).toEqual([[LINE, { queue: true }]]);
    });

    it("is said through its own live region on Android", async () => {
      Platform.OS = PlatformType.ANDROID;
      const regions = () =>
        hostNodesIn(screen.getByTestId(SESSION_DONE_ID)).filter(
          (view) => view.props.accessibilityLiveRegion === "polite"
        );
      await renderDone({ announce: true, streak: PENDING });
      for (const region of regions()) await layOut(region);
      const said = () => regions().map((region) => region.props.accessibilityLabel);
      expect(said()).toEqual([MESSAGE, ""]);

      await screen.rerender(card({ announce: true, streak: CREDITED }));
      expect(said()).toEqual([MESSAGE, LINE]);
    });

    it("is said once by a card that opened finished and is in use as it lands", async () => {
      Platform.OS = PlatformType.IOS;
      const announce = jest.mocked(AccessibilityInfo.announceForAccessibilityWithOptions);
      announce.mockClear();
      await renderDone({ streak: PENDING });
      await screen.rerender(card({ streak: CREDITED }));
      expect(announce.mock.calls).toEqual([[LINE, { queue: true }]]);
    });

    it("is not said by a card left before it lands, nor on the return to it", async () => {
      Platform.OS = PlatformType.IOS;
      const announce = jest.mocked(AccessibilityInfo.announceForAccessibilityWithOptions);
      announce.mockClear();
      await renderDone({ streak: PENDING });
      await screen.rerender(card({ front: false, streak: PENDING }));
      await screen.rerender(card({ front: false, streak: CREDITED }));
      await screen.rerender(card({ streak: CREDITED }));
      expect(announce).not.toHaveBeenCalled();
    });

    it("is not announced on a card that opens finished", async () => {
      const announce = jest.mocked(AccessibilityInfo.announceForAccessibilityWithOptions);
      announce.mockClear();
      Platform.OS = PlatformType.IOS;
      await renderDone({ streak: CREDITED });
      expect(announce).not.toHaveBeenCalled();
    });
  });
});
