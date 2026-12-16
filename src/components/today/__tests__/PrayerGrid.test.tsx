import { Bell } from "lucide-react-native";
import { Component } from "react";
import { act, screen, userEvent, within } from "@testing-library/react-native";

import config from "../../../../tamagui.config";
import { PRAYER_GRID_PART, PrayerGrid, prayerCardId } from "@/components/today/PrayerGrid";
import { GRID_PART } from "@/components/ui/grid";
import { ELEVATION } from "@/constants/Elevation";
import { PRAYER_BAR_INSET, PRAYER_CELL_HEIGHT } from "@/constants/PrayerCard";
import { NOTIFICATION_TYPE } from "@/constants/Notification";
import { OTHER_TIMING, PRAYER_ID, type PrayerId } from "@/constants/Prayer";
import { AppDirection, AppLocale, TextSize } from "@/enums/app";
import i18n from "@/localization/i18n";
import { useAppStore } from "@/stores/app";
import { useNotificationStore } from "@/stores/notification";
import { usePreferencesStore } from "@/stores/preferences";
import { usePrayerTimesStore } from "@/stores/prayerTimes";
import { DEVICE_CLASS, type DeviceClass } from "@/hooks/useDeviceClass";
import { RIYADH_DAY, riyadhAt } from "@/test-helpers/prayerDay";
import { renderWithTheme } from "@/test-helpers/theme";
import type { DayPrayerTimes } from "@/types/prayerTimes";
import { formatPrayerTime } from "@/utils/date";
import { controlProblems } from "@/test-helpers/controls";
import { ROW_WIDTH, rowLineOf } from "@/test-helpers/prayerRow";
import { fontSizeOf, hostNodesIn, styleOf, type HostElement } from "@/test-helpers/text";
import { YOGA_ERRATA, layOutHost } from "@/test-helpers/yogaPlacement";

jest.mock("react-native-reanimated", () => jest.requireActual("@/test-helpers/reanimatedMock"));

let mockDevice: DeviceClass = DEVICE_CLASS.COMPACT;
jest.mock("@/hooks/useDeviceClass", () => ({
  ...jest.requireActual("@/hooks/useDeviceClass"),
  useDeviceClass: () => mockDevice,
}));

const LIGHT = config.themes.light;
const NOTIFICATION_SETTINGS = useNotificationStore.getState().settings;
const hidden = { includeHiddenElements: true };

/** Wednesday 23 September 2026; the 25th is a Friday. */
const day = (date: string): DayPrayerTimes => ({
  date: Number(date.replaceAll("-", "")),
  timezone: "UTC",
  timings: {
    [PRAYER_ID.FAJR]: `${date}T04:30:00.000Z`,
    [PRAYER_ID.DHUHR]: `${date}T12:00:00.000Z`,
    [PRAYER_ID.ASR]: `${date}T15:20:00.000Z`,
    [PRAYER_ID.MAGHRIB]: `${date}T18:05:00.000Z`,
    [PRAYER_ID.ISHA]: `${date}T19:25:00.000Z`,
  },
  otherTimings: {
    [OTHER_TIMING.SUNRISE]: `${date}T05:50:00.000Z`,
    [OTHER_TIMING.SUNSET]: `${date}T18:05:00.000Z`,
  } as DayPrayerTimes["otherTimings"],
});

const renderAt = (
  date: string,
  time: string,
  props: { selected?: PrayerId; nextOnly?: boolean; progress?: boolean } = {},
  tomorrow: string | null = null
) => {
  jest.useFakeTimers({ now: new Date(`${date}T${time}:00.000Z`) });
  usePrayerTimesStore.setState({
    yesterdayTimings: null,
    todayTimings: day(date),
    tomorrowTimings: tomorrow ? day(tomorrow) : null,
  });
  const onSelect = jest.fn();
  return { onSelect, rendered: renderWithTheme(<PrayerGrid onSelect={onSelect} {...props} />) };
};

const timeOf = (date: string, id: PrayerId) =>
  formatPrayerTime(day(date).timings[id], "UTC", { locale: AppLocale.EN, use24HourTime: false });
/** The time's digits, drawn apart from its AM or PM. */
const figureOf = (date: string, id: PrayerId) => timeOf(date, id).split(" ")[0];
const label = (date: string, id: PrayerId, next = false, name = i18n.t(`prayerTimes.${id}`)) =>
  i18n.t(next ? "a11y.today.prayerCardNext" : "a11y.today.prayerCard", {
    prayer: name,
    time: timeOf(date, id),
  });
// jest's View mock hands a ref its component, props included.
const labelOf = (node: unknown) =>
  node instanceof Component && "accessibilityLabel" in node.props
    ? node.props.accessibilityLabel
    : undefined;
const cards = () => screen.getAllByRole("button").map((card) => card.props.accessibilityLabel);

describe("PrayerGrid", () => {
  beforeEach(() => {
    mockDevice = DEVICE_CLASS.COMPACT;
    useAppStore.setState({ locale: AppLocale.EN });
    usePreferencesStore.setState({
      use24HourTime: false,
      useWesternNumerals: true,
      textSize: TextSize.DEFAULT,
    });
    useNotificationStore.setState({ settings: NOTIFICATION_SETTINGS });
  });
  afterEach(() => jest.useRealTimers());

  it("draws cards to read, with nothing to open, when no press is taken", async () => {
    jest.useFakeTimers({ now: new Date("2026-09-23T14:02:00.000Z") });
    usePrayerTimesStore.setState({ todayTimings: day("2026-09-23") });
    await renderWithTheme(<PrayerGrid />);

    expect(screen.queryAllByRole("button")).toEqual([]);
    const card = screen.getByTestId(prayerCardId(PRAYER_ID.ASR));
    expect(card.props.accessibilityLabel).toBe(label("2026-09-23", PRAYER_ID.ASR, true));
    expect(card.props.accessible).toBe(true);
    expect(card.props.accessibilityHint).toBeUndefined();
    expect(card.props.accessibilityRole).toBeUndefined();
    expect(card.props.accessibilityState?.selected).toBeUndefined();
    expect(card.props.onPress).toBeUndefined();
  });

  it.each([
    ["on the leading card", true, 1],
    ["nowhere when that athan is off", false, 0],
  ])("puts a sample's mark %s, unspoken", async (_, athan, drawn) => {
    jest.useFakeTimers({ now: new Date("2026-09-23T14:02:00.000Z") });
    usePrayerTimesStore.setState({ todayTimings: day("2026-09-23") });
    useNotificationStore.setState({
      settings: {
        ...NOTIFICATION_SETTINGS,
        overrides: { [PRAYER_ID.ASR]: { prayer: { enabled: athan } } },
      },
    });
    await renderWithTheme(<PrayerGrid withPrevious mark={Bell} />);

    expect(screen.queryAllByTestId(PRAYER_GRID_PART.MARK)).toHaveLength(0);
    expect(
      screen.queryAllByTestId(PRAYER_GRID_PART.MARK, { includeHiddenElements: true })
    ).toHaveLength(drawn);
  });

  // Checked by the type checker: a ring with no press has no state to read.
  // @ts-expect-error a chosen card needs a press
  void (<PrayerGrid selected={PRAYER_ID.ASR} />);

  // Five equal cells in the day's order; the next one says so.
  it("lists the five prayers in the day's order, naming the next", async () => {
    const { rendered } = renderAt("2026-09-23", "14:02");
    await rendered;

    expect(cards()).toEqual([
      label("2026-09-23", PRAYER_ID.FAJR),
      label("2026-09-23", PRAYER_ID.DHUHR),
      label("2026-09-23", PRAYER_ID.ASR, true),
      label("2026-09-23", PRAYER_ID.MAGHRIB),
      label("2026-09-23", PRAYER_ID.ISHA),
    ]);
  });

  // Five cards in two columns leave Isha alone, so it takes the whole row.
  it("sets four prayers in equal cells and Isha across the last row", async () => {
    await renderAt("2026-09-23", "14:02").rendered;
    const cells = screen.getAllByTestId(GRID_PART.ITEM);

    expect(cells).toHaveLength(5);
    const widths = cells.slice(0, 4).map((cell) => JSON.stringify(styleOf(cell)));
    expect(new Set(widths).size).toBe(1);
    expect(cells[4]).toHaveStyle({ width: "100%" });
    expect(cells[4]).toContainElement(
      screen.getByRole("button", { name: label("2026-09-23", PRAYER_ID.ISHA) })
    );
  });

  it("sets the five prayers in one row on an expanded window", async () => {
    mockDevice = DEVICE_CLASS.EXPANDED;
    await renderAt("2026-09-23", "14:02").rendered;
    const cells = screen.getAllByTestId(GRID_PART.ITEM);

    expect(cells).toHaveLength(5);
    expect(new Set(cells.map((cell) => JSON.stringify(styleOf(cell)))).size).toBe(1);
    expect(styleOf(cells[0]).width).not.toBe("100%");
  });

  it("keeps two columns on an expanded window at a large text size", async () => {
    mockDevice = DEVICE_CLASS.EXPANDED;
    usePreferencesStore.setState({ textSize: TextSize.LARGE });
    await renderAt("2026-09-23", "14:02").rendered;

    expect(screen.getAllByTestId(GRID_PART.ITEM)[4]).toHaveStyle({ width: "100%" });
  });

  describe("the lone last card under two columns", () => {
    const cardOf = (id: PrayerId) => screen.getByTestId(prayerCardId(id));
    const nameIn = (id: PrayerId) =>
      within(cardOf(id)).getByText(i18n.t(`prayerTimes.${id}`), hidden);
    const figureIn = (id: PrayerId, figure = figureOf("2026-09-23", id)) =>
      within(cardOf(id)).getByText(figure, hidden);
    /** The innermost view that holds both. */
    const holderOf = (one: HostElement, other: HostElement): HostElement => {
      if (hostNodesIn(one).includes(other)) return one;
      if (!one.parent) throw new Error("The two share no view");
      return holderOf(one.parent, other);
    };
    const directionOf = (id: PrayerId) => styleOf(holderOf(nameIn(id), figureIn(id))).flexDirection;
    /** How far from its card's start edge a time is laid out. */
    const startIn = async (
      id: PrayerId,
      figure: HostElement,
      width: number,
      direction: AppDirection
    ) => {
      const layout = await layOutHost(cardOf(id), {
        width,
        direction,
        errata: YOGA_ERRATA.REACT_NATIVE,
      });
      const { left, width: own } = layout.span(figure);
      return direction === AppDirection.RTL ? width - left - own : left;
    };
    /** Maghrib's time from the grid's start, and Isha's, in a grid this wide.
     * Yoga rounds each to a whole point, so they agree to within one. */
    const timeStarts = async (
      gridWidth: number,
      direction: AppDirection,
      figures: { maghrib?: string; isha?: string } = {}
    ) => {
      const gap = Number(styleOf(screen.getByTestId(GRID_PART.ROOT)).columnGap);
      const column = (gridWidth - gap) / 2;
      const maghrib = figureIn(PRAYER_ID.MAGHRIB, figures.maghrib);
      const isha = figureIn(PRAYER_ID.ISHA, figures.isha);
      return {
        above: column + gap + (await startIn(PRAYER_ID.MAGHRIB, maghrib, column, direction)),
        lone: await startIn(PRAYER_ID.ISHA, isha, gridWidth, direction),
      };
    };

    it("sets Isha's name and time side by side, and no other card's", async () => {
      await renderAt("2026-09-23", "14:02").rendered;

      expect(directionOf(PRAYER_ID.ISHA)).toBe("row");
      for (const id of [PRAYER_ID.FAJR, PRAYER_ID.DHUHR, PRAYER_ID.ASR, PRAYER_ID.MAGHRIB]) {
        expect(directionOf(id)).toBe("column");
      }
    });

    it.each([280, 335, 362, 390])(
      "starts its time under the right column's in a %i pt grid",
      async (gridWidth) => {
        await renderAt("2026-09-23", "14:02").rendered;
        const { above, lone } = await timeStarts(gridWidth, AppDirection.LTR);

        expect(above).toBeGreaterThan(gridWidth / 2);
        expect(Math.abs(lone - above)).toBeLessThan(1);
      }
    );

    it("lines up from the right edge in Arabic", async () => {
      useAppStore.setState({ locale: AppLocale.AR });
      await act(() => i18n.changeLanguage(AppLocale.AR));
      try {
        await renderAt("2026-09-23", "14:02").rendered;
        const { above, lone } = await timeStarts(362, AppDirection.RTL, {
          maghrib: "6:05",
          isha: "7:25",
        });

        expect(above).toBeGreaterThan(362 / 2);
        expect(Math.abs(lone - above)).toBeLessThan(1);
      } finally {
        await act(() => i18n.changeLanguage(AppLocale.EN));
      }
    });

    it("draws its time as the other cards draw theirs", async () => {
      await renderAt("2026-09-23", "14:02").rendered;
      const periodIn = (id: PrayerId) => within(cardOf(id)).getByText("PM", hidden);

      expect(styleOf(figureIn(PRAYER_ID.ISHA))).toEqual(styleOf(figureIn(PRAYER_ID.MAGHRIB)));
      expect(styleOf(periodIn(PRAYER_ID.ISHA))).toEqual(styleOf(periodIn(PRAYER_ID.MAGHRIB)));
      const rowOf = (id: PrayerId) => styleOf(holderOf(figureIn(id), periodIn(id)));
      expect(rowOf(PRAYER_ID.ISHA)).toEqual(rowOf(PRAYER_ID.MAGHRIB));
    });

    it.each([TextSize.LARGE, TextSize.XLARGE, TextSize.MAX])(
      "keeps its name over its time at the %s text size",
      async (textSize) => {
        usePreferencesStore.setState({ textSize });
        await renderAt("2026-09-23", "14:02").rendered;

        expect(directionOf(PRAYER_ID.ISHA)).toBe("column");
      }
    );

    it("leaves Isha's preview card, alone in one column, as it was", async () => {
      await renderAt("2026-09-23", "18:40", { nextOnly: true }).rendered;

      expect(directionOf(PRAYER_ID.ISHA)).toBe("column");
    });

    it("keeps its label, hint, role and chosen state", async () => {
      await renderAt("2026-09-23", "14:02", { selected: PRAYER_ID.ISHA }).rendered;

      const name = label("2026-09-23", PRAYER_ID.ISHA);
      expect(screen.getByRole("button", { name })).toBe(cardOf(PRAYER_ID.ISHA));
      expect(cardOf(PRAYER_ID.ISHA).props).toMatchObject({
        accessibilityHint: i18n.t("a11y.today.prayerCardHint"),
        accessibilityState: { selected: true },
      });
    });

    it("rings and tints it when lit, its bar across the whole card", async () => {
      await renderAt("2026-09-23", "18:45", { progress: true }).rendered;
      const card = cardOf(PRAYER_ID.ISHA);
      const bar = within(card).getByTestId(PRAYER_GRID_PART.BAR, hidden);

      expect(directionOf(PRAYER_ID.ISHA)).toBe("row");
      expect(styleOf(card).backgroundColor).toBe(LIGHT.accentSoft.val);
      expect(within(card).getByTestId(PRAYER_GRID_PART.RING, hidden)).toBeTruthy();
      expect(bar.parent).toBe(card);
      expect(styleOf(bar)).toMatchObject({ start: 14, end: 14 });
      expect(within(card).getByTestId(PRAYER_GRID_PART.BAR_FILL, hidden)).toHaveStyle({
        width: "50%",
      });
      expect(nameIn(PRAYER_ID.ISHA)).toHaveStyle({ color: LIGHT.accentText.val });
    });

    it("dims its words once passed", async () => {
      await renderAt("2026-09-23", "22:00").rendered;

      expect(directionOf(PRAYER_ID.ISHA)).toBe("row");
      expect(figureIn(PRAYER_ID.ISHA)).toHaveStyle({ color: LIGHT.mutedSky.val });
    });
  });

  describe("a card in one long row", () => {
    it.each(Object.values(ROW_WIDTH))(
      "keeps the widest time and its period on one line at %i pt",
      async (width) => {
        mockDevice = DEVICE_CLASS.EXPANDED;
        await renderAt("2026-09-23", "14:02").rendered;
        const card = screen.getByRole("button", { name: label("2026-09-23", PRAYER_ID.DHUHR) });
        const figure = within(card).getByText(figureOf("2026-09-23", PRAYER_ID.DHUHR));
        const { line, room } = rowLineOf(card, figure, within(card).getByText("PM"), width);

        expect(line).toBeLessThanOrEqual(room);
      }
    );

    // The phone's two columns keep the card's own time and padding.
    it("leaves a card in two columns as it was", async () => {
      await renderAt("2026-09-23", "14:02").rendered;
      const card = screen.getByRole("button", { name: label("2026-09-23", PRAYER_ID.DHUHR) });

      expect(within(card).getByText(figureOf("2026-09-23", PRAYER_ID.DHUHR))).toHaveStyle({
        fontSize: fontSizeOf("headline"),
      });
      expect(card).toHaveStyle({ paddingLeft: 14, paddingRight: 14 });
    });
  });

  it("reports a card pressed, and reads the chosen card as selected", async () => {
    const { onSelect, rendered } = renderAt("2026-09-23", "14:02", { selected: PRAYER_ID.MAGHRIB });
    await rendered;
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });

    await user.press(screen.getByRole("button", { name: label("2026-09-23", PRAYER_ID.ISHA) }));

    expect(onSelect).toHaveBeenCalledWith(PRAYER_ID.ISHA, expect.anything());
    expect(
      screen.getByRole("button", { name: label("2026-09-23", PRAYER_ID.MAGHRIB) }).props
        .accessibilityState
    ).toMatchObject({ selected: true });
  });

  // The prayer sheet hands reader focus back to this card once it closes.
  it("hands over the pressed card itself, for focus to return to", async () => {
    const { onSelect, rendered } = renderAt("2026-09-23", "14:02");
    await rendered;
    const user = userEvent.setup({ advanceTimers: jest.advanceTimersByTime });

    await user.press(screen.getByRole("button", { name: label("2026-09-23", PRAYER_ID.ISHA) }));

    const [, opener] = onSelect.mock.lastCall ?? [];
    expect(labelOf(opener)).toBe(label("2026-09-23", PRAYER_ID.ISHA));
  });

  it("tells a screen reader that a card opens its prayer's sheet", async () => {
    await renderAt("2026-09-23", "14:02").rendered;

    for (const card of screen.getAllByRole("button")) {
      expect(card.props.accessibilityHint).toBe(i18n.t("a11y.today.prayerCardHint"));
    }
  });

  describe("a prayer with its athan off", () => {
    const athanOff = (id: PrayerId) =>
      useNotificationStore.setState({
        settings: {
          ...NOTIFICATION_SETTINGS,
          overrides: {
            ...NOTIFICATION_SETTINGS.overrides,
            [id]: {
              ...NOTIFICATION_SETTINGS.overrides[id],
              [NOTIFICATION_TYPE.PRAYER]: { enabled: false },
            },
          },
        },
      });

    it("draws no mark while every athan is on", async () => {
      await renderAt("2026-09-23", "14:02").rendered;

      expect(screen.queryByTestId(PRAYER_GRID_PART.ATHAN_OFF, hidden)).toBeNull();
    });

    it("marks only that card, after its name, and says so", async () => {
      athanOff(PRAYER_ID.ISHA);
      await renderAt("2026-09-23", "14:02").rendered;

      const marks = screen.getAllByTestId(PRAYER_GRID_PART.ATHAN_OFF, hidden);
      expect(marks).toHaveLength(1);
      const isha = screen.getByTestId(prayerCardId(PRAYER_ID.ISHA));
      expect(within(isha).getByTestId(PRAYER_GRID_PART.ATHAN_OFF, hidden)).toBe(marks[0]);
      expect(marks[0].parent).toBe(
        within(isha).getByText(i18n.t(`prayerTimes.${PRAYER_ID.ISHA}`)).parent
      );
      expect(isha.props.accessibilityLabel).toBe(
        i18n.t("a11y.join", {
          first: label("2026-09-23", PRAYER_ID.ISHA),
          second: i18n.t("a11y.today.athanOff"),
        })
      );
      expect(cards()).toContain(label("2026-09-23", PRAYER_ID.ASR, true));
    });

    it("keeps the next prayer's state in its label", async () => {
      athanOff(PRAYER_ID.ASR);
      await renderAt("2026-09-23", "14:02").rendered;

      expect(screen.getByTestId(prayerCardId(PRAYER_ID.ASR)).props.accessibilityLabel).toBe(
        i18n.t("a11y.join", {
          first: label("2026-09-23", PRAYER_ID.ASR, true),
          second: i18n.t("a11y.today.athanOff"),
        })
      );
    });

    it("drops the mark when the athan is turned back on", async () => {
      athanOff(PRAYER_ID.ISHA);
      await renderAt("2026-09-23", "14:02").rendered;

      await act(() => useNotificationStore.setState({ settings: NOTIFICATION_SETTINGS }));

      expect(screen.queryByTestId(PRAYER_GRID_PART.ATHAN_OFF, hidden)).toBeNull();
    });
  });

  it("names Dhuhr as Jumuah on a Friday", async () => {
    const { rendered } = renderAt("2026-09-25", "10:00");
    await rendered;

    expect(cards()[1]).toBe(
      label("2026-09-25", PRAYER_ID.DHUHR, true, i18n.t("prayerTimes.jumuah"))
    );
  });

  it("shows tomorrow's Fajr, at tomorrow's time, once Isha is in", async () => {
    jest.useFakeTimers({ now: new Date("2026-09-23T22:00:00.000Z") });
    usePrayerTimesStore.setState({
      yesterdayTimings: null,
      todayTimings: day("2026-09-23"),
      tomorrowTimings: day("2026-09-24"),
    });
    await renderWithTheme(<PrayerGrid onSelect={jest.fn()} />);

    expect(cards()[0]).toBe(label("2026-09-24", PRAYER_ID.FAJR, true));
  });

  // The header's dates turn at midnight, and the cards turn with them: the new
  // day's prayers wait ahead, not dimmed as passed. The store has not rolled yet.
  it("turns the cards to the new date after midnight, Fajr next", async () => {
    const thursday = day("2026-09-24");
    const tonight = "2026-09-24T19:24:00.000Z";
    jest.useFakeTimers({ now: new Date("2026-09-24T01:00:00.000Z") });
    usePrayerTimesStore.setState({
      yesterdayTimings: null,
      todayTimings: day("2026-09-23"),
      tomorrowTimings: { ...thursday, timings: { ...thursday.timings, [PRAYER_ID.ISHA]: tonight } },
    });
    await renderWithTheme(<PrayerGrid onSelect={jest.fn()} />);
    const ishaTonight = i18n.t("a11y.today.prayerCard", {
      prayer: i18n.t(`prayerTimes.${PRAYER_ID.ISHA}`),
      time: formatPrayerTime(tonight, "UTC", { locale: AppLocale.EN, use24HourTime: false }),
    });

    expect(cards()[0]).toBe(label("2026-09-24", PRAYER_ID.FAJR, true));
    expect(cards()[4]).toBe(ishaTonight);
  });

  it("calls nothing next once Isha is in, with no tomorrow stored", async () => {
    const { rendered } = renderAt("2026-09-23", "22:00");
    await rendered;

    expect(cards()[4]).toBe(label("2026-09-23", PRAYER_ID.ISHA));
    expect(cards()).not.toContain(label("2026-09-23", PRAYER_ID.ISHA, true));
  });

  it("shows nothing until the day's times are known", async () => {
    jest.useFakeTimers({ now: new Date("2026-09-23T14:02:00.000Z") });
    usePrayerTimesStore.setState({
      yesterdayTimings: null,
      todayTimings: null,
      tomorrowTimings: null,
    });
    await renderWithTheme(<PrayerGrid onSelect={jest.fn()} />);

    expect(screen.root).toBeEmptyElement();
  });

  // The time leads the card: larger than the name, which sits quiet above it.
  it.each([PRAYER_ID.ASR, PRAYER_ID.FAJR])("leads %s's card with its time", async (id) => {
    await renderAt("2026-09-23", "14:02").rendered;
    const named = screen.getByText(i18n.t(`prayerTimes.${id}`));
    const figure = screen.getByText(figureOf("2026-09-23", id));
    const card = screen.getByRole("button", {
      name: label("2026-09-23", id, id === PRAYER_ID.ASR),
    });
    const period = within(card).getByText(timeOf("2026-09-23", id).split(" ")[1]);

    expect(named).toHaveStyle({ fontSize: fontSizeOf("md") });
    expect(String(styleOf(named).fontFamily)).toMatch(id === PRAYER_ID.ASR ? /SemiBold/ : /Medium/);
    expect(figure).toHaveStyle({ fontSize: fontSizeOf("headline") });
    expect(String(styleOf(figure).fontFamily)).toMatch(/SemiBold/);
    expect(period).toHaveStyle({ fontSize: fontSizeOf("helper") });
    expect(Number(styleOf(figure).fontSize)).toBeGreaterThan(Number(styleOf(named).fontSize));
  });

  it("names a later card in the quiet sky ink and the lit card in the accent", async () => {
    await renderAt("2026-09-23", "14:02").rendered;

    expect(screen.getByText(i18n.t("prayerTimes.isha"))).toHaveStyle({
      color: LIGHT.mutedSky.val,
    });
    expect(screen.getByText(i18n.t("prayerTimes.asr"))).toHaveStyle({
      color: LIGHT.accentText.val,
    });
    expect(screen.getByText(figureOf("2026-09-23", PRAYER_ID.ISHA))).toHaveStyle({
      color: LIGHT.fg.val,
    });
  });

  // A long name at a large text size wraps and the card grows.
  it("lets a long name wrap, never truncating", async () => {
    await renderAt("2026-09-23", "14:02").rendered;

    for (const id of [PRAYER_ID.ASR, PRAYER_ID.FAJR]) {
      const named = screen.getByText(i18n.t(`prayerTimes.${id}`));
      expect(named.props.numberOfLines).toBeUndefined();
      // The name shrinks beside the athan-off mark, and its column inside the card.
      expect(named).toHaveStyle({ flexShrink: 1 });
      expect(named.parent?.parent).toHaveStyle({ flexShrink: 1 });
    }
  });

  it("gives each card the cell height, room for its name and time", async () => {
    await renderAt("2026-09-23", "14:02").rendered;
    const card = styleOf(screen.getByRole("button", { name: label("2026-09-23", PRAYER_ID.FAJR) }));
    const named = styleOf(screen.getByText(i18n.t(`prayerTimes.${PRAYER_ID.FAJR}`)));
    const time = styleOf(screen.getByText(figureOf("2026-09-23", PRAYER_ID.FAJR)));

    expect(card.minHeight).toBe(PRAYER_CELL_HEIGHT);
    expect(card.minHeight).toBeGreaterThanOrEqual(
      Number(card.paddingTop) +
        Number(named.lineHeight) +
        Number(time.lineHeight) +
        Number(card.paddingBottom)
    );
  });

  it("tints the next card, lifts it on an accent glow and rings it inside", async () => {
    await renderAt("2026-09-23", "14:02").rendered;
    const card = screen.getByRole("button", { name: label("2026-09-23", PRAYER_ID.ASR, true) });
    const next = styleOf(card);

    expect(next.backgroundColor).toBe(LIGHT.accentSoft.val);
    expect(String(next.boxShadow)).toContain(LIGHT.accentGlow.val);
    expect(styleOf(within(card).getByTestId(PRAYER_GRID_PART.RING, hidden))).toMatchObject({
      borderTopWidth: 1,
      borderTopColor: LIGHT.accentRing.val,
    });
  });

  // Passed and later cards share the quiet surface; a passed one reads muted.
  it("draws a passed card on the quiet surface with no lift, its words muted", async () => {
    await renderAt("2026-09-23", "14:02").rendered;
    const past = styleOf(screen.getByRole("button", { name: label("2026-09-23", PRAYER_ID.FAJR) }));

    expect(past.backgroundColor).toBe(LIGHT.surfaceQuiet.val);
    expect(past.boxShadow).toBeUndefined();
    expect(screen.getByText(figureOf("2026-09-23", PRAYER_ID.FAJR))).toHaveStyle({
      color: LIGHT.mutedSky.val,
    });
  });

  it("rests a later card on the quiet surface with a lit edge and no lift", async () => {
    await renderAt("2026-09-23", "14:02").rendered;
    const later = screen.getByRole("button", { name: label("2026-09-23", PRAYER_ID.ISHA) });

    expect(styleOf(later).backgroundColor).toBe(LIGHT.surfaceQuiet.val);
    expect(styleOf(later).boxShadow).not.toBe(ELEVATION.e1.boxShadow.light);
    expect(styleOf(later).boxShadow).toBeUndefined();
    expect(within(later).getAllByTestId(/highlight/, hidden).length).toBeGreaterThan(0);
  });

  // The ring is drawn over the card, so choosing one moves nothing.
  it("rings only the chosen card, the ring taking no room", async () => {
    await renderAt("2026-09-23", "14:02", { selected: PRAYER_ID.MAGHRIB }).rendered;
    const chosen = screen.getByRole("button", { name: label("2026-09-23", PRAYER_ID.MAGHRIB) });
    const other = screen.getByRole("button", { name: label("2026-09-23", PRAYER_ID.ISHA) });

    expect(styleOf(within(chosen).getByTestId(PRAYER_GRID_PART.RING, hidden))).toMatchObject({
      borderTopColor: LIGHT.accent.val,
      borderTopWidth: 2,
      position: "absolute",
    });
    expect(within(other).queryByTestId(PRAYER_GRID_PART.RING, hidden)).toBeNull();
    expect(styleOf(chosen).borderTopWidth).toBe(styleOf(other).borderTopWidth);
  });

  // Sunrise is listed under Other Times, never among the prayers.
  it("draws no sunrise card", async () => {
    await renderAt("2026-09-23", "14:02").rendered;

    expect(screen.queryByText(i18n.t("otherTimings.sunrise"), hidden)).toBeNull();
  });

  // The Text size preview shows the one card that leads, alone.
  it("shows only the leading card when asked for the next alone", async () => {
    await renderAt("2026-09-23", "14:02", { nextOnly: true }).rendered;

    expect(cards()).toEqual([label("2026-09-23", PRAYER_ID.ASR, true)]);
    expect(screen.getByTestId(GRID_PART.ITEM)).toHaveStyle({ width: "100%" });
  });

  // Arabic speech rewrites clock digits, so labels speak the time in words.
  it("speaks an evening prayer's time as evening in Arabic", async () => {
    useAppStore.setState({ locale: AppLocale.AR });
    usePreferencesStore.setState({ useWesternNumerals: false });
    await act(() => i18n.changeLanguage(AppLocale.AR));
    try {
      await renderAt("2026-09-23", "14:02").rendered;

      const maghrib = cards().find((name: string) =>
        name.startsWith(i18n.t("prayerTimes.maghrib"))
      );
      expect(maghrib).toContain("السادسة و٥ دقائق مساءً");
      expect(screen.getByText("٦:٠٥")).toBeOnTheScreen();
    } finally {
      await act(() => i18n.changeLanguage(AppLocale.EN));
    }
  });

  // Asr ends at sunset, so a Maghrib before six still reads as evening.
  it("speaks a Maghrib past its day's sunset as evening, before six", async () => {
    useAppStore.setState({ locale: AppLocale.AR });
    usePreferencesStore.setState({ useWesternNumerals: false });
    await act(() => i18n.changeLanguage(AppLocale.AR));
    try {
      jest.useFakeTimers({ now: new Date(riyadhAt("12:00")) });
      usePrayerTimesStore.setState({
        yesterdayTimings: null,
        todayTimings: RIYADH_DAY,
        tomorrowTimings: null,
      });
      await renderWithTheme(<PrayerGrid onSelect={jest.fn()} />);

      const maghrib = cards().find((name: string) =>
        name.startsWith(i18n.t(`prayerTimes.${PRAYER_ID.MAGHRIB}`))
      );
      expect(maghrib).toContain("الخامسة و٤٠ دقيقة مساءً");
    } finally {
      await act(() => i18n.changeLanguage(AppLocale.EN));
    }
  });

  it("gives every control a role, a name and a 44pt target", async () => {
    await renderAt("2026-09-23", "14:02").rendered;

    expect(controlProblems()).toEqual([]);
  });

  // Today's simple style: a thin bar in the lit card, from the last prayer.
  describe("the progress bar", () => {
    const bars = () => screen.queryAllByTestId(PRAYER_GRID_PART.BAR, hidden);
    const fill = () => screen.getByTestId(PRAYER_GRID_PART.BAR_FILL, hidden);
    const litCard = (date: string, id: PrayerId) =>
      screen.getByRole("button", { name: label(date, id, true) });

    // Dhuhr 12:00 to Asr 15:20: 13:40 is half the way.
    it("fills the lit card's bar by the way from the last prayer", async () => {
      await renderAt("2026-09-23", "13:40", { progress: true }).rendered;

      expect(bars()).toHaveLength(1);
      expect(
        within(litCard("2026-09-23", PRAYER_ID.ASR)).getByTestId(PRAYER_GRID_PART.BAR, hidden)
      ).toBeTruthy();
      expect(fill()).toHaveStyle({ width: "50%" });
    });

    // Asr just came in at 15:20; Maghrib at 18:05 is 165 minutes on.
    it("runs on from a prayer just come in, in its card", async () => {
      await renderAt("2026-09-23", "15:53", { progress: true }).rendered;

      expect(bars()).toHaveLength(1);
      expect(fill()).toHaveStyle({ width: "20%" });
    });

    // Isha 19:25 to tomorrow's Fajr 04:30 is 545 minutes; 21:14 is a fifth.
    it("runs from Isha to tomorrow's Fajr once Isha is in", async () => {
      await renderAt("2026-09-23", "21:14", { progress: true }, "2026-09-24").rendered;

      expect(
        within(litCard("2026-09-24", PRAYER_ID.FAJR)).getByTestId(PRAYER_GRID_PART.BAR, hidden)
      ).toBeTruthy();
      expect(fill()).toHaveStyle({ width: "20%" });
    });

    it("draws no bar after Isha with no tomorrow stored", async () => {
      await renderAt("2026-09-23", "22:00", { progress: true }).rendered;

      expect(bars()).toHaveLength(0);
    });

    it("draws no bar unless asked", async () => {
      await renderAt("2026-09-23", "13:40").rendered;

      expect(bars()).toHaveLength(0);
    });

    // The bar is decoration: the card's own label already names the prayer.
    it("hides the bar from a screen reader, the card's label unchanged", async () => {
      await renderAt("2026-09-23", "13:40", { progress: true }).rendered;
      const bar = bars()[0];

      expect(bar.props.accessibilityElementsHidden).toBe(true);
      expect(bar.props.importantForAccessibility).toBe("no-hide-descendants");
      expect(screen.queryAllByRole("progressbar")).toHaveLength(0);
      expect(litCard("2026-09-23", PRAYER_ID.ASR)).toBeTruthy();
    });

    it("draws the track in a faint ink and the fill in the accent", async () => {
      await renderAt("2026-09-23", "13:40", { progress: true }).rendered;

      expect(styleOf(bars()[0])).toMatchObject({ backgroundColor: LIGHT.track.val });
      expect(styleOf(fill())).toMatchObject({ backgroundColor: LIGHT.accent.val });
    });

    // Laid over the card's lower edge, so the lit card matches its row.
    it("takes no room in the card", async () => {
      await renderAt("2026-09-23", "13:40", { progress: true }).rendered;

      expect(styleOf(bars()[0])).toMatchObject({
        position: "absolute",
        bottom: PRAYER_BAR_INSET,
      });
    });
  });
});
