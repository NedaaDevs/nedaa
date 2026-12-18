import type { ReactElement } from "react";
import { Text, View } from "react-native";
import { Settings } from "lucide-react-native";
import { router, Stack, Tabs, usePathname } from "expo-router";
import { fireEvent, userEvent } from "@testing-library/react-native";
import { act, renderRouter, screen, within } from "expo-router/testing-library";

import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { EXPANDED_WIDTH } from "@/constants/ExpandedWidth";
import { SCREEN_HEADER_TEST_ID, ScreenHeader } from "@/components/ui/screen-header";
import { useHoldBackTitle } from "@/components/ui/screen-header/heldTitles";
import { ScreenContent } from "@/components/ui/screen-content";
import { SkyScrollView } from "@/components/ui/sky-background";
import { AppDirection, AppLocale } from "@/enums/app";
import i18n from "@/localization/i18n";
import { normalizeRoutePath } from "@/test-helpers/routeTree";
import { ThemeProvider } from "@/test-helpers/theme";
import { NEDAA_LIGHT } from "@/constants/Palette";
import { ROLE_RATIO } from "@/components/ui/text/sizing";
import { lineRatioOf, styleOf } from "@/test-helpers/text";
import { getTokenValue } from "tamagui";
import { PHONE, WINDOW_ROWS, cappedSpan, setWindow } from "@/test-helpers/window";
import { YOGA_ERRATA, layOutHost } from "@/test-helpers/yogaPlacement";
import { useAppStore } from "@/stores/app";
import { usePreferencesStore } from "@/stores/preferences";
import { countText } from "@/utils/digits";

import { WINDOW_CONTROL_PROBE_ID } from "@/test-helpers/windowControlProbe";

jest.mock("@/components/ui/top-chrome/window-control-probe", () =>
  jest.requireActual("@/test-helpers/windowControlProbe")
);

const TITLE = "Alarm settings";
const SUBTITLE = "Sounds, challenges and snooze";
/** A screen no back control can name. */
const UNNAMED_ROUTE = "settings/alarm-debug";
const UMRAH_LAYOUT = "umrah/_layout";
const UMRAH_PREPARE_LAYOUT = "umrah/prepare/_layout";

const Pathname = () => <Text testID="pathname">{usePathname()}</Text>;

/** A screen named by the person, as a collection is. */
const HELD_TITLE = "After prayer";
const NamedByPerson = () => {
  useHoldBackTitle(HELD_TITLE);
  return null;
};

const HeaderlessStack = () => <Stack screenOptions={{ headerShown: false }} />;

/** The app's navigator shape: a root stack over tabs and nested stacks. */
const renderApp = async (header: ReactElement, initialUrl = "/", isRTL = false) =>
  renderRouter(
    {
      _layout: () => (
        <>
          <HeaderlessStack />
          <Pathname />
        </>
      ),
      "(tabs)/_layout": () => <Tabs screenOptions={{ headerShown: false }} />,
      [BACK_DESTINATION.HOME.route]: () => null,
      [BACK_DESTINATION.TOOLS.route]: () => null,
      [BACK_DESTINATION.SETTINGS.route]: () => null,
      [BACK_DESTINATION.QURAN.route]: () => null,
      [BACK_DESTINATION.SETTINGS_ALARM.route]: () => header,
      [UNNAMED_ROUTE]: () => null,
      [BACK_DESTINATION.ATHKAR_COLLECTION.route]: NamedByPerson,
      [UMRAH_LAYOUT]: HeaderlessStack,
      [BACK_DESTINATION.UMRAH.route]: () => header,
      [UMRAH_PREPARE_LAYOUT]: HeaderlessStack,
      [BACK_DESTINATION.UMRAH_PREPARE.route]: () => header,
      [BACK_DESTINATION.UMRAH_IHRAM.route]: () => header,
    },
    {
      initialUrl,
      wrapper: ({ children }) => <ThemeProvider isRTL={isRTL}>{children}</ThemeProvider>,
    }
  );

const go = (path: string) => act(() => router.push(path as never));

// userEvent drives the host view's responder, as a finger does.
const press = (name: string) => userEvent.setup().press(screen.getByRole("button", { name }));

const pathname = () => screen.getByTestId("pathname");

const backTo = (destination: keyof typeof BACK_DESTINATION) =>
  i18n.t("a11y.backTo", { screen: i18n.t(BACK_DESTINATION[destination].title) });

beforeEach(() => {
  useAppStore.setState({ locale: AppLocale.EN });
  usePreferencesStore.setState({ useWesternNumerals: true });
  return setWindow(PHONE);
});

describe("ScreenHeader", () => {
  it("announces the title as a header", async () => {
    await renderApp(<ScreenHeader title={TITLE} />, BACK_DESTINATION.SETTINGS_ALARM.href);

    expect(screen.getByRole("header", { name: TITLE })).toBeOnTheScreen();
  });

  describe("back", () => {
    it("names the tab it returns to", async () => {
      await renderApp(<ScreenHeader title={TITLE} back />);
      await go(BACK_DESTINATION.TOOLS.href);
      await go(BACK_DESTINATION.SETTINGS_ALARM.href);

      expect(screen.getByRole("button", { name: backTo("TOOLS") })).toBeOnTheScreen();
    });

    // The helper builds labels through i18n; one literal pins the English wording itself.
    it("says 'Back to More' in English", async () => {
      await act(() => i18n.changeLanguage(AppLocale.EN));
      await renderApp(<ScreenHeader title={TITLE} back />);
      await go(BACK_DESTINATION.TOOLS.href);
      await go(BACK_DESTINATION.SETTINGS_ALARM.href);

      expect(screen.getByRole("button", { name: "Back to More" })).toBeOnTheScreen();
    });

    it("names a different parent when reached from it", async () => {
      await renderApp(<ScreenHeader title={TITLE} back />);
      await go(BACK_DESTINATION.SETTINGS.href);
      await go(BACK_DESTINATION.SETTINGS_ALARM.href);

      expect(screen.getByRole("button", { name: backTo("SETTINGS") })).toBeOnTheScreen();
    });

    // The What's New sheet can push a header screen over any tab, the Quran tab included.
    it("names the Quran tab", async () => {
      await renderApp(<ScreenHeader title={TITLE} back />);
      await go(BACK_DESTINATION.QURAN.href);
      await go(BACK_DESTINATION.SETTINGS_ALARM.href);

      expect(screen.getByRole("button", { name: backTo("QURAN") })).toBeOnTheScreen();
    });

    // The label and the press must agree, or the control lies about where it goes.
    it("lands where it says", async () => {
      await renderApp(<ScreenHeader title={TITLE} back />);
      await go(BACK_DESTINATION.TOOLS.href);
      await go(BACK_DESTINATION.SETTINGS_ALARM.href);

      await press(backTo("TOOLS"));

      expect(pathname()).toHaveTextContent(normalizeRoutePath(BACK_DESTINATION.TOOLS.href));
    });

    it("falls back to its parent when opened cold", async () => {
      await renderApp(
        <ScreenHeader title={TITLE} back={{ fallback: BACK_DESTINATION.SETTINGS }} />,
        BACK_DESTINATION.SETTINGS_ALARM.href
      );

      await press(backTo("SETTINGS"));

      expect(pathname()).toHaveTextContent(normalizeRoutePath(BACK_DESTINATION.SETTINGS.href));
    });

    // A fallback is for a cold open only; with a screen behind, back still pops to it.
    it("pops rather than falls back when a screen is behind", async () => {
      await renderApp(
        <ScreenHeader title={TITLE} back={{ fallback: BACK_DESTINATION.SETTINGS }} />
      );
      await go(BACK_DESTINATION.TOOLS.href);
      await go(BACK_DESTINATION.SETTINGS_ALARM.href);

      await press(backTo("TOOLS"));

      expect(pathname()).toHaveTextContent(normalizeRoutePath(BACK_DESTINATION.TOOLS.href));
    });

    it("goes to a fixed screen whatever is behind", async () => {
      await renderApp(<ScreenHeader title={TITLE} back={{ to: BACK_DESTINATION.TOOLS }} />);
      await go(BACK_DESTINATION.SETTINGS.href);
      await go(BACK_DESTINATION.SETTINGS_ALARM.href);

      await press(backTo("TOOLS"));

      expect(pathname()).toHaveTextContent(normalizeRoutePath(BACK_DESTINATION.TOOLS.href));
    });

    // The custom-athkar editor's own back, opened from a collection.
    it("names a screen behind by the title it holds", async () => {
      await renderApp(<ScreenHeader title={TITLE} back={{ fallback: BACK_DESTINATION.ATHKAR }} />);
      await go(BACK_DESTINATION.ATHKAR_COLLECTION.href);
      await go(BACK_DESTINATION.SETTINGS_ALARM.href);

      const name = i18n.t("a11y.backTo", { screen: HELD_TITLE });
      expect(screen.getByRole("button", { name })).toBeOnTheScreen();
    });

    it("names the fallback, not a held title, when nothing is behind", async () => {
      await renderApp(
        <ScreenHeader title={TITLE} back={{ fallback: BACK_DESTINATION.ATHKAR }} />,
        BACK_DESTINATION.SETTINGS_ALARM.href
      );

      expect(screen.getByRole("button", { name: backTo("ATHKAR") })).toBeOnTheScreen();
    });

    it("says only 'back' when the destination has no name", async () => {
      await renderApp(<ScreenHeader title={TITLE} back />);
      await go(`/${UNNAMED_ROUTE}`);
      await go(BACK_DESTINATION.SETTINGS_ALARM.href);

      expect(screen.getByRole("button", { name: i18n.t("a11y.back") })).toBeOnTheScreen();
    });

    it("hides when there is nowhere to go", async () => {
      await renderApp(<ScreenHeader title={TITLE} back />, BACK_DESTINATION.SETTINGS_ALARM.href);

      expect(screen.queryByRole("button")).toBeNull();
    });

    it("holds the touch floor", async () => {
      await renderApp(
        <ScreenHeader title={TITLE} back={{ fallback: BACK_DESTINATION.SETTINGS }} />,
        BACK_DESTINATION.SETTINGS_ALARM.href
      );

      expect(screen.getByRole("button", { name: backTo("SETTINGS") })).toHaveStyle({
        minHeight: 44,
        minWidth: 44,
      });
    });

    it("names its parent again when pushed a second time", async () => {
      await renderApp(<ScreenHeader title={TITLE} back />);
      await go(BACK_DESTINATION.SETTINGS.href);
      await go(BACK_DESTINATION.SETTINGS_ALARM.href);
      await act(() => router.back());
      await go(BACK_DESTINATION.SETTINGS_ALARM.href);

      expect(screen.getByRole("button", { name: backTo("SETTINGS") })).toBeOnTheScreen();
    });
  });

  describe("back the screen handles", () => {
    const PLACE = "My Athkar";
    const backToPlace = () => i18n.t("a11y.backTo", { screen: PLACE });

    it.each(["stacked", "bar"] as const)("names its place in the %s header", async (variant) => {
      const onPress = jest.fn();
      await renderApp(
        <ScreenHeader title={TITLE} variant={variant} back={{ onPress, name: PLACE }} />,
        BACK_DESTINATION.SETTINGS_ALARM.href
      );

      expect(screen.getByRole("button", { name: backToPlace() })).toBeOnTheScreen();
    });

    it("calls the screen and leaves the route alone", async () => {
      const onPress = jest.fn();
      await renderApp(<ScreenHeader title={TITLE} back={{ onPress, name: PLACE }} />);
      await go(BACK_DESTINATION.SETTINGS_ALARM.href);

      await press(backToPlace());

      expect(onPress).toHaveBeenCalledTimes(1);
      expect(pathname()).toHaveTextContent(BACK_DESTINATION.SETTINGS_ALARM.href);
    });
  });

  describe("back in nested stacks", () => {
    it("names the tab a new stack opened over", async () => {
      await renderApp(<ScreenHeader title={TITLE} back />);
      await go(BACK_DESTINATION.TOOLS.href);
      await go(BACK_DESTINATION.UMRAH.href);

      expect(screen.getByRole("button", { name: backTo("TOOLS") })).toBeOnTheScreen();
    });

    it("names the screen under a stack opened inside another", async () => {
      await renderApp(<ScreenHeader title={TITLE} back />);
      await go(BACK_DESTINATION.TOOLS.href);
      await go(BACK_DESTINATION.UMRAH.href);
      await go(BACK_DESTINATION.UMRAH_PREPARE.href);

      expect(screen.getByRole("button", { name: backTo("UMRAH") })).toBeOnTheScreen();
    });

    it("names the screen below it in the same nested stack", async () => {
      await renderApp(<ScreenHeader title={TITLE} back />);
      await go(BACK_DESTINATION.TOOLS.href);
      await go(BACK_DESTINATION.UMRAH.href);
      await go(BACK_DESTINATION.UMRAH_PREPARE.href);
      await go(BACK_DESTINATION.UMRAH_IHRAM.href);

      expect(screen.getByRole("button", { name: backTo("UMRAH_PREPARE") })).toBeOnTheScreen();
    });

    it("names the screen behind again once back on it", async () => {
      await renderApp(<ScreenHeader title={TITLE} back />);
      await go(BACK_DESTINATION.TOOLS.href);
      await go(BACK_DESTINATION.UMRAH.href);
      await go(BACK_DESTINATION.UMRAH_PREPARE.href);
      await go(BACK_DESTINATION.UMRAH_IHRAM.href);

      await press(backTo("UMRAH_PREPARE"));

      expect(pathname()).toHaveTextContent(normalizeRoutePath(BACK_DESTINATION.UMRAH_PREPARE.href));
      expect(screen.getByRole("button", { name: backTo("UMRAH") })).toBeOnTheScreen();
    });

    it("hides when a deep link opens the nested stack cold", async () => {
      await renderApp(<ScreenHeader title={TITLE} back />, BACK_DESTINATION.UMRAH_IHRAM.href);

      expect(screen.queryByRole("button")).toBeNull();
    });
  });

  describe("actions", () => {
    const LABELS = ["Open alarm settings", "Saved and recent", "Downloads"] as const;
    const HINT = "Opens a sheet";
    const BADGE = 3;
    const actionsOf = (count: number, onPress: () => void = () => {}) =>
      LABELS.slice(0, count).map((label) => ({ icon: Settings, label, hint: HINT, onPress }));
    const COUNTS = [1, 2, 3] as const;
    const VARIANTS = ["stacked", "bar"] as const;
    const DIRECTIONS = [AppDirection.LTR, AppDirection.RTL] as const;
    const CASES = VARIANTS.flatMap((variant) =>
      COUNTS.flatMap((count) => DIRECTIONS.map((direction) => ({ variant, count, direction })))
    );

    const renderActions = (
      variant: (typeof VARIANTS)[number],
      count: number,
      direction: AppDirection,
      onPress?: () => void
    ) =>
      renderApp(
        <ScreenHeader
          title={TITLE}
          variant={variant}
          back={{ fallback: BACK_DESTINATION.SETTINGS }}
          actions={actionsOf(count, onPress)}
        />,
        BACK_DESTINATION.SETTINGS_ALARM.href,
        direction === AppDirection.RTL
      );

    // A long back name at a large text size gives way; the actions keep their size.
    it("lets the back name shrink to one line, never the actions", async () => {
      await renderActions("stacked", 2, AppDirection.LTR);

      expect(screen.getByRole("button", { name: backTo("SETTINGS") })).toHaveStyle({
        flexShrink: 1,
      });
      expect(screen.getByText(i18n.t(BACK_DESTINATION.SETTINGS.title))).toHaveProp(
        "numberOfLines",
        1
      );
      expect(screen.getByTestId(SCREEN_HEADER_TEST_ID.ACTIONS)).toHaveStyle({ flexShrink: 0 });
    });

    it("draws each as a button with its label and hint that fires", async () => {
      const onPress = jest.fn();
      await renderActions("stacked", LABELS.length, AppDirection.LTR, onPress);

      for (const label of LABELS) {
        const button = screen.getByRole("button", { name: label });
        expect(button).toHaveProp("accessibilityHint", HINT);
        expect(button).toHaveStyle({ minHeight: 44, minWidth: 44 });
        await press(label);
      }

      expect(onPress).toHaveBeenCalledTimes(LABELS.length);
    });

    // Stacked sets the controls on one row above the title; the bar puts the title between them.
    it.each(CASES)(
      "$variant with $count reads in order ($direction)",
      async ({ variant, count, direction }) => {
        await renderActions(variant, count, direction);
        const labels = LABELS.slice(0, count);
        const order =
          variant === "stacked"
            ? [backTo("SETTINGS"), ...labels, TITLE]
            : [backTo("SETTINGS"), TITLE, ...labels];

        const names = screen
          .getAllByRole(/button|header/)
          .map((node) => node.props.accessibilityLabel ?? node.props.children);

        expect(names).toEqual(order);
      }
    );

    const clearance = 96;
    const windowWidths = [408, PHONE.width, EXPANDED_WIDTH.COLUMN];
    const EDGES = [
      { left: clearance, right: 0 },
      { left: 0, right: clearance },
      { left: 0, right: 0 },
    ];
    const AVOIDANCE_CASES = VARIANTS.flatMap((variant) =>
      DIRECTIONS.flatMap((direction) =>
        windowWidths.flatMap((windowWidth) =>
          EDGES.map((edges) => ({ variant, direction, windowWidth, ...edges }))
        )
      )
    );

    it.each(AVOIDANCE_CASES)(
      "$variant clears physical edges ($windowWidth pt, $direction, left $left, right $right)",
      async ({ variant, direction, windowWidth, left, right }) => {
        const onPress = jest.fn();
        await renderApp(
          <ScreenHeader
            title={TITLE}
            variant={variant}
            back={{ onPress, name: TITLE }}
            actions={variant === "bar" ? actionsOf(1) : undefined}
          />,
          BACK_DESTINATION.SETTINGS_ALARM.href,
          direction === AppDirection.RTL
        );
        const probe = screen.getByTestId(WINDOW_CONTROL_PROBE_ID);
        const backName = i18n.t("a11y.backTo", { screen: TITLE });
        const controls = screen.getAllByRole("button");
        const layout = () =>
          layOutHost(screen.container, {
            width: windowWidth,
            direction,
            errata: YOGA_ERRATA.REACT_NATIVE,
          });
        const baseline = await layout();
        const probeSpan = baseline.span(probe);
        const row = probe.parent!;
        const before = baseline.content(row);
        await fireEvent(probe, "clearanceChange", { nativeEvent: { left, right } });

        const placed = await layout();
        const room = placed.content(row);
        const minX = probeSpan.left + left;
        const maxX = probeSpan.left + probeSpan.width - right;
        expect(room.left).toBeGreaterThanOrEqual(minX);
        expect(room.left + room.width).toBeLessThanOrEqual(maxX);
        for (const control of controls) {
          const target = placed.span(control);
          expect(target.width).toBeGreaterThanOrEqual(44);
          expect(target.left).toBeGreaterThanOrEqual(minX);
          expect(target.left + target.width).toBeLessThanOrEqual(maxX);
          expect(control).toHaveStyle({ minHeight: 44 });
        }
        if (variant === "bar") {
          const title = placed.span(screen.getByRole("header", { name: TITLE }));
          expect(title.left + title.width / 2).toBe(windowWidth / 2);
        }

        await fireEvent(probe, "clearanceChange", { nativeEvent: { left: 0, right: 0 } });
        expect((await layout()).content(row)).toEqual(before);
        await press(backName);
        expect(onPress).toHaveBeenCalledTimes(1);
      }
    );

    // Equal sides keep the title in the centre whatever the count.
    it.each(COUNTS)("bar gives both sides the width of %s targets", async (count) => {
      await renderActions("bar", count, AppDirection.LTR);
      const title = screen.getByRole("header", { name: TITLE });
      const [start, , end] = title.parent!.children as (typeof title)[];
      const width = count * getTokenValue("$target", "size");

      expect(styleOf(start)).toMatchObject({ width });
      expect(styleOf(end)).toMatchObject({ width });
    });

    it("shows a text action's name and count, and speaks the label", async () => {
      await renderApp(
        <ScreenHeader
          title={TITLE}
          actions={[
            {
              icon: Settings,
              label: `${LABELS[2]}, ${BADGE}`,
              hint: HINT,
              text: LABELS[2],
              count: BADGE,
              onPress: () => {},
            },
          ]}
        />,
        BACK_DESTINATION.SETTINGS_ALARM.href
      );
      const button = screen.getByRole("button", { name: `${LABELS[2]}, ${BADGE}` });

      expect(within(button).getByText(LABELS[2])).toBeOnTheScreen();
      expect(within(button).getByText(String(BADGE))).toBeOnTheScreen();
    });

    it.each([true, false])(
      "writes the count in the reader's digits (Western numerals %s)",
      async (western) => {
        useAppStore.setState({ locale: AppLocale.AR });
        usePreferencesStore.setState({ useWesternNumerals: western });
        await renderApp(
          <ScreenHeader
            title={TITLE}
            actions={[
              {
                icon: Settings,
                label: LABELS[2],
                hint: HINT,
                text: LABELS[2],
                count: BADGE,
                onPress: () => {},
              },
            ]}
          />,
          BACK_DESTINATION.SETTINGS_ALARM.href
        );
        const button = screen.getByRole("button", { name: LABELS[2] });

        expect(within(button).getByText(countText(BADGE, AppLocale.AR, western))).toBeOnTheScreen();
      }
    );

    it("draws no count when there is none", async () => {
      await renderApp(
        <ScreenHeader
          title={TITLE}
          actions={[
            { icon: Settings, label: LABELS[2], hint: HINT, text: LABELS[2], onPress: () => {} },
          ]}
        />,
        BACK_DESTINATION.SETTINGS_ALARM.href
      );

      expect(within(screen.getByRole("button", { name: LABELS[2] })).queryByText(/\d/)).toBeNull();
    });
  });

  describe("stacked", () => {
    it("shows the destination's name beside the chevron", async () => {
      await renderApp(<ScreenHeader title={TITLE} back />);
      await go(BACK_DESTINATION.TOOLS.href);
      await go(BACK_DESTINATION.SETTINGS_ALARM.href);

      expect(
        within(screen.getByRole("button", { name: backTo("TOOLS") })).getByText(
          i18n.t(BACK_DESTINATION.TOOLS.title)
        )
      ).toBeOnTheScreen();
    });

    it("shows only the chevron when the destination has no name", async () => {
      await renderApp(<ScreenHeader title={TITLE} back />);
      await go(`/${UNNAMED_ROUTE}`);
      await go(BACK_DESTINATION.SETTINGS_ALARM.href);

      expect(
        within(screen.getByRole("button", { name: i18n.t("a11y.back") })).queryByText(/./)
      ).toBeNull();
    });

    it("sets the subtitle after the title", async () => {
      await renderApp(
        <ScreenHeader title={TITLE} subtitle={SUBTITLE} />,
        BACK_DESTINATION.SETTINGS_ALARM.href
      );

      const texts = screen.getAllByText(new RegExp(`^(${TITLE}|${SUBTITLE})$`));

      expect(texts.map((node) => node.props.children)).toEqual([TITLE, SUBTITLE]);
    });
  });

  describe("bar", () => {
    it("names the destination only to the screen reader", async () => {
      await renderApp(<ScreenHeader title={TITLE} variant="bar" back />);
      await go(BACK_DESTINATION.TOOLS.href);
      await go(BACK_DESTINATION.SETTINGS_ALARM.href);

      expect(
        within(screen.getByRole("button", { name: backTo("TOOLS") })).queryByText(/./)
      ).toBeNull();
    });
  });

  describe("look", () => {
    it("sets the stacked title at 30 on the title line box", async () => {
      await renderApp(<ScreenHeader title={TITLE} />, BACK_DESTINATION.SETTINGS_ALARM.href);
      const title = screen.getByRole("header", { name: TITLE });

      expect(title).toHaveStyle({ fontSize: 30 });
      expect(lineRatioOf(title)).toBeCloseTo(ROLE_RATIO.title, 1);
    });

    // The header sits on the sky; the sky's muted ink holds AA on every phase.
    it("draws the subtitle in the sky's muted ink", async () => {
      await renderApp(
        <ScreenHeader title={TITLE} subtitle={SUBTITLE} />,
        BACK_DESTINATION.SETTINGS_ALARM.href
      );

      expect(screen.getByText(SUBTITLE)).toHaveStyle({ color: NEDAA_LIGHT.mutedSky.hex });
    });

    it("draws the back control in the accent, its name at 15", async () => {
      await renderApp(<ScreenHeader title={TITLE} back />);
      await go(BACK_DESTINATION.TOOLS.href);
      await go(BACK_DESTINATION.SETTINGS_ALARM.href);
      const name = within(screen.getByRole("button", { name: backTo("TOOLS") })).getByText(
        i18n.t(BACK_DESTINATION.TOOLS.title)
      );

      expect(name).toHaveStyle({ color: NEDAA_LIGHT.accentText.hex, fontSize: 15 });
    });

    // The chevron's own side bearing sits outside the text column.
    it("pulls the back control to the start edge", async () => {
      await renderApp(<ScreenHeader title={TITLE} back />);
      await go(BACK_DESTINATION.TOOLS.href);
      await go(BACK_DESTINATION.SETTINGS_ALARM.href);

      expect(styleOf(screen.getByRole("button", { name: backTo("TOOLS") }))).toMatchObject({
        marginStart: -6,
        gap: 2,
      });
    });

    it("spaces the stacked header 4 above, 14 below and 2 between", async () => {
      await renderApp(
        <ScreenHeader title={TITLE} subtitle={SUBTITLE} />,
        BACK_DESTINATION.SETTINGS_ALARM.href
      );
      const stack = screen.getByRole("header", { name: TITLE }).parent;

      expect(stack && styleOf(stack)).toMatchObject({ paddingTop: 4, paddingBottom: 14, gap: 2 });
    });
  });

  describe("gutter", () => {
    const CONTENT = "screen-content";
    const edges = (style: object) => {
      const { paddingLeft, paddingRight } = style as Record<string, unknown>;
      return { paddingLeft, paddingRight };
    };
    const headerEdges = () => {
      const stack = screen.getByRole("header", { name: TITLE }).parent;
      return stack ? edges(styleOf(stack)) : undefined;
    };

    // The header and the column under it start at one edge.
    it("keeps one edge with its content on a sky screen", async () => {
      await renderApp(
        <SkyScrollView>
          <ScreenHeader title={TITLE} />
          <ScreenContent testID={CONTENT} />
        </SkyScrollView>,
        BACK_DESTINATION.SETTINGS_ALARM.href
      );
      const screenGutter = getTokenValue("$screen", "space");

      expect(headerEdges()).toEqual({ paddingLeft: screenGutter, paddingRight: screenGutter });
      expect(edges(styleOf(screen.getByTestId(CONTENT)))).toEqual(headerEdges());
    });

    it("keeps the group gutter on a screen off the sky", async () => {
      await renderApp(<ScreenHeader title={TITLE} />, BACK_DESTINATION.SETTINGS_ALARM.href);
      const group = getTokenValue("$group", "space");

      expect(headerEdges()).toEqual({ paddingLeft: group, paddingRight: group });
    });
  });

  describe("on every window", () => {
    const ROOT = "screen";
    const CONTENT = "screen-content";
    const ROWS = WINDOW_ROWS.flatMap((window) =>
      [AppDirection.LTR, AppDirection.RTL].map((direction) => ({ ...window, direction }))
    );

    const spans = async (
      ui: ReactElement,
      window: { width: number; height: number },
      direction: AppDirection
    ) => {
      await setWindow(window);
      await renderApp(
        <View testID={ROOT}>{ui}</View>,
        BACK_DESTINATION.SETTINGS_ALARM.href,
        direction === AppDirection.RTL
      );
      const layout = await layOutHost(screen.getByTestId(ROOT), {
        width: window.width,
        direction,
        errata: YOGA_ERRATA.REACT_NATIVE,
      });
      const stack = screen.getByRole("header", { name: TITLE }).parent!;
      const content = screen.queryByTestId(CONTENT);
      return { header: layout.span(stack), content: content && layout.span(content) };
    };

    it.each(ROWS)(
      "$name $orientation ($width x $height), $direction: spans the column on the sky",
      async ({ direction, ...window }) => {
        const { header, content } = await spans(
          <SkyScrollView>
            <ScreenHeader title={TITLE} />
            <ScreenContent testID={CONTENT} />
          </SkyScrollView>,
          window,
          direction
        );

        expect(header).toEqual(cappedSpan(window, EXPANDED_WIDTH.COLUMN));
        expect(content).toEqual(header);
      }
    );

    it.each(ROWS)(
      "$name $orientation, $direction: spans the window over a full-width screen",
      async ({ direction, ...window }) => {
        const { header, content } = await spans(
          <SkyScrollView>
            <ScreenHeader title={TITLE} column={false} />
            <ScreenContent testID={CONTENT} fullWidth />
          </SkyScrollView>,
          window,
          direction
        );

        expect(header).toEqual({ left: 0, width: window.width });
        expect(content).toEqual(header);
      }
    );

    it.each(ROWS)(
      "$name $orientation, $direction: heads a column off the sky when asked",
      async ({ direction, ...window }) => {
        const { header, content } = await spans(
          <>
            <ScreenHeader title={TITLE} column />
            <ScreenContent testID={CONTENT} />
          </>,
          window,
          direction
        );

        expect(header).toEqual(cappedSpan(window, EXPANDED_WIDTH.COLUMN));
        expect(content).toEqual(header);
      }
    );

    // Off the sky the screen pads its own content across the window.
    it.each(ROWS)(
      "$name $orientation, $direction: spans the window off the sky",
      async ({ direction, ...window }) => {
        const { header } = await spans(<ScreenHeader title={TITLE} />, window, direction);

        expect(header).toEqual({ left: 0, width: window.width });
      }
    );
  });
});
