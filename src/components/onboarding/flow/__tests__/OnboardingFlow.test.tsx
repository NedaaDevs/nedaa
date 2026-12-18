import { Profiler } from "react";
import { AccessibilityInfo, BackHandler } from "react-native";
import { act, fireEvent, screen, userEvent } from "@testing-library/react-native";
import { useSharedValue, withTiming } from "react-native-reanimated";

import { OnboardingFlow } from "@/components/onboarding/flow/OnboardingFlow";
import { enterOffset } from "@/components/onboarding/flow/StepTransition";
import {
  ONBOARDING_LOADING_DELAY_MS,
  ONBOARDING_PART,
  ONBOARDING_PATH,
  ONBOARDING_STEP as S,
  STEP_DIRECTION,
  STEP_LOCK_MS,
  STEP_MOTION,
  type OnboardingStepId,
} from "@/constants/Onboarding";
import { RTLProvider } from "@/contexts/RTLContext";
import { AppLocale } from "@/enums/app";
import i18n from "@/localization/i18n";
import { UPGRADE_PATH_STATE } from "@/constants/UpgradePath";
import { useAppStore } from "@/stores/app";
import { controlProblems } from "@/test-helpers/controls";
import { HAPTIC_FEEDBACK } from "@/constants/Haptics";
import { clearHaptics, firedHaptics } from "@/test-helpers/hapticMock";
import {
  currentStep,
  layOutHeading,
  propsOf,
  resetStepStubs,
} from "@/test-helpers/onboardingStepStubs";
import { renderWithTheme } from "@/test-helpers/theme";

// The transition's starting values show as the shared values it creates.
jest.mock("react-native-reanimated", () => {
  const actual = jest.requireActual("@/test-helpers/reanimatedMock");
  return { __esModule: true, ...actual, useSharedValue: jest.fn(actual.useSharedValue) };
});
jest.mock("react-native-safe-area-context", () =>
  jest.requireActual("@/test-helpers/safeAreaMock")
);
let mockReduced = false;
jest.mock("@gorhom/bottom-sheet", () => jest.requireActual("@/test-helpers/bottomSheetMock"));
jest.mock("@/hooks/useReducedMotion", () => ({ useReducedMotion: () => mockReduced }));
jest.mock("@/utils/measureInWindow", () => ({ measureInWindow: () => Promise.resolve(null) }));
jest.mock("@/hooks/useHaptic", () => jest.requireActual("@/test-helpers/hapticMock"));

const STUB_PRIMARY = "stub primary";
let mockSkyMounts = 0;
let mockColumn: OnboardingStepId[] | null = null;
let mockLoadingRenders = 0;

jest.mock("@/components/onboarding/flow/OnboardingLoading", () => {
  const { createElement: h } = jest.requireActual("react");
  const { OnboardingLoading } = jest.requireActual(
    "@/components/onboarding/flow/OnboardingLoading"
  );
  const CountedLoading = () => {
    mockLoadingRenders += 1;
    return h(OnboardingLoading);
  };
  return { OnboardingLoading: CountedLoading };
});

jest.mock("@/components/ui/sky-background", () => {
  const { createElement: h, Fragment, useEffect } = jest.requireActual("react");
  const SkyBackgroundStub = ({ children }: { children?: unknown }) => {
    useEffect(() => {
      mockSkyMounts += 1;
    }, []);
    return h(Fragment, null, children);
  };
  return {
    ...jest.requireActual("@/components/ui/sky-background"),
    SkyBackground: SkyBackgroundStub,
  };
});
jest.mock("@/components/onboarding/flow/useOnboardingColumn", () => ({
  ...jest.requireActual("@/components/onboarding/flow/useOnboardingColumn"),
  useOnboardingColumn: () => mockColumn,
}));
jest.mock("@/components/onboarding/flow/steps", () =>
  jest.requireActual("@/test-helpers/onboardingStepStubs")
);

const t = i18n.t.bind(i18n);
let mockNow = 0;
/** Lets the step-change lock expire, as a slow second tap would. */
const afterTheLock = () => {
  mockNow += STEP_LOCK_MS;
};
const press = async (testID: string) => {
  await userEvent.press(screen.getByTestId(testID));
  afterTheLock();
};
/** Welcome draws no frame controls; its own button calls onNext. */
const leaveWelcome = async () => {
  await act(async () => propsOf(S.WELCOME).onNext());
  afterTheLock();
};
const progressText = () =>
  screen.getByTestId(ONBOARDING_PART.PROGRESS, { includeHiddenElements: true });
/** The entry a newly mounted step plays, over the move's duration. */
const expectEntry = (ms: number) =>
  expect(withTiming).toHaveBeenCalledWith(0, expect.objectContaining({ duration: ms }));
/** VoiceOver's escape gesture on the frame. */
const escape = () =>
  act(async () => {
    // userEvent has no accessibility actions, so the escape gesture is fired.
    fireEvent(
      screen.getByTestId(ONBOARDING_PART.FRAME, { includeHiddenElements: true }),
      "accessibilityEscape"
    );
  });
const BAR_PARTS = [
  ONBOARDING_PART.SKIP,
  ONBOARDING_PART.BACK,
  ONBOARDING_PART.CONTINUE,
  ONBOARDING_PART.PROGRESS,
  ONBOARDING_PART.PROGRESS_FILL,
];
/** Neither bar is drawn: no brand, skip, back, continue or progress. */
const expectBareFrame = () => {
  for (const id of BAR_PARTS) {
    expect(screen.queryByTestId(id, { includeHiddenElements: true })).toBeNull();
  }
  expect(screen.queryByText(t("brand.name"))).toBeNull();
};
const realSetIsFirstRun = useAppStore.getState().setIsFirstRun;
/** Captures the flow's Android back handler; the press returns its answer. */
const hardwareBack = () => {
  const handlers: (() => boolean | null | undefined)[] = [];
  jest.spyOn(BackHandler, "addEventListener").mockImplementation((_, handler) => {
    handlers.push(handler as () => boolean | null | undefined);
    return { remove: () => {} };
  });
  return async () => {
    let handled: boolean | null | undefined;
    await act(async () => {
      handled = handlers.at(-1)?.();
    });
    return handled;
  };
};

describe("OnboardingFlow", () => {
  beforeEach(async () => {
    await act(() => i18n.changeLanguage(AppLocale.EN));
    useAppStore.setState({
      isFirstRun: true,
      onboardingStep: null,
      onboardingCounted: null,
      locale: AppLocale.EN,
    });
    mockColumn = [S.WELCOME, S.CITY, S.TIMES, S.ALERTS];
    mockSkyMounts = 0;
    mockReduced = false;
    mockLoadingRenders = 0;
    clearHaptics();
    mockNow = 1_000;
    jest.spyOn(Date, "now").mockImplementation(() => mockNow);
    resetStepStubs();
  });
  afterEach(async () => {
    jest.restoreAllMocks();
    // The flow is still mounted here and reads this action.
    await act(async () => useAppStore.setState({ setIsFirstRun: realSetIsFirstRun }));
  });

  describe("while the column is read", () => {
    /** The column still unread when the loading delay ends. */
    const pastTheDelay = () =>
      act(() => jest.advanceTimersByTimeAsync(ONBOARDING_LOADING_DELAY_MS));

    beforeEach(() => {
      // Date stays real: the step lock reads the spied Date.now.
      jest.useFakeTimers({ doNotFake: ["Date"] });
      mockColumn = null;
    });
    afterEach(() => {
      jest.useRealTimers();
    });

    it("shows the bare sky, not the loading state, before the delay", async () => {
      await renderWithTheme(<OnboardingFlow path={ONBOARDING_PATH.FIRST_RUN} />);
      await act(() => jest.advanceTimersByTimeAsync(ONBOARDING_LOADING_DELAY_MS - 1));

      expect(screen.queryByTestId(ONBOARDING_PART.LOADING)).toBeNull();
      expect(screen.queryByTestId(ONBOARDING_PART.CONTINUE)).toBeNull();
      expect(mockLoadingRenders).toBe(0);
      expect(mockSkyMounts).toBe(1);
    });

    it("never draws the loading state for a column read before the delay", async () => {
      const view = await renderWithTheme(<OnboardingFlow path={ONBOARDING_PATH.FIRST_RUN} />);
      await act(() => jest.advanceTimersByTimeAsync(ONBOARDING_LOADING_DELAY_MS - 1));

      mockColumn = [S.WELCOME, S.CITY, S.TIMES];
      await view.rerender(<OnboardingFlow path={ONBOARDING_PATH.FIRST_RUN} />);
      await act(() => jest.advanceTimersByTimeAsync(ONBOARDING_LOADING_DELAY_MS * 2));

      expect(currentStep()).toBe(S.WELCOME);
      expect(mockLoadingRenders).toBe(0);
    });

    it("shows the loading state over the sky once the delay passes", async () => {
      await renderWithTheme(<OnboardingFlow path={ONBOARDING_PATH.FIRST_RUN} />);
      await pastTheDelay();

      expect(screen.getByTestId(ONBOARDING_PART.LOADING)).toHaveAccessibleName(
        t("onboarding.loading")
      );
      expect(screen.getByTestId(ONBOARDING_PART.LOADING_SPINNER)).toBeTruthy();
      expect(screen.queryByTestId(ONBOARDING_PART.CONTINUE)).toBeNull();
      expect(mockSkyMounts).toBe(1);
    });

    it("speaks the loading state as one element", async () => {
      await renderWithTheme(<OnboardingFlow path={ONBOARDING_PATH.FIRST_RUN} />);
      await pastTheDelay();

      expect(screen.getAllByLabelText(t("onboarding.loading"))).toHaveLength(1);
      expect(screen.getByRole("progressbar")).toHaveAccessibleName(t("onboarding.loading"));
    });

    it("keeps the loading icon still under Reduce Motion", async () => {
      mockReduced = true;
      await renderWithTheme(<OnboardingFlow path={ONBOARDING_PATH.FIRST_RUN} />);
      await pastTheDelay();

      expect(screen.getByTestId(ONBOARDING_PART.LOADING)).toBeTruthy();
      expect(screen.queryByTestId(ONBOARDING_PART.LOADING_SPINNER)).toBeNull();
    });

    it("replaces a shown loading state with the first step on the same sky", async () => {
      const view = await renderWithTheme(<OnboardingFlow path={ONBOARDING_PATH.FIRST_RUN} />);
      await pastTheDelay();
      expect(screen.getByTestId(ONBOARDING_PART.LOADING)).toBeTruthy();

      mockColumn = [S.WELCOME, S.CITY, S.TIMES];
      await view.rerender(<OnboardingFlow path={ONBOARDING_PATH.FIRST_RUN} />);

      expect(screen.queryByTestId(ONBOARDING_PART.LOADING)).toBeNull();
      expect(currentStep()).toBe(S.WELCOME);
      expect(mockSkyMounts).toBe(1);
    });
  });

  it("advances and goes back one step at a time", async () => {
    await renderWithTheme(<OnboardingFlow path={ONBOARDING_PATH.FIRST_RUN} />);

    await leaveWelcome();
    expect(currentStep()).toBe(S.CITY);
    await press(ONBOARDING_PART.BACK);
    expect(currentStep()).toBe(S.WELCOME);
  });

  // The step-change lock absorbs a second tap that lands during the move.
  it("moves once for a double tap, and again after the step settles", async () => {
    useAppStore.setState({ onboardingStep: S.CITY });
    await renderWithTheme(<OnboardingFlow path={ONBOARDING_PATH.FIRST_RUN} />);

    await userEvent.press(screen.getByTestId(ONBOARDING_PART.CONTINUE));
    await userEvent.press(screen.getByTestId(ONBOARDING_PART.CONTINUE));
    expect(currentStep()).toBe(S.TIMES);

    afterTheLock();
    await userEvent.press(screen.getByTestId(ONBOARDING_PART.CONTINUE));
    expect(currentStep()).toBe(S.ALERTS);
  });

  it("saves the furthest step and never lowers it on back", async () => {
    await renderWithTheme(<OnboardingFlow path={ONBOARDING_PATH.FIRST_RUN} />);
    await leaveWelcome();
    await press(ONBOARDING_PART.CONTINUE);
    expect(useAppStore.getState().onboardingStep).toBe(S.TIMES);

    await press(ONBOARDING_PART.BACK);

    expect(currentStep()).toBe(S.CITY);
    expect(useAppStore.getState().onboardingStep).toBe(S.TIMES);
  });

  it("resumes at the saved step", async () => {
    useAppStore.setState({ onboardingStep: S.TIMES });
    await renderWithTheme(<OnboardingFlow path={ONBOARDING_PATH.FIRST_RUN} />);

    expect(currentStep()).toBe(S.TIMES);
  });

  it("holds back and skip while the step is busy, but not the step's own onNext", async () => {
    useAppStore.setState({ onboardingStep: S.CITY });
    await renderWithTheme(<OnboardingFlow path={ONBOARDING_PATH.FIRST_RUN} />);
    await act(async () => propsOf(S.CITY).setBusy(true));

    await press(ONBOARDING_PART.BACK);
    await press(ONBOARDING_PART.SKIP);
    expect(currentStep()).toBe(S.CITY);

    await act(async () => propsOf(S.CITY).onNext());
    expect(currentStep()).toBe(S.TIMES);
  });

  it("Android back moves back, is held while busy, and leaves on the first step", async () => {
    const backPress = hardwareBack();
    useAppStore.setState({ onboardingStep: S.CITY });
    await renderWithTheme(<OnboardingFlow path={ONBOARDING_PATH.FIRST_RUN} />);

    await act(async () => propsOf(S.CITY).setBusy(true));
    expect(await backPress()).toBe(true);
    afterTheLock();
    expect(currentStep()).toBe(S.CITY);

    await act(async () => propsOf(S.CITY).setBusy(false));
    expect(await backPress()).toBe(true);
    afterTheLock();
    expect(currentStep()).toBe(S.WELCOME);
    expect(await backPress()).toBe(false);
  });

  // Alerts allowed in Settings since the app closed: the saved step is gone.
  it("resumes a saved step the column lacks at the next one, with back to the one before", async () => {
    mockColumn = [S.WELCOME, S.CITY, S.TIMES, S.ALARMS];
    useAppStore.setState({ onboardingStep: S.ALERTS });
    await renderWithTheme(<OnboardingFlow path={ONBOARDING_PATH.FIRST_RUN} />);

    expect(currentStep()).toBe(S.ALARMS);
    await press(ONBOARDING_PART.BACK);
    expect(currentStep()).toBe(S.TIMES);
  });

  it("lets a step's own primary replace Continue", async () => {
    useAppStore.setState({ onboardingStep: S.CITY });
    await renderWithTheme(<OnboardingFlow path={ONBOARDING_PATH.FIRST_RUN} />);
    const onPress = jest.fn();
    await act(async () => propsOf(S.CITY).setPrimary({ label: STUB_PRIMARY, onPress }));

    await press(ONBOARDING_PART.CONTINUE);

    expect(onPress).toHaveBeenCalledTimes(1);
    expect(currentStep()).toBe(S.CITY);
  });

  it("waits and gives the step's primary back under one label", async () => {
    useAppStore.setState({ onboardingStep: S.CITY });
    await renderWithTheme(<OnboardingFlow path={ONBOARDING_PATH.FIRST_RUN} />);
    const onPress = jest.fn();
    const own = { label: STUB_PRIMARY, onPress };
    const main = () => screen.getByTestId(ONBOARDING_PART.CONTINUE);

    await act(async () => propsOf(S.CITY).setPrimary(own));
    expect(main()).not.toBeBusy();

    await act(async () => propsOf(S.CITY).setPrimary({ ...own, busy: true }));
    expect(main()).toBeBusy();
    await press(ONBOARDING_PART.CONTINUE);
    expect(onPress).not.toHaveBeenCalled();

    await act(async () => propsOf(S.CITY).setPrimary(own));
    expect(main()).not.toBeBusy();
    await press(ONBOARDING_PART.CONTINUE);
    expect(onPress).toHaveBeenCalledTimes(1);
  });

  it("hides Continue for the step that asked, keeps Back, and shows it again on a step change", async () => {
    useAppStore.setState({ onboardingStep: S.CITY });
    await renderWithTheme(<OnboardingFlow path={ONBOARDING_PATH.FIRST_RUN} />);

    await act(async () => propsOf(S.CITY).setPrimaryHidden(true));
    expect(screen.queryByTestId(ONBOARDING_PART.CONTINUE)).toBeNull();
    expect(screen.getByTestId(ONBOARDING_PART.BACK)).toBeOnTheScreen();

    await act(async () => propsOf(S.CITY).onNext());
    afterTheLock();
    expect(currentStep()).toBe(S.TIMES);
    expect(screen.getByTestId(ONBOARDING_PART.CONTINUE)).toBeOnTheScreen();

    await press(ONBOARDING_PART.BACK);
    expect(currentStep()).toBe(S.CITY);
    expect(screen.getByTestId(ONBOARDING_PART.CONTINUE)).toBeOnTheScreen();
  });

  // Skip on a counted step opens Today.
  it("holds Skip while busy and during the step lock, then opens Today once", async () => {
    const end = jest.fn(realSetIsFirstRun);
    useAppStore.setState({ onboardingStep: S.CITY, setIsFirstRun: end });
    await renderWithTheme(<OnboardingFlow path={ONBOARDING_PATH.FIRST_RUN} />);
    const tapSkip = () => userEvent.press(screen.getByTestId(ONBOARDING_PART.SKIP));
    await userEvent.press(screen.getByTestId(ONBOARDING_PART.CONTINUE));
    expect(currentStep()).toBe(S.TIMES);

    await tapSkip();
    expect(end).not.toHaveBeenCalled();

    afterTheLock();
    await act(async () => propsOf(S.TIMES).setBusy(true));
    await tapSkip();
    expect(end).not.toHaveBeenCalled();

    await act(async () => propsOf(S.TIMES).setBusy(false));
    await tapSkip();
    await tapSkip();
    expect(end).toHaveBeenCalledTimes(1);
    expect(end).toHaveBeenCalledWith(false);
  });

  it("ends the first run from the last step's own button", async () => {
    useAppStore.setState({ onboardingStep: S.ALERTS });
    await renderWithTheme(<OnboardingFlow path={ONBOARDING_PATH.FIRST_RUN} />);

    await act(async () => propsOf(S.ALERTS).onNext());

    expect(useAppStore.getState().isFirstRun).toBe(false);
  });

  it("ignores the last step's button during the step lock, then ends the first run once", async () => {
    const end = jest.fn(realSetIsFirstRun);
    useAppStore.setState({ onboardingStep: S.TIMES, setIsFirstRun: end });
    await renderWithTheme(<OnboardingFlow path={ONBOARDING_PATH.FIRST_RUN} />);
    await userEvent.press(screen.getByTestId(ONBOARDING_PART.CONTINUE));
    expect(currentStep()).toBe(S.ALERTS);

    await act(async () => propsOf(S.ALERTS).onNext());
    expect(end).not.toHaveBeenCalled();

    afterTheLock();
    await act(async () => {
      propsOf(S.ALERTS).onNext();
      propsOf(S.ALERTS).onNext();
    });
    expect(end).toHaveBeenCalledTimes(1);
    expect(end).toHaveBeenCalledWith(false);
  });

  it("taps light on a step change", async () => {
    useAppStore.setState({ onboardingStep: S.CITY });
    await renderWithTheme(<OnboardingFlow path={ONBOARDING_PATH.FIRST_RUN} />);

    await press(ONBOARDING_PART.CONTINUE);

    expect(currentStep()).toBe(S.TIMES);
    expect(firedHaptics()).toEqual([HAPTIC_FEEDBACK.LIGHT]);
  });

  it("lets Android back through while it is leaving", async () => {
    const backPress = hardwareBack();
    useAppStore.setState({ onboardingStep: S.CITY });
    await renderWithTheme(<OnboardingFlow path={ONBOARDING_PATH.FIRST_RUN} leaving />);

    expect(await backPress()).toBe(false);
    expect(currentStep()).toBe(S.CITY);
  });

  describe("a step's own back", () => {
    it("takes the frame's Back, Android back and the escape gesture while it is set", async () => {
      const backPress = hardwareBack();
      useAppStore.setState({ onboardingStep: S.CITY });
      await renderWithTheme(<OnboardingFlow path={ONBOARDING_PATH.FIRST_RUN} />);
      const toParent = jest.fn();
      await act(async () => propsOf(S.CITY).setBack(toParent));

      await press(ONBOARDING_PART.BACK);
      expect(await backPress()).toBe(true);
      await escape();

      expect(toParent).toHaveBeenCalledTimes(3);
      expect(currentStep()).toBe(S.CITY);
    });

    it("gives every back to the flow once it is cleared", async () => {
      const backPress = hardwareBack();
      useAppStore.setState({ onboardingStep: S.TIMES });
      await renderWithTheme(<OnboardingFlow path={ONBOARDING_PATH.FIRST_RUN} />);
      const toParent = jest.fn();
      await act(async () => propsOf(S.TIMES).setBack(toParent));
      await act(async () => propsOf(S.TIMES).setBack(null));

      await press(ONBOARDING_PART.BACK);
      expect(currentStep()).toBe(S.CITY);
      expect(await backPress()).toBe(true);
      afterTheLock();
      expect(currentStep()).toBe(S.WELCOME);
      expect(toParent).not.toHaveBeenCalled();
    });

    it("is dropped on a step change", async () => {
      useAppStore.setState({ onboardingStep: S.CITY });
      await renderWithTheme(<OnboardingFlow path={ONBOARDING_PATH.FIRST_RUN} />);
      const toParent = jest.fn();
      await act(async () => propsOf(S.CITY).setBack(toParent));

      await act(async () => propsOf(S.CITY).onNext());
      afterTheLock();
      await press(ONBOARDING_PART.BACK);
      expect(currentStep()).toBe(S.CITY);
      // Back on the step that set it reaches a claim only if never dropped.
      await press(ONBOARDING_PART.BACK);

      expect(currentStep()).toBe(S.WELCOME);
      expect(toParent).not.toHaveBeenCalled();
    });
  });

  describe("the frame around a counted step", () => {
    it("gives every control a role, a name and a 44pt target", async () => {
      useAppStore.setState({ onboardingStep: S.CITY });
      await renderWithTheme(<OnboardingFlow path={ONBOARDING_PATH.FIRST_RUN} />);

      expect(screen.getByTestId(ONBOARDING_PART.CONTINUE)).toBeOnTheScreen();
      expect(controlProblems()).toEqual([]);
    });

    it("moves back on VoiceOver's escape gesture", async () => {
      useAppStore.setState({ onboardingStep: S.CITY });
      await renderWithTheme(<OnboardingFlow path={ONBOARDING_PATH.FIRST_RUN} />);

      await escape();

      expect(currentStep()).toBe(S.WELCOME);
    });

    it("draws the count with digits of one width", async () => {
      useAppStore.setState({ onboardingStep: S.CITY });
      await renderWithTheme(<OnboardingFlow path={ONBOARDING_PATH.FIRST_RUN} />);

      expect(progressText()).toHaveStyle({ fontVariant: ["tabular-nums"] });
    });
  });

  // A late onNext from a step already left must not move the user.
  it("ignores a request from a step the user has left", async () => {
    useAppStore.setState({ onboardingStep: S.CITY });
    await renderWithTheme(<OnboardingFlow path={ONBOARDING_PATH.FIRST_RUN} />);
    const left = propsOf(S.CITY);

    await press(ONBOARDING_PART.CONTINUE);
    await press(ONBOARDING_PART.CONTINUE);
    expect(currentStep()).toBe(S.ALERTS);
    await act(async () => left.onNext());

    expect(currentStep()).toBe(S.ALERTS);
  });

  describe("the direction of a move", () => {
    const { FORWARD, BACK } = STEP_DIRECTION;

    // The language page leaves the column while it shows; its next step plays forward.
    it("comes from the order: a column move forward after a Back plays forward", async () => {
      mockColumn = [S.WELCOME, S.LANGUAGE, S.CITY, S.TIMES];
      useAppStore.setState({ onboardingStep: S.CITY });
      const view = await renderWithTheme(<OnboardingFlow path={ONBOARDING_PATH.FIRST_RUN} />);
      await press(ONBOARDING_PART.BACK);
      expect(currentStep()).toBe(S.LANGUAGE);
      jest.mocked(useSharedValue).mockClear();

      jest.mocked(withTiming).mockClear();
      mockColumn = [S.WELCOME, S.CITY, S.TIMES];
      await view.rerender(<OnboardingFlow path={ONBOARDING_PATH.FIRST_RUN} />);

      expect(currentStep()).toBe(S.CITY);
      expect(useSharedValue).toHaveBeenCalledWith(enterOffset(FORWARD, false));
      expect(useSharedValue).not.toHaveBeenCalledWith(enterOffset(BACK, false));
      expectEntry(STEP_MOTION.FORWARD_MS);
    });

    it("plays back for a Back, and forward for Continue", async () => {
      useAppStore.setState({ onboardingStep: S.TIMES });
      await renderWithTheme(<OnboardingFlow path={ONBOARDING_PATH.FIRST_RUN} />);

      jest.mocked(useSharedValue).mockClear();
      jest.mocked(withTiming).mockClear();
      await press(ONBOARDING_PART.BACK);
      expect(useSharedValue).toHaveBeenCalledWith(enterOffset(BACK, false));
      expectEntry(STEP_MOTION.BACK_MS);

      jest.mocked(useSharedValue).mockClear();
      jest.mocked(withTiming).mockClear();
      await press(ONBOARDING_PART.CONTINUE);
      expect(useSharedValue).toHaveBeenCalledWith(enterOffset(FORWARD, false));
      expectEntry(STEP_MOTION.FORWARD_MS);
    });
  });

  describe("Welcome is bare and uncounted", () => {
    it("draws no brand, skip, back, continue or progress on Welcome", async () => {
      await renderWithTheme(<OnboardingFlow path={ONBOARDING_PATH.FIRST_RUN} />);

      expect(currentStep()).toBe(S.WELCOME);
      expectBareFrame();
    });

    it("counts the steps after Welcome; the last is N of N", async () => {
      await renderWithTheme(<OnboardingFlow path={ONBOARDING_PATH.FIRST_RUN} />);
      const place = (current: number) => t("onboarding.progress", { current, total: 3 });

      await leaveWelcome();
      expect(progressText()).toHaveTextContent(place(1));
      await press(ONBOARDING_PART.CONTINUE);
      expect(progressText()).toHaveTextContent(place(2));
      await press(ONBOARDING_PART.CONTINUE);
      expect(progressText()).toHaveTextContent(place(3));
    });

    it("hands the step the same numbers, and Welcome none", async () => {
      await renderWithTheme(<OnboardingFlow path={ONBOARDING_PATH.FIRST_RUN} />);
      expect(propsOf(S.WELCOME).progress).toBe("");

      await leaveWelcome();
      await press(ONBOARDING_PART.CONTINUE);
      await press(ONBOARDING_PART.CONTINUE);

      expect(propsOf(S.CITY).progress).toBe(t("onboarding.progress", { current: 1, total: 3 }));
      expect(propsOf(S.TIMES).progress).toBe(t("onboarding.progress", { current: 2, total: 3 }));
      expect(propsOf(S.ALERTS).progress).toBe(t("onboarding.progress", { current: 3, total: 3 }));
    });

    it("fills the bar by the counted place", async () => {
      mockColumn = [S.WELCOME, S.CITY, S.TIMES];
      await renderWithTheme(<OnboardingFlow path={ONBOARDING_PATH.FIRST_RUN} />);

      const fill = () =>
        screen.getByTestId(ONBOARDING_PART.PROGRESS_FILL, { includeHiddenElements: true });

      await leaveWelcome();
      expect(fill()).toHaveStyle({ width: "50%" });
      await press(ONBOARDING_PART.CONTINUE);
      expect(fill()).toHaveStyle({ width: "100%" });
    });

    it("brings the frame in after Welcome and takes it away on the way back", async () => {
      await renderWithTheme(<OnboardingFlow path={ONBOARDING_PATH.FIRST_RUN} />);

      await leaveWelcome();
      expect(screen.getByTestId(ONBOARDING_PART.SKIP)).toBeOnTheScreen();
      expect(screen.getByTestId(ONBOARDING_PART.BACK)).toBeOnTheScreen();
      expect(screen.getByTestId(ONBOARDING_PART.CONTINUE)).toBeOnTheScreen();
      expect(screen.getByText(t("brand.name"))).toBeOnTheScreen();

      await press(ONBOARDING_PART.BACK);

      expect(currentStep()).toBe(S.WELCOME);
      expect(screen.queryByTestId(ONBOARDING_PART.BACK)).toBeNull();
      expect(screen.queryByTestId(ONBOARDING_PART.CONTINUE)).toBeNull();
      expect(screen.queryByTestId(ONBOARDING_PART.SKIP)).toBeNull();
    });

    it("draws the opening step in place, with no entry animation", async () => {
      jest.mocked(useSharedValue).mockClear();
      jest.mocked(withTiming).mockClear();
      await renderWithTheme(<OnboardingFlow path={ONBOARDING_PATH.FIRST_RUN} />);

      expect(currentStep()).toBe(S.WELCOME);
      expect(useSharedValue).not.toHaveBeenCalledWith(enterOffset(STEP_DIRECTION.FORWARD, false));
      expect(withTiming).not.toHaveBeenCalled();
    });

    it("slides the first counted step in from the reading start, inside the frame", async () => {
      await renderWithTheme(<OnboardingFlow path={ONBOARDING_PATH.FIRST_RUN} />);
      const welcome = screen.getByTestId(ONBOARDING_PART.TRANSITION);
      jest.mocked(useSharedValue).mockClear();
      jest.mocked(withTiming).mockClear();

      await leaveWelcome();

      // A new transition per step: the old one never takes the next step.
      expect(screen.getByTestId(ONBOARDING_PART.TRANSITION)).not.toBe(welcome);
      expect(useSharedValue).toHaveBeenCalledWith(enterOffset(STEP_DIRECTION.FORWARD, false));
      expectEntry(STEP_MOTION.FORWARD_MS);
      expect(screen.getByTestId(ONBOARDING_PART.CONTINUE)).toBeOnTheScreen();
    });
  });

  // A heading mounted in this commit may have no native view for the event yet.
  it("moves reader focus to the new step's heading once it is laid out", async () => {
    const focus = jest
      .spyOn(AccessibilityInfo, "sendAccessibilityEvent")
      .mockImplementation(() => {});
    await renderWithTheme(<OnboardingFlow path={ONBOARDING_PATH.FIRST_RUN} />);
    await layOutHeading(S.WELCOME);
    focus.mockClear();

    await leaveWelcome();
    expect(focus).not.toHaveBeenCalled();
    await layOutHeading(S.CITY);
    await layOutHeading(S.CITY);

    expect(focus).toHaveBeenCalledTimes(1);
    expect(focus).toHaveBeenCalledWith(propsOf(S.CITY).headingRef.current, "focus");
  });

  it("focuses a step's heading again when the user comes back to it", async () => {
    const focus = jest
      .spyOn(AccessibilityInfo, "sendAccessibilityEvent")
      .mockImplementation(() => {});
    useAppStore.setState({ onboardingStep: S.CITY });
    await renderWithTheme(<OnboardingFlow path={ONBOARDING_PATH.FIRST_RUN} />);
    await layOutHeading(S.CITY);
    await press(ONBOARDING_PART.CONTINUE);
    await layOutHeading(S.TIMES);
    focus.mockClear();

    await press(ONBOARDING_PART.BACK);
    await layOutHeading(S.CITY);

    expect(focus).toHaveBeenCalledTimes(1);
    expect(focus).toHaveBeenCalledWith(propsOf(S.CITY).headingRef.current, "focus");
  });

  // A language change flips the enter side without remounting the sky.
  it("enters the next step from the new reading start after a language change, on one sky", async () => {
    await renderWithTheme(
      <RTLProvider>
        <OnboardingFlow path={ONBOARDING_PATH.FIRST_RUN} />
      </RTLProvider>
    );
    jest.mocked(withTiming).mockClear();

    await act(async () => useAppStore.setState({ locale: AppLocale.AR }));
    expect(withTiming).not.toHaveBeenCalled();
    jest.mocked(useSharedValue).mockClear();

    await leaveWelcome();
    expect(useSharedValue).toHaveBeenCalledWith(enterOffset(STEP_DIRECTION.FORWARD, true));
    expectEntry(STEP_MOTION.FORWARD_MS);
    expect(mockSkyMounts).toBe(1);
  });

  describe("the upgrade path", () => {
    const UPGRADE = ONBOARDING_PATH.UPGRADE;
    const renderUpgrade = () => renderWithTheme(<OnboardingFlow path={UPGRADE} />);

    beforeEach(() => {
      useAppStore.setState({ isFirstRun: false, upgradePath: UPGRADE_PATH_STATE.PENDING });
      mockColumn = [S.WHATS_NEW, S.READER];
    });

    // An exit closes the path; the flow then fades out.
    it("draws nothing again when an exit writes the path's state", async () => {
      const commits = jest.fn();
      await renderWithTheme(
        <Profiler id="flow" onRender={commits}>
          <OnboardingFlow path={UPGRADE} />
        </Profiler>
      );
      commits.mockClear();

      await act(async () => useAppStore.getState().setUpgradePath(UPGRADE_PATH_STATE.DONE));

      expect(commits).not.toHaveBeenCalled();
    });

    it("hands each step the path it walks", async () => {
      await renderUpgrade();

      expect(propsOf(S.WHATS_NEW).path).toBe(UPGRADE);
    });
  });
});
