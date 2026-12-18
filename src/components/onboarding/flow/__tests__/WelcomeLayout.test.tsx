import { createRef, useState, type ReactNode } from "react";
import { TextInput, View } from "react-native";
import { screen, userEvent, within } from "@testing-library/react-native";

import { WelcomeLayout } from "@/components/onboarding/flow/WelcomeLayout";
import { PANE_PART } from "@/components/ui/pane-pair";
import { SkyOccluder, SkyScrollView } from "@/components/ui/sky-background";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { ONBOARDING_MARK, ONBOARDING_PART } from "@/constants/Onboarding";
import { PANES } from "@/constants/Panes";
import { AppDirection, TextSize } from "@/enums/app";
import { TEXT_SIZE_MULTIPLIERS } from "@/constants/TextSize";
import { usePreferencesStore } from "@/stores/preferences";
import type { HostElement } from "@/test-helpers/text";
import { renderWithTheme } from "@/test-helpers/theme";
import { PHONE, WINDOWS, WINDOW_ROWS, setWindow } from "@/test-helpers/window";
import { YOGA_ERRATA, layOutHost, layOutHostRows } from "@/test-helpers/yogaPlacement";
import { paneLayout } from "@/utils/paneLayout";

jest.mock("react-native-safe-area-context", () =>
  jest.requireActual("@/test-helpers/safeAreaMock")
);

const TITLE = "Welcome to Nedaa";
const BODY = "Prayer times, Athkar and the Quran";
const TEST_ID = { ROOT: "root", WAYS_ON: "ways-on", FIELD: "field" } as const;
const DIRECTIONS = [AppDirection.LTR, AppDirection.RTL];
const noop = () => {};

type Window = { width: number; height: number };

/** The welcome page as it shipped: what a phone must keep drawing. */
const ShippedWelcomeLayout = ({ children }: { children: ReactNode }) => (
  <SkyScrollView
    contentContainerStyle={{ flexGrow: 1, justifyContent: "center" }}
    showsVerticalScrollIndicator={false}>
    <VStack alignItems="center" paddingHorizontal="$8" paddingVertical="$6" gap="$5">
      <View
        testID={ONBOARDING_PART.MARK}
        style={{ width: ONBOARDING_MARK.size, height: ONBOARDING_MARK.size }}
      />
      <SkyOccluder>
        <VStack alignItems="center" gap="$2">
          <View accessible accessibilityRole="header">
            <Text size="3xl" bold typography="display" color="$fg" textAlign="center">
              {TITLE}
            </Text>
          </View>
          <Text size="lg" typography="body" color="$mutedSky" textAlign="center">
            {BODY}
          </Text>
        </VStack>
      </SkyOccluder>
      {children}
    </VStack>
  </SkyScrollView>
);

/** Keeps what was typed while it stays the same instance. */
const Field = () => {
  const [value, setValue] = useState("");
  return <TextInput testID={TEST_ID.FIELD} value={value} onChangeText={setValue} />;
};

const WaysOn = ({ typed = false }: { typed?: boolean }) => (
  <View testID={TEST_ID.WAYS_ON} style={{ height: 120, width: 240 }}>
    {typed ? <Field /> : null}
  </View>
);

/** The page in a frame as tall as the window. */
const draw = async (page: ReactNode, window: Window, direction: AppDirection) => {
  await setWindow(window);
  return renderWithTheme(
    <View testID={TEST_ID.ROOT} style={{ height: window.height }}>
      {page}
    </View>,
    { isRTL: direction === AppDirection.RTL }
  );
};

const current = (typed = false) => (
  <WelcomeLayout headingRef={createRef()} onHeadingLayout={noop} title={TITLE} body={BODY}>
    <WaysOn typed={typed} />
  </WelcomeLayout>
);

/** Where the picture, the heading, the line and the ways on land. */
const placesOf = async (window: Window, direction: AppDirection) => {
  const root = screen.getByTestId(TEST_ID.ROOT);
  const layout = { width: window.width, direction, errata: YOGA_ERRATA.REACT_NATIVE };
  const spans = await layOutHost(root, layout);
  const rows = await layOutHostRows(root, layout);
  const views: Record<string, HostElement> = {
    picture: screen.getByTestId(ONBOARDING_PART.MARK),
    heading: screen.getByRole("header"),
    title: screen.getByText(TITLE),
    body: screen.getByText(BODY),
    waysOn: screen.getByTestId(TEST_ID.WAYS_ON),
  };
  return Object.fromEntries(
    Object.entries(views).map(([name, view]) => [name, { ...spans.span(view), ...rows(view) }])
  );
};

const textScale = () => TEXT_SIZE_MULTIPLIERS[usePreferencesStore.getState().textSize];
const panesOn = (window: Window) =>
  paneLayout({ width: window.width, insets: { left: 0, right: 0 }, textScale: textScale() }).panes;

afterEach(async () => {
  usePreferencesStore.setState({ textSize: TextSize.DEFAULT });
  await setWindow(PHONE);
});

const ONE_PANE = WINDOW_ROWS.filter((window) => panesOn(window) === PANES.ONE);
const TWO_PANES = WINDOW_ROWS.filter((window) => panesOn(window) === PANES.TWO);

describe("where one pane fits", () => {
  const ROWS = ONE_PANE.flatMap((window) =>
    DIRECTIONS.map((direction) => ({ ...window, direction }))
  );

  // Every phone window is here, so a phone draws what it drew before panes.
  it.each(ROWS)(
    "$name $orientation, $direction, draws as it shipped",
    async ({ width, height, direction }) => {
      const window = { width, height };
      await draw(
        <ShippedWelcomeLayout>
          <WaysOn />
        </ShippedWelcomeLayout>,
        window,
        direction
      );
      const shipped = await placesOf(window, direction);
      await screen.unmount();

      await draw(current(), window, direction);

      expect(await placesOf(window, direction)).toEqual(shipped);
      expect(screen.queryByTestId(PANE_PART.END)).toBeOnTheScreen();
      expect(
        within(screen.getByTestId(PANE_PART.START)).getByTestId(ONBOARDING_PART.MARK)
      ).toBeTruthy();
    }
  );

  it("covers every phone window", () => {
    const names = new Set(ONE_PANE.map(({ name }) => name));
    ["phone", "phoneLarge", "phoneSmallDisplay", "duoOuter", "duoInner"].forEach((name) =>
      expect(names).toContain(name)
    );
  });
});

describe("where two panes fit", () => {
  const ROWS = TWO_PANES.flatMap((window) =>
    DIRECTIONS.map((direction) => ({ ...window, direction }))
  );

  it.each(ROWS)(
    "$name $orientation, $direction: the picture on the reading start, the question beside it",
    async ({ width, height, direction }) => {
      const window = { width, height };
      await draw(current(), window, direction);

      const start = screen.getByTestId(PANE_PART.START);
      const end = screen.getByTestId(PANE_PART.END);
      expect(within(start).getByTestId(ONBOARDING_PART.MARK)).toBeTruthy();
      expect(within(end).getByRole("header")).toBeTruthy();
      expect(within(end).getByText(BODY)).toBeTruthy();
      expect(within(end).getByTestId(TEST_ID.WAYS_ON)).toBeTruthy();

      const places = await placesOf(window, direction);
      const ltr = direction === AppDirection.LTR;
      // Arabic reads from the right, so the picture sits on the right there.
      const pictureFirst = places.picture.left < places.heading.left;
      expect(pictureFirst).toBe(ltr);
      // The ways on stay inside the window, under the question.
      expect(places.waysOn.top).toBeGreaterThan(places.body.top);
      expect(places.waysOn.top + places.waysOn.height).toBeLessThanOrEqual(height);
    }
  );

  it("covers the turned Duo, the turned iPad and a short wide window", () => {
    const shapes = TWO_PANES.map(({ name, orientation }) => `${name} ${orientation}`);
    expect(shapes).toEqual(
      expect.arrayContaining(["duoInner turned", "ipad11 turned", "freeForm upright"])
    );
  });
});

describe("at the largest text", () => {
  beforeEach(() => usePreferencesStore.setState({ textSize: TextSize.MAX }));

  // Larger text needs wider panes, so a turned Duo keeps one page.
  it.each(DIRECTIONS)("a turned Duo draws one page as it shipped, %s", async (direction) => {
    const window = { width: WINDOWS.duoInner.height, height: WINDOWS.duoInner.width };
    expect(panesOn(window)).toBe(PANES.ONE);
    await draw(
      <ShippedWelcomeLayout>
        <WaysOn />
      </ShippedWelcomeLayout>,
      window,
      direction
    );
    const shipped = await placesOf(window, direction);
    await screen.unmount();

    await draw(current(), window, direction);
    const places = await placesOf(window, direction);

    expect(places).toEqual(shipped);
    expect(places.waysOn.top + places.waysOn.height).toBeLessThanOrEqual(window.height);
  });

  it.each(DIRECTIONS)("a turned iPad keeps two panes and the ways on, %s", async (direction) => {
    const window = { width: WINDOWS.ipad13.height, height: WINDOWS.ipad13.width };
    expect(panesOn(window)).toBe(PANES.TWO);
    await draw(current(), window, direction);
    const places = await placesOf(window, direction);

    expect(within(screen.getByTestId(PANE_PART.END)).getByTestId(TEST_ID.WAYS_ON)).toBeTruthy();
    expect(places.waysOn.top + places.waysOn.height).toBeLessThanOrEqual(window.height);
  });
});

describe("through a fold and a turn", () => {
  it("keeps the same ways on, and what was typed in them", async () => {
    const user = userEvent.setup();
    await draw(current(true), WINDOWS.duoInner, AppDirection.LTR);
    await user.type(screen.getByTestId(TEST_ID.FIELD), "kept");

    const turned = { width: WINDOWS.duoInner.height, height: WINDOWS.duoInner.width };
    await setWindow(turned);
    expect(screen.getByTestId(PANE_PART.END)).toBeOnTheScreen();
    expect(within(screen.getByTestId(PANE_PART.END)).getByTestId(TEST_ID.FIELD)).toHaveProp(
      "value",
      "kept"
    );

    await setWindow(WINDOWS.duoOuter);
    expect(screen.getByTestId(TEST_ID.FIELD)).toHaveProp("value", "kept");

    await setWindow(turned);
    expect(screen.getByTestId(TEST_ID.FIELD)).toHaveProp("value", "kept");
  });
});

describe("for a screen reader", () => {
  it.each([WINDOWS.phone, { width: WINDOWS.ipad11.height, height: WINDOWS.ipad11.width }])(
    "reads one heading and nothing the panes add, at $width wide",
    async (window) => {
      await draw(current(), window, AppDirection.LTR);

      expect(screen.getAllByRole("header")).toHaveLength(1);
      expect(screen.getByRole("header")).toHaveAccessibleName(TITLE);
      // The panes and their columns are layout only.
      [PANE_PART.PAIR, PANE_PART.START, PANE_PART.END].forEach((id) => {
        const pane = screen.getByTestId(id);
        expect(pane.props.accessible).toBeFalsy();
        expect(pane.props.accessibilityRole).toBeUndefined();
      });
    }
  );
});
