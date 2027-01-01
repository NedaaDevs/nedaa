import { Animated, Platform, Text } from "react-native";
import { SafeAreaInsetsContext } from "react-native-safe-area-context";
import { act, fireEvent, screen } from "@testing-library/react-native";

import { SKY_PART, ScreenSky, SkyBackground, SkyOccluder } from "@/components/ui/sky-background";
import { useClaimSkyBodies } from "@/components/ui/sky-background/bodies";
import { usePageSky } from "@/components/ui/sky-background/useLiveSky";
import { BODY_BEHIND_TEXT, MOON_GLYPH } from "@/constants/Sky";
import { DURATION_MS } from "@/constants/Motion";
import { BRIGHTNESS } from "@/constants/Palette";
import { PHASE, type Phase } from "@/constants/Phase";
import { AppHiddenContext } from "@/contexts/AppHiddenContext";
import { DrawnModeContext } from "@/contexts/DrawnModeContext";
import { PhaseContext } from "@/contexts/PhaseContext";
import { UnderStatusBarContext } from "@/contexts/UnderStatusBarContext";
import { SampleDaysContext } from "@/hooks/useStoredDays";
import { SimulatedClockContext } from "@/hooks/useTodayClock";
import { AppMode, PlatformType } from "@/enums/app";
import { OTHER_TIMING, PRAYER_ID } from "@/constants/Prayer";
import { useAppStore } from "@/stores/app";
import { usePrayerTimesStore } from "@/stores/prayerTimes";
import type { DayPrayerTimes } from "@/types/prayerTimes";
import { DYNAMIC_ISLAND_INSETS } from "@/test-helpers/safeAreaInsets";
import { renderWithTheme } from "@/test-helpers/theme";
import { phaseAt, type StoredDays } from "@/utils/phase";
import { skyScene, statusBarFade } from "@/utils/sky";

/** Fajr 04:00, sunrise 06:00, Maghrib 18:00, in UTC. */
const TODAY: DayPrayerTimes = {
  date: 20260923,
  timezone: "UTC",
  timings: {
    [PRAYER_ID.FAJR]: "2026-09-23T04:00:00.000Z",
    [PRAYER_ID.DHUHR]: "2026-09-23T12:00:00.000Z",
    [PRAYER_ID.ASR]: "2026-09-23T15:00:00.000Z",
    [PRAYER_ID.MAGHRIB]: "2026-09-23T18:00:00.000Z",
    [PRAYER_ID.ISHA]: "2026-09-23T19:30:00.000Z",
  },
  otherTimings: {
    [OTHER_TIMING.SUNRISE]: "2026-09-23T06:00:00.000Z",
  } as DayPrayerTimes["otherTimings"],
};
const at = (time: string) => new Date(`2026-09-23T${time}:00.000Z`);

// hijri-native is a native module; each test sets the day it returns.
let mockHijriDay = 3;
jest.mock("@/utils/date", () => ({
  HijriNative: {
    fromTimestamp: () => ({ year: 1448, month: 4, day: mockHijriDay }),
    addDays: (date: { day: number }, days: number) => ({ ...date, day: date.day + days }),
  },
}));

let mockReduced = false;
// A route screen stays mounted, out of focus, under a push or another tab.
let mockFocused = true;
jest.mock("expo-router", () => ({
  ...jest.requireActual("expo-router"),
  useIsFocused: () => mockFocused,
}));

// Where each text block reports itself, in window points.
let mockTextBox = { x: 0, y: 0, width: 0, height: 0 };
jest.mock("@/utils/measureInWindow", () => ({
  measureInWindow: () => Promise.resolve(mockTextBox),
}));
// The sky's own measurement, through the real helper, of a canvas at `mockTextBox`.
jest.mock("@/utils/measureNow", () => ({
  measureNow: (_view: unknown, report: (box: typeof mockTextBox) => void) =>
    jest.requireActual("@/utils/measureNow").measureNow(
      {
        measureInWindow: (callback: (...box: number[]) => void) =>
          callback(mockTextBox.x, mockTextBox.y, mockTextBox.width, mockTextBox.height),
      },
      report
    ),
}));
jest.mock("@/hooks/useReducedMotion", () => ({ useReducedMotion: () => mockReduced }));

/** A view that draws the page's sun or moon itself, as a bowl does. */
const Claim = () => {
  useClaimSkyBodies(true);
  return null;
};

type SkyProps = { phase: Phase | undefined; paused?: boolean; claimed?: boolean };

const Sky = ({ phase, paused, claimed = false }: SkyProps) => (
  <PhaseContext value={phase}>
    <SkyBackground paused={paused}>
      <Text>Today</Text>
      {claimed ? <Claim /> : null}
    </SkyBackground>
  </PhaseContext>
);

/** Starts the device clock at `time` on the stored day. */
const clockAt = (time: string) => jest.useFakeTimers({ now: at(time) });

/** One minute on, which re-renders the sky through its minute clock. */
const nextMinute = () => act(() => jest.advanceTimersByTime(60_000));

const part = (id: string) => screen.queryAllByTestId(id, { includeHiddenElements: true });

type PaintStyle = { backgroundColor: string; experimental_backgroundImage: string };

/** Each painted sky, back to front. */
const paints = (): PaintStyle[] =>
  part(SKY_PART.PAINT).map((node) => Object.assign({}, ...[node.props.style].flat(Infinity)));

/** The moon's centre height, from the transform that moves its glyph. */
const moonCentreY = () => {
  const style = Object.assign({}, ...[part(SKY_PART.MOON)[0].props.style].flat());
  const [, { translateY }] = style.transform as { translateX: number; translateY: number }[];
  return translateY + style.height / 2;
};

const underlays = () => paints().map((paint) => paint.backgroundColor);

describe("SkyBackground", () => {
  beforeEach(() => {
    mockReduced = false;
    mockFocused = true;
    useAppStore.setState({ mode: AppMode.LIGHT });
  });

  it("draws its children over a sky the screen reader skips", async () => {
    await renderWithTheme(<Sky phase={PHASE.DAY} />);

    expect(screen.getByText("Today")).toBeOnTheScreen();
    expect(screen.queryByTestId(SKY_PART.CANVAS)).toBeNull();
    expect(part(SKY_PART.CANVAS)).toHaveLength(1);
  });

  // Adaptive follows the prayer day, whatever the system scheme says.
  it("paints Maghrib dark under Adaptive on a light system", async () => {
    useAppStore.setState({ mode: AppMode.ADAPTIVE });
    await renderWithTheme(<Sky phase={PHASE.MAGHRIB} />);

    expect(paints()[0].backgroundColor).toBe(skyScene(BRIGHTNESS.DARK, PHASE.MAGHRIB).underlay);
  });

  // A debug run or a screenshot seed moves the sky with Today's other parts.
  it("paints the phase of a simulated clock over the live one", async () => {
    useAppStore.setState({ mode: AppMode.ADAPTIVE });
    usePrayerTimesStore.setState({ todayTimings: TODAY, yesterdayTimings: null });
    const afternoon = at("16:00");
    await renderWithTheme(
      <SimulatedClockContext value={afternoon}>
        <Sky phase={PHASE.DAY} />
      </SimulatedClockContext>
    );
    const simulated = skyScene(BRIGHTNESS.LIGHT, phaseAt(afternoon, { today: TODAY })!);

    expect(simulated.key).not.toBe(skyScene(BRIGHTNESS.LIGHT, PHASE.DAY).key);
    expect(paints()[0].backgroundColor).toBe(simulated.underlay);
    expect(part(SKY_PART.SUN)).toHaveLength(1);
  });

  it("tints the sky by phase under Adaptive", async () => {
    useAppStore.setState({ mode: AppMode.ADAPTIVE });
    await renderWithTheme(<Sky phase={PHASE.ASR} />);
    const scene = skyScene(BRIGHTNESS.LIGHT, PHASE.ASR);

    expect(paints()[0].backgroundColor).toBe(scene.underlay);
    expect(paints()[0].experimental_backgroundImage).toContain(scene.base.stops[1].color);
  });

  // A fixed brightness keeps its plain sky; only Adaptive follows the phase.
  it.each([
    [AppMode.LIGHT, PHASE.ASR, BRIGHTNESS.LIGHT],
    [AppMode.DARK, PHASE.MAGHRIB, BRIGHTNESS.DARK],
  ])("in %s at %s paints the plain sky", async (mode, phase, brightness) => {
    useAppStore.setState({ mode });
    await renderWithTheme(<Sky phase={phase} />);
    const scene = skyScene(brightness, undefined);
    const tinted = skyScene(brightness, phase);

    expect(paints()[0].backgroundColor).toBe(scene.underlay);
    expect(paints()[0].experimental_backgroundImage).not.toContain(tinted.base.stops[1].color);
  });

  it.each([
    [false, "linear-gradient(90deg"],
    [true, "linear-gradient(270deg"],
  ])("turns the edge wash to the reading start (rtl: %s)", async (isRTL, wash) => {
    await renderWithTheme(<Sky phase={PHASE.DAY} />, { isRTL });

    expect(paints()[0].experimental_backgroundImage.startsWith(wash)).toBe(true);
  });

  it("keeps one sky when a phase change paints the same one", async () => {
    const { rerender } = await renderWithTheme(<Sky phase={PHASE.DAY} />);

    await rerender(<Sky phase={PHASE.NIGHT} />);

    expect(part(SKY_PART.PAINT)).toHaveLength(1);
  });

  it("swaps the sky at once under reduced motion", async () => {
    mockReduced = true;
    await renderWithTheme(<Sky phase={PHASE.DAY} />);

    await act(() => useAppStore.setState({ mode: AppMode.DARK }));

    expect(underlays()).toEqual([skyScene(BRIGHTNESS.DARK, PHASE.DAY).underlay]);
  });

  // Sunrise 06:00, Maghrib 18:00; still rays keep six hours of fake time cheap.
  it("moves the sun as the clock moves", async () => {
    mockReduced = true;
    usePrayerTimesStore.setState({
      todayTimings: TODAY,
      yesterdayTimings: null,
      tomorrowTimings: null,
    });
    clockAt("09:00");
    await renderWithTheme(<Sky phase={PHASE.DAY} />);
    const morning = paints()[0].experimental_backgroundImage;

    await act(() => jest.advanceTimersByTime(6 * 60 * 60_000));

    expect(paints()[0].experimental_backgroundImage).not.toBe(morning);
    jest.useRealTimers();
  });

  // A bowl draws the sun and moon on its rim; the sky then draws neither.
  describe("while a view holds its bodies", () => {
    afterEach(() => jest.useRealTimers());
    beforeEach(() => {
      clockAt("10:00");
      usePrayerTimesStore.setState({
        todayTimings: TODAY,
        yesterdayTimings: null,
        tomorrowTimings: null,
      });
    });

    it("draws no sun or moon from its first frame when the view comes with it", async () => {
      await renderWithTheme(<Sky phase={PHASE.DAY} claimed />);

      expect(part(SKY_PART.BODIES)).toHaveLength(0);
      expect(part(SKY_PART.SUN)).toHaveLength(0);
    });

    // The bowl draws the bodies; the corner glow keeps its design place.
    it.each([AppMode.LIGHT, AppMode.DARK])(
      "paints the same corner glow under a status bar in %s",
      async (mode) => {
        useAppStore.setState({ mode });
        mockReduced = true;
        const { rerender } = await renderWithTheme(
          <SafeAreaInsetsContext value={null}>
            <Sky phase={PHASE.DAY} claimed />
          </SafeAreaInsetsContext>
        );
        const bare = paints()[0].experimental_backgroundImage;

        await rerender(
          <SafeAreaInsetsContext value={DYNAMIC_ISLAND_INSETS}>
            <Sky phase={PHASE.DAY} claimed />
          </SafeAreaInsetsContext>
        );

        expect(paints()[0].experimental_backgroundImage).toBe(bare);
      }
    );

    // A claim taken after mount fades the glyph; the painted disc stays put.
    // A resting body: the moon by day, the sun by night.
    it.each([
      [AppMode.LIGHT, "23:00"],
      [AppMode.DARK, "10:00"],
    ])(
      "keeps the painted sky still when a claim ends its fade, under a status bar in %s",
      async (mode, time) => {
        useAppStore.setState({ mode });
        clockAt(time);
        const tree = (claimed: boolean) => (
          <SafeAreaInsetsContext value={DYNAMIC_ISLAND_INSETS}>
            <Sky phase={PHASE.DAY} claimed={claimed} />
          </SafeAreaInsetsContext>
        );
        const { rerender } = await renderWithTheme(tree(false));
        const before = paints()[0].experimental_backgroundImage;

        await rerender(tree(true));
        expect(paints()[0].experimental_backgroundImage).toBe(before);
        await act(() => jest.advanceTimersByTime(DURATION_MS.GENTLE + 100));

        expect(part(SKY_PART.BODIES)).toHaveLength(0);
        expect(paints()[0].experimental_backgroundImage).toBe(before);
      }
    );

    // A body up on its arc: the sun by day, the moon by night. Its painted disc
    // moves to the corner as the glyph fades, so no frame jumps between them.
    // Jest ends a native-driver fade in one frame: these pin where it starts and ends.
    describe.each([
      [AppMode.LIGHT, "10:00"],
      [AppMode.DARK, "23:00"],
    ])("with the body up in %s", (mode, time) => {
      const tree = (claimed: boolean) => <Sky phase={PHASE.DAY} claimed={claimed} />;
      /** The sky at rest fading over the paint, as image and opacity; none when none fades. */
      const atRest = () =>
        part(SKY_PART.PAINT_AT_REST).map((node) => {
          const style = Object.assign({}, ...[node.props.style].flat(Infinity));
          return { image: style.experimental_backgroundImage, opacity: style.opacity };
        });
      const pastEnd = () => act(() => jest.advanceTimersByTime(DURATION_MS.GENTLE + 100));

      beforeEach(() => {
        useAppStore.setState({ mode });
        clockAt(time);
      });

      it("fades the painted disc into its corner as a claim fades the glyph", async () => {
        const { rerender } = await renderWithTheme(tree(false));
        const onArc = paints()[0].experimental_backgroundImage;

        await rerender(tree(true));
        // The arc sky stays under the one at rest, which starts unseen.
        expect(paints()[0].experimental_backgroundImage).toBe(onArc);
        const [{ image: resting, opacity }] = atRest();
        expect(resting).not.toBe(onArc);
        expect(opacity).toBe(0);
        await pastEnd();

        // The fade ends on the sky it brought in.
        expect(paints().map((paint) => paint.experimental_backgroundImage)).toEqual([resting]);
        expect(atRest()).toEqual([]);
      });

      it("fades the painted disc back onto its arc as the claim ends", async () => {
        const { rerender } = await renderWithTheme(tree(false));
        const onArc = paints()[0].experimental_backgroundImage;
        await rerender(tree(true));
        await pastEnd();
        const resting = paints()[0].experimental_backgroundImage;

        await rerender(tree(false));
        expect(paints()[0].experimental_backgroundImage).toBe(onArc);
        expect(atRest()).toEqual([{ image: resting, opacity: 1 }]);
        await pastEnd();

        expect(paints().map((paint) => paint.experimental_backgroundImage)).toEqual([onArc]);
        expect(atRest()).toEqual([]);
      });
    });

    // The drawn glyph clears the bar; the painted sky is the same under any bar.
    it.each([AppMode.LIGHT, AppMode.DARK])(
      "paints the same sky under a status bar as without one in %s",
      async (mode) => {
        useAppStore.setState({ mode });
        const { rerender } = await renderWithTheme(
          <SafeAreaInsetsContext value={null}>
            <Sky phase={PHASE.DAY} />
          </SafeAreaInsetsContext>
        );
        const bare = paints()[0].experimental_backgroundImage;

        await rerender(
          <SafeAreaInsetsContext value={DYNAMIC_ISLAND_INSETS}>
            <Sky phase={PHASE.DAY} />
          </SafeAreaInsetsContext>
        );

        expect(paints()[0].experimental_backgroundImage).toBe(bare);
      }
    );

    it("rests the glow in its corner while the hour moves", async () => {
      mockReduced = true;
      await renderWithTheme(<Sky phase={PHASE.DAY} claimed />);
      const morning = paints()[0].experimental_backgroundImage;

      await act(() => jest.advanceTimersByTime(4 * 60 * 60_000));

      expect(paints()[0].experimental_backgroundImage).toBe(morning);
    });

    it("fades its own out when the view comes later", async () => {
      const { rerender } = await renderWithTheme(<Sky phase={PHASE.DAY} />);

      await rerender(<Sky phase={PHASE.DAY} claimed />);
      expect(part(SKY_PART.SUN)).toHaveLength(1);
      await act(() => jest.advanceTimersByTime(DURATION_MS.GENTLE + 100));

      expect(part(SKY_PART.SUN)).toHaveLength(0);
    });

    it("draws its own again once the view goes", async () => {
      const { rerender } = await renderWithTheme(<Sky phase={PHASE.DAY} claimed />);

      await rerender(<Sky phase={PHASE.DAY} />);

      expect(part(SKY_PART.SUN)).toHaveLength(1);
    });

    it("draws its bodies while no view holds them", async () => {
      await renderWithTheme(<Sky phase={PHASE.DAY} />);

      expect(part(SKY_PART.SUN)).toHaveLength(1);
    });
  });

  describe("sun", () => {
    let spins: jest.SpyInstance;
    afterEach(() => {
      jest.useRealTimers();
      jest.restoreAllMocks();
    });
    beforeEach(() => {
      spins = jest.spyOn(Animated, "loop");
      clockAt("10:00");
      usePrayerTimesStore.setState({
        todayTimings: TODAY,
        yesterdayTimings: null,
        tomorrowTimings: null,
      });
    });

    // Reduced motion swaps at once, so no crossfade holds the old sun beneath.
    it("draws the sun on a light sky and not on a dark one", async () => {
      mockReduced = true;
      await renderWithTheme(<Sky phase={PHASE.DAY} />);
      expect(part(SKY_PART.SUN)).toHaveLength(1);

      await act(() => useAppStore.setState({ mode: AppMode.DARK }));

      expect(part(SKY_PART.SUN)).toHaveLength(0);
    });

    /** The rays' turn, as the host draws it. */
    const raysAngle = () =>
      JSON.stringify(
        Object.assign({}, ...[part(SKY_PART.SUN_RAYS)[0].props.style].flat(Infinity)).transform
      );

    // Jest never steps a native-driver animation, so the spin is the loop the
    // sun starts, not an angle read back.
    const raysTurn = () => spins.mock.calls.length > 0;

    it("turns its rays", async () => {
      await renderWithTheme(<Sky phase={PHASE.DAY} />);

      expect(raysTurn()).toBe(true);
    });

    // Focus drops as a push starts, while the sky still shows beneath it. Jest
    // reads no native angle, so the pause must set no value back either.
    it("keeps its rays at their angle when it pauses", async () => {
      const { rerender } = await renderWithTheme(<Sky phase={PHASE.DAY} />);
      const turned = raysAngle();
      const set = jest.spyOn(Animated.Value.prototype, "setValue");
      const reset = jest.spyOn(Animated.Value.prototype, "resetAnimation");

      await rerender(<Sky phase={PHASE.DAY} paused />);

      expect(raysAngle()).toBe(turned);
      expect(set).not.toHaveBeenCalled();
      expect(reset).not.toHaveBeenCalled();
    });

    // RN swaps a physical left in RTL but not SVG x; one space aligns them.
    it("draws its rays and bloom in one left-to-right space in RTL", async () => {
      await renderWithTheme(<Sky phase={PHASE.DAY} />, { isRTL: true });

      expect(part(SKY_PART.SUN)[0]).toHaveStyle({ direction: "ltr" });
    });

    // A screen out of focus stays mounted under a tab or a pushed screen.
    it("holds its rays still while paused", async () => {
      await renderWithTheme(<Sky phase={PHASE.DAY} paused />);

      expect(raysTurn()).toBe(false);
    });

    it.each([
      { focused: true, turns: true },
      { focused: false, turns: false },
    ])("on a route in focus $focused, turns its rays: $turns", async ({ focused, turns }) => {
      mockFocused = focused;
      await renderWithTheme(
        <PhaseContext value={PHASE.DAY}>
          <ScreenSky />
        </PhaseContext>
      );

      expect(raysTurn()).toBe(turns);
    });

    it("holds its rays still while an overlay hides the app", async () => {
      await renderWithTheme(
        <AppHiddenContext value>
          <PhaseContext value={PHASE.DAY}>
            <ScreenSky />
          </PhaseContext>
        </AppHiddenContext>
      );

      expect(raysTurn()).toBe(false);
    });

    it("holds its rays still under reduced motion", async () => {
      mockReduced = true;
      await renderWithTheme(<Sky phase={PHASE.DAY} />);

      expect(raysTurn()).toBe(false);
    });
  });

  describe("moon", () => {
    type HostNode = { props: { d?: string }; children?: (HostNode | string)[] };

    /** The first path drawn under a node. */
    const pathIn = (node: HostNode): string | undefined =>
      node.props.d ??
      node.children
        ?.map((child) => (typeof child === "string" ? undefined : pathIn(child)))
        .find(Boolean);

    const moonPaths = () => part(SKY_PART.MOON).map((node) => pathIn(node as HostNode));

    afterEach(() => jest.useRealTimers());
    beforeEach(() => {
      clockAt("22:00");
      mockHijriDay = 3;
      useAppStore.setState({ hijriDaysOffset: 0 });
      usePrayerTimesStore.setState({
        todayTimings: TODAY,
        yesterdayTimings: null,
        tomorrowTimings: null,
      });
    });

    it("draws the crescent on a dark sky", async () => {
      useAppStore.setState({ mode: AppMode.DARK });
      await renderWithTheme(<Sky phase={PHASE.NIGHT} />);

      expect(moonPaths()).toHaveLength(1);
      expect(moonPaths()[0]).toMatch(/^M /);
    });

    describe("behind text", () => {
      /** Text on the night sky; `covered` lets it dim a moon behind it. */
      const TextOverSky = ({ covered = true }: { covered?: boolean }) => (
        <PhaseContext value={PHASE.NIGHT}>
          <SkyBackground>
            {covered ? (
              <SkyOccluder>
                <Text>Isha</Text>
              </SkyOccluder>
            ) : (
              <Text>Isha</Text>
            )}
          </SkyBackground>
        </PhaseContext>
      );
      const bodies = () => part(SKY_PART.BODIES)[0];
      // Lets the measurement land. Jest never steps a native-driver fade, so
      // these run under Reduce Motion, where the sky sets the value at once.
      const settle = async () => {
        await act(async () => {});
        await nextMinute();
      };

      beforeEach(() => {
        mockReduced = true;
        useAppStore.setState({ mode: AppMode.DARK });
      });

      it("dims the moon while text covers it", async () => {
        mockTextBox = { x: 0, y: 0, width: 10_000, height: 10_000 };
        await renderWithTheme(<TextOverSky />);
        await settle();

        expect(bodies()).toHaveStyle({ opacity: BODY_BEHIND_TEXT.opacity });
      });

      it("brightens the moon again once the text over it goes", async () => {
        mockTextBox = { x: 0, y: 0, width: 10_000, height: 10_000 };
        const { rerender } = await renderWithTheme(<TextOverSky />);
        await settle();
        expect(bodies()).toHaveStyle({ opacity: BODY_BEHIND_TEXT.opacity });

        await rerender(<TextOverSky covered={false} />);
        await settle();

        expect(bodies()).toHaveStyle({ opacity: 1 });
      });

      it("keeps the moon bright clear of text", async () => {
        mockTextBox = { x: 0, y: -5_000, width: 10, height: 10 };
        await renderWithTheme(<TextOverSky />);
        await settle();

        expect(bodies()).toHaveStyle({ opacity: 1 });
      });

      describe("under the status bar", () => {
        // Taller than the sky, so its hidden band holds the moon wherever it is.
        const TALL_INSET = 10_000;
        const { hidden } = statusBarFade({ insetTop: TALL_INSET, reduceTransparency: false });

        beforeEach(() => {
          mockTextBox = { x: 0, y: 0, width: 10_000, height: hidden };
        });

        it("keeps the moon bright behind text the status bar hides", async () => {
          await renderWithTheme(
            <UnderStatusBarContext value={TALL_INSET}>
              <TextOverSky />
            </UnderStatusBarContext>
          );
          await settle();

          expect(bodies()).toHaveStyle({ opacity: 1 });
        });

        it("dims the moon behind the same text below a padded top", async () => {
          await renderWithTheme(<TextOverSky />);
          await settle();

          expect(bodies()).toHaveStyle({ opacity: BODY_BEHIND_TEXT.opacity });
        });

        it("dims the moon behind the same text on Android, whose fade hides none", async () => {
          const os = jest.replaceProperty(Platform, "OS", PlatformType.ANDROID);
          try {
            await renderWithTheme(
              <UnderStatusBarContext value={TALL_INSET}>
                <TextOverSky />
              </UnderStatusBarContext>
            );
            await settle();

            expect(bodies()).toHaveStyle({ opacity: BODY_BEHIND_TEXT.opacity });
          } finally {
            os.restore();
          }
        });
      });
    });

    describe("under the status bar", () => {
      beforeEach(() => useAppStore.setState({ mode: AppMode.DARK }));

      // By day on a dark sky the moon rests in its corner, under the icons.
      it("rests the moon below the status bar", async () => {
        clockAt("12:00");
        await renderWithTheme(
          <SafeAreaInsetsContext value={DYNAMIC_ISLAND_INSETS}>
            <Sky phase={PHASE.DAY} />
          </SafeAreaInsetsContext>
        );

        expect(moonCentreY() - MOON_GLYPH.radius).toBeGreaterThanOrEqual(DYNAMIC_ISLAND_INSETS.top);
      });

      it("keeps the moon below the status bar at the top of its arc", async () => {
        clockAt("00:00");
        await renderWithTheme(
          <SafeAreaInsetsContext value={DYNAMIC_ISLAND_INSETS}>
            <Sky phase={PHASE.NIGHT} />
          </SafeAreaInsetsContext>
        );

        expect(moonCentreY() - MOON_GLYPH.radius).toBeGreaterThanOrEqual(DYNAMIC_ISLAND_INSETS.top);
      });
    });

    it("keeps the moon and its halo clear of a camera column beside the page", async () => {
      useAppStore.setState({ mode: AppMode.DARK });
      clockAt("12:00");
      const sky = (right: number) => (
        <SafeAreaInsetsContext value={{ top: 0, bottom: 0, left: 0, right }}>
          <Sky phase={PHASE.DAY} />
        </SafeAreaInsetsContext>
      );
      const moonRight = () => {
        const style = Object.assign({}, ...[part(SKY_PART.MOON)[0].props.style].flat());
        const [{ translateX }] = style.transform as { translateX: number }[];
        return translateX + style.width;
      };
      const halo = () => paints()[0].experimental_backgroundImage;
      const { rerender } = await renderWithTheme(sky(0));
      const bare = { right: moonRight(), halo: halo() };

      await rerender(sky(100));

      expect(moonRight()).toBeCloseTo(bare.right - 100);
      expect(halo()).not.toBe(bare.halo);
    });

    describe("where the status bar is not", () => {
      beforeEach(() => useAppStore.setState({ mode: AppMode.DARK }));
      afterEach(() => {
        mockTextBox = { x: 0, y: 0, width: 0, height: 0 };
      });

      // A sky that starts below the window's top has no bar over it, from its first mount.
      it("rests the moon as it was in a sky that starts below the window's top", async () => {
        clockAt("12:00");
        mockTextBox = { x: 0, y: 300, width: 10, height: 10 };
        const { unmount } = await renderWithTheme(
          <SafeAreaInsetsContext value={null}>
            <Sky phase={PHASE.DAY} />
          </SafeAreaInsetsContext>
        );
        const bare = moonCentreY();
        await unmount();

        await renderWithTheme(
          <SafeAreaInsetsContext value={DYNAMIC_ISLAND_INSETS}>
            <Sky phase={PHASE.DAY} />
          </SafeAreaInsetsContext>
        );

        expect(moonCentreY()).toBe(bare);
      });

      // Fabric measures a view it cannot find as an empty box at the window's top.
      it("keeps where the sky sits when a measurement comes back empty", async () => {
        clockAt("12:00");
        mockTextBox = { x: 0, y: 300, width: 10, height: 10 };
        await renderWithTheme(
          <SafeAreaInsetsContext value={DYNAMIC_ISLAND_INSETS}>
            <Sky phase={PHASE.DAY} />
          </SafeAreaInsetsContext>
        );
        const placed = moonCentreY();

        mockTextBox = { x: 0, y: 0, width: 0, height: 0 };
        await act(async () => {
          // The canvas has no layout handler; the event reaches the sky's.
          fireEvent(part(SKY_PART.CANVAS)[0], "layout", {
            nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 844 } },
          });
        });

        expect(moonCentreY()).toBe(placed);
      });
    });

    it("draws no moon on a light sky", async () => {
      await renderWithTheme(<Sky phase={PHASE.DAY} />);

      expect(part(SKY_PART.MOON)).toHaveLength(0);
    });

    // Android can draw a shape before a moved clip or gradient it points to.
    it("moves the moon without redrawing its face", async () => {
      useAppStore.setState({ mode: AppMode.DARK });
      await renderWithTheme(<Sky phase={PHASE.NIGHT} />);
      // Moved by a transform: a re-layout would make Android redraw the SVG.
      const place = () => {
        const style = Object.assign({}, ...[part(SKY_PART.MOON)[0].props.style].flat());
        expect(style.left).toBe(0);
        return JSON.stringify(style.transform);
      };
      const [face, before] = [moonPaths()[0], place()];

      await act(() => jest.advanceTimersByTime(60 * 60_000));

      expect(place()).not.toBe(before);
      expect(moonPaths()[0]).toBe(face);
    });

    // Earthshine: the unlit part still reads as the moon's body.
    it("shows the whole disc faintly behind the lit part", async () => {
      useAppStore.setState({ mode: AppMode.DARK });
      await renderWithTheme(<Sky phase={PHASE.NIGHT} />);

      expect(part(SKY_PART.MOON_BODY)).toHaveLength(1);
    });

    it("brightens its halo as more of the moon is lit", async () => {
      useAppStore.setState({ mode: AppMode.DARK });
      const haloOpacity = () => Number(part(SKY_PART.MOON_HALO)[0].props.opacity);
      mockHijriDay = 2;
      await renderWithTheme(<Sky phase={PHASE.NIGHT} />);
      const crescent = haloOpacity();

      mockHijriDay = 14;
      await nextMinute();

      expect(haloOpacity()).toBeGreaterThan(crescent);
    });

    /** The face group's turn, read from the matrix the host receives. */
    const tilt = () => {
      const [a, b] = part(SKY_PART.MOON_FACE)[0].props.matrix as number[];
      return (Math.atan2(b, a) * 180) / Math.PI;
    };

    it("tilts a young moon toward the sun and holds a full one level", async () => {
      useAppStore.setState({ mode: AppMode.DARK });
      mockHijriDay = 3;
      await renderWithTheme(<Sky phase={PHASE.NIGHT} />);
      const young = tilt();

      mockHijriDay = 15;
      await nextMinute();

      expect(Math.abs(young)).toBeGreaterThan(20);
      expect(Math.abs(tilt())).toBeLessThan(1);
    });

    // The moon shows the Hijri date the user sees, their correction included.
    it("follows the user's Hijri offset", async () => {
      useAppStore.setState({ mode: AppMode.DARK });
      await renderWithTheme(<Sky phase={PHASE.NIGHT} />);
      const thin = moonPaths()[0];

      await act(() => useAppStore.setState({ hijriDaysOffset: 11 }));
      await nextMinute();

      expect(moonPaths()[0]).not.toBe(thin);
    });
  });

  describe("crossfade", () => {
    beforeEach(() => jest.useFakeTimers());
    afterEach(() => jest.useRealTimers());

    it("holds the old sky under the new one while it fades in", async () => {
      await renderWithTheme(<Sky phase={PHASE.DAY} />);

      await act(() => useAppStore.setState({ mode: AppMode.DARK }));

      expect(underlays()).toEqual([
        skyScene(BRIGHTNESS.LIGHT, PHASE.DAY).underlay,
        skyScene(BRIGHTNESS.DARK, PHASE.DAY).underlay,
      ]);
    });

    it("drops the old sky once the fade ends", async () => {
      await renderWithTheme(<Sky phase={PHASE.DAY} />);
      await act(() => useAppStore.setState({ mode: AppMode.DARK }));

      await act(() => jest.advanceTimersByTime(DURATION_MS.SKY + 100));

      expect(underlays()).toEqual([skyScene(BRIGHTNESS.DARK, PHASE.DAY).underlay]);
    });
  });

  // A day run draws days and a mode of its own over the stored ones.
  describe("while a day run draws", () => {
    afterEach(() => jest.useRealTimers());
    beforeEach(() => {
      mockHijriDay = 3;
      useAppStore.setState({ hijriDaysOffset: 0 });
      usePrayerTimesStore.setState({
        todayTimings: null,
        yesterdayTimings: null,
        tomorrowTimings: null,
      });
    });

    const SAMPLE: StoredDays = { today: TODAY };

    /** The mode the sky reports, which the user's choice must keep. */
    const ModeProbe = () => <Text testID="reported-mode">{usePageSky().mode}</Text>;

    type RunProps = { phase: Phase | undefined; drawn?: AppMode | null; days?: StoredDays | null };

    const Run = ({ phase, drawn = null, days = null }: RunProps) => (
      <SampleDaysContext value={days}>
        <DrawnModeContext value={drawn}>
          <PhaseContext value={phase}>
            <SkyBackground>
              <ModeProbe />
            </SkyBackground>
          </PhaseContext>
        </DrawnModeContext>
      </SampleDaysContext>
    );

    /** Where the sun's rays sit once the sky has drawn this stored day. */
    const sunSpotWith = async (stored: DayPrayerTimes | null, days: StoredDays | null) => {
      usePrayerTimesStore.setState({ todayTimings: stored });
      const { unmount } = await renderWithTheme(<Run phase={PHASE.DAY} days={days} />);
      const { left, top } = Object.assign({}, ...[part(SKY_PART.SUN_RAYS)[0].props.style].flat());
      await unmount();
      return { left, top };
    };

    // Without a day the sun rests in its corner; with one it follows the hour.
    it("draws the sun from sample days when no times are stored", async () => {
      clockAt("10:00");
      const resting = await sunSpotWith(null, null);
      const fromStored = await sunSpotWith(TODAY, null);

      expect(fromStored).not.toEqual(resting);
      expect(await sunSpotWith(null, SAMPLE)).toEqual(fromStored);
    });

    it("draws the moon from sample days when no times are stored", async () => {
      useAppStore.setState({ mode: AppMode.DARK });
      clockAt("22:00");
      await renderWithTheme(<Run phase={PHASE.NIGHT} days={SAMPLE} />);

      expect(part(SKY_PART.MOON)).toHaveLength(1);
    });

    it("reads the simulated clock's phase from sample days", async () => {
      useAppStore.setState({ mode: AppMode.ADAPTIVE });
      const afternoon = at("16:00");
      await renderWithTheme(
        <SimulatedClockContext value={afternoon}>
          <Run phase={PHASE.DAY} days={SAMPLE} />
        </SimulatedClockContext>
      );

      expect(paints()[0].backgroundColor).toBe(skyScene(BRIGHTNESS.LIGHT, PHASE.ASR).underlay);
    });

    it("paints the drawn mode's scene while mode stays the stored one", async () => {
      useAppStore.setState({ mode: AppMode.LIGHT });
      await renderWithTheme(<Run phase={PHASE.MAGHRIB} drawn={AppMode.ADAPTIVE} />);

      const scene = skyScene(BRIGHTNESS.DARK, PHASE.MAGHRIB);

      expect(paints()[0].backgroundColor).toBe(scene.underlay);
      expect(paints()[0].experimental_backgroundImage).toContain(scene.base.stops[1].color);
      expect(screen.getByTestId("reported-mode")).toHaveTextContent(AppMode.LIGHT);
    });
  });
});
