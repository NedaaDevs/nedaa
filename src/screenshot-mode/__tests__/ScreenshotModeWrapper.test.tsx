import { Text } from "react-native";
import { act, render, screen } from "@testing-library/react-native";

import { E2E_ID, screenshotReadyId, screenshotTokenReadyId } from "@/constants/E2E";
import { ScreenshotModeWrapper } from "@/screenshot-mode/ScreenshotModeWrapper";
import { usePrayerTimesStore } from "@/stores/prayerTimes";
import { useScreenshotStore } from "@/stores/screenshotStore";
import { AppLocale } from "@/enums/app";
import { announceScreenshotReady } from "@/screenshot-mode/announceScreenshotReady";
import { SCREENSHOT_STAGE } from "@/constants/Screenshot";
import { SHOT_STEP, type ShotStep } from "@/screenshot-mode/shotSteps";

const STATUS_BAR = 52;

jest.mock("@/screenshot-mode/flag", () => ({ IS_SCREENSHOT_MODE: true }));
jest.mock("@/screenshot-mode/announceScreenshotReady", () => ({
  announceScreenshotReady: jest.fn(),
}));
const mockTurn = jest.fn();
jest.mock("@/screenshot-mode/shotHandlers", () => ({
  SHOT_HANDLERS: { quran: { "next-page": () => mockTurn() } },
}));
jest.mock("react-native-safe-area-context", () => ({
  ...jest.requireActual("react-native-safe-area-context"),
  initialWindowMetrics: {
    frame: { x: 0, y: 0, width: 400, height: 900 },
    insets: { top: 52, left: 0, right: 0, bottom: 24 },
  },
}));

const settle = () =>
  act(() =>
    useScreenshotStore.getState().setShot({
      screen: "settings",
      locale: AppLocale.AR,
      seed: "default",
      payload: {},
    })
  );

const hidden = { includeHiddenElements: true } as const;

describe("ScreenshotModeWrapper", () => {
  afterEach(() => {
    useScreenshotStore.getState().reset();
    usePrayerTimesStore.setState({ loadingTimes: false });
  });

  it("shows no readiness marker before a shot settles", async () => {
    await render(
      <ScreenshotModeWrapper>
        <Text>app</Text>
      </ScreenshotModeWrapper>
    );

    expect(screen.queryByTestId(E2E_ID.SCREENSHOT_READY, hidden)).toBeNull();
  });

  // Fabric flattens an empty View away, so Maestro on Android never sees it.
  it("marks the settled shot with a view that survives flattening", async () => {
    await render(
      <ScreenshotModeWrapper>
        <Text>app</Text>
      </ScreenshotModeWrapper>
    );

    await settle();

    expect(screen.getByTestId(E2E_ID.SCREENSHOT_READY, hidden)).toBeTruthy();
    const marker = screen.getByTestId(screenshotReadyId("settings", AppLocale.AR), hidden);
    expect(marker.props.collapsable).toBe(false);
  });

  // A capture before the times land would pass for a settled screen.
  it("holds the marker while prayer times load", async () => {
    usePrayerTimesStore.setState({ loadingTimes: true });
    await render(
      <ScreenshotModeWrapper>
        <Text>app</Text>
      </ScreenshotModeWrapper>
    );
    await settle();

    expect(screen.queryByTestId(E2E_ID.SCREENSHOT_READY, hidden)).toBeNull();

    await act(() => usePrayerTimesStore.setState({ loadingTimes: false }));

    expect(screen.getByTestId(E2E_ID.SCREENSHOT_READY, hidden)).toBeTruthy();
  });

  // The visual check crops to this frame, so the system status bar never counts.
  it("frames the app below the status bar", async () => {
    await render(
      <ScreenshotModeWrapper>
        <Text>app</Text>
      </ScreenshotModeWrapper>
    );

    const frame = screen.getByTestId(E2E_ID.SCREENSHOT_FRAME, hidden);
    expect(frame.props.style).toMatchObject({ top: STATUS_BAR, bottom: 0, left: 0, right: 0 });
  });

  it("tells the capture tool its shot is ready, once the screen has settled", async () => {
    jest.useFakeTimers();
    await render(
      <ScreenshotModeWrapper>
        <Text>app</Text>
      </ScreenshotModeWrapper>
    );
    await act(() =>
      useScreenshotStore.getState().setShot({
        screen: "qibla",
        locale: AppLocale.MS,
        seed: "default",
        payload: {},
        token: "t-9",
      })
    );
    expect(announceScreenshotReady).not.toHaveBeenCalled();

    await act(() => jest.runOnlyPendingTimers());

    expect(announceScreenshotReady).toHaveBeenCalledWith({
      token: "t-9",
      screen: "qibla",
      locale: AppLocale.MS,
      stage: SCREENSHOT_STAGE.READY,
    });
    jest.useRealTimers();
  });

  // Android reads this marker; the token rules out an earlier shot.
  it("shows the token's marker once the shot is announced, not before", async () => {
    jest.useFakeTimers();
    await render(
      <ScreenshotModeWrapper>
        <Text>app</Text>
      </ScreenshotModeWrapper>
    );
    await act(() =>
      useScreenshotStore.getState().setShot({
        screen: "qibla",
        locale: AppLocale.AR,
        seed: "default",
        payload: {},
        token: "t-9",
      })
    );
    expect(screen.queryByTestId(screenshotTokenReadyId("t-9"), hidden)).toBeNull();

    await act(() => jest.runOnlyPendingTimers());

    const marker = screen.getByTestId(screenshotTokenReadyId("t-9"), hidden);
    expect(marker.props.accessibilityLabel).toBe("shot-ready-t-9");
    expect(marker.props.collapsable).toBe(false);
    jest.useRealTimers();
  });

  it("tells the capture tool the clock a scenario shot shows", async () => {
    jest.useFakeTimers();
    await render(
      <ScreenshotModeWrapper>
        <Text>app</Text>
      </ScreenshotModeWrapper>
    );
    await act(() =>
      useScreenshotStore.getState().setShot({
        screen: "qibla",
        locale: AppLocale.EN,
        seed: "default",
        payload: {},
        token: "t-10",
        clock: "17:10",
      })
    );
    await act(() => jest.runOnlyPendingTimers());

    expect(announceScreenshotReady).toHaveBeenLastCalledWith(
      expect.objectContaining({ token: "t-10", clock: "17:10" })
    );
    jest.useRealTimers();
  });

  it("holds the signal while prayer times still load", async () => {
    jest.useFakeTimers();
    jest.mocked(announceScreenshotReady).mockClear();
    usePrayerTimesStore.setState({ loadingTimes: true });
    await render(
      <ScreenshotModeWrapper>
        <Text>app</Text>
      </ScreenshotModeWrapper>
    );
    await act(() =>
      useScreenshotStore
        .getState()
        .setShot({ screen: "qibla", locale: AppLocale.EN, seed: "d", payload: {}, token: "t" })
    );
    await act(() => jest.runOnlyPendingTimers());

    expect(announceScreenshotReady).not.toHaveBeenCalled();
    jest.useRealTimers();
  });

  describe("a film", () => {
    const film = (screen: "quran" | "qibla", more: { steps?: ShotStep[]; clock?: string } = {}) =>
      act(() =>
        useScreenshotStore.getState().setShot({
          screen,
          locale: AppLocale.EN,
          seed: "d",
          payload: {},
          token: "t-film",
          id: "page-turn",
          steps: [{ do: SHOT_STEP.NEXT_PAGE }],
          ...more,
        })
      );

    beforeEach(() => {
      jest.useFakeTimers();
      jest.mocked(announceScreenshotReady).mockClear();
      mockTurn.mockClear();
    });
    afterEach(() => jest.useRealTimers());

    it("runs its steps after the ready signal, then says they are done", async () => {
      await render(
        <ScreenshotModeWrapper>
          <Text>app</Text>
        </ScreenshotModeWrapper>
      );
      await film("quran");
      await act(() => jest.runOnlyPendingTimers());
      await act(async () => {});

      const stages = jest.mocked(announceScreenshotReady).mock.calls.map(([ready]) => ready.stage);
      expect(stages).toEqual([SCREENSHOT_STAGE.READY, SCREENSHOT_STAGE.STEPS_DONE]);
      expect(mockTurn).toHaveBeenCalledTimes(1);
    });

    // The capture tool waits for steps-done; a later ready would hide it.
    it("keeps its last word after a prayer-times reload", async () => {
      await render(
        <ScreenshotModeWrapper>
          <Text>app</Text>
        </ScreenshotModeWrapper>
      );
      await film("quran");
      await act(() => jest.runOnlyPendingTimers());
      await act(async () => {});

      await act(() => usePrayerTimesStore.setState({ loadingTimes: true }));
      await act(() => usePrayerTimesStore.setState({ loadingTimes: false }));
      await act(() => jest.runOnlyPendingTimers());

      expect(announceScreenshotReady).toHaveBeenLastCalledWith(
        expect.objectContaining({ stage: SCREENSHOT_STAGE.STEPS_DONE })
      );
      expect(mockTurn).toHaveBeenCalledTimes(1);
    });

    it("says its steps are done with the clock its shot shows", async () => {
      await render(
        <ScreenshotModeWrapper>
          <Text>app</Text>
        </ScreenshotModeWrapper>
      );
      await film("quran", { clock: "06:06" });
      await act(() => jest.runOnlyPendingTimers());
      await act(async () => {});

      expect(announceScreenshotReady).toHaveBeenLastCalledWith(
        expect.objectContaining({ stage: SCREENSHOT_STAGE.STEPS_DONE, clock: "06:06" })
      );
    });

    it("stops, saying nothing more, when another shot opens during it", async () => {
      await render(
        <ScreenshotModeWrapper>
          <Text>app</Text>
        </ScreenshotModeWrapper>
      );
      await film("quran", {
        steps: [{ do: SHOT_STEP.WAIT, ms: 500 }, { do: SHOT_STEP.NEXT_PAGE }],
      });
      await act(() => jest.advanceTimersByTimeAsync(900));
      await act(() => useScreenshotStore.getState().reset());
      await act(() => jest.advanceTimersByTimeAsync(1000));

      const stages = jest.mocked(announceScreenshotReady).mock.calls.map(([ready]) => ready.stage);
      expect(stages).toEqual([SCREENSHOT_STAGE.READY]);
      expect(mockTurn).not.toHaveBeenCalled();
    });

    it("reports a step its screen cannot perform, naming the shot", async () => {
      await render(
        <ScreenshotModeWrapper>
          <Text>app</Text>
        </ScreenshotModeWrapper>
      );
      await film("qibla");
      await act(() => jest.runOnlyPendingTimers());
      await act(async () => {});

      expect(announceScreenshotReady).toHaveBeenLastCalledWith(
        expect.objectContaining({
          stage: SCREENSHOT_STAGE.STEPS_FAILED,
          error: "shot page-turn: qibla cannot next-page",
        })
      );
      expect(mockTurn).not.toHaveBeenCalled();
    });
  });
});
