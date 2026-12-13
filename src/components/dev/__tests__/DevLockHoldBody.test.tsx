import { AccessibilityInfo, Platform } from "react-native";
import { act, screen, userEvent } from "@testing-library/react-native";

import DevLockHoldBody, {
  LOCK_HOLD_ACTION_COPY,
  LOCK_HOLD_STUCK_HINT,
} from "@/components/dev/DevLockHoldBody";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import {
  LOCK_HOLD_ACTION,
  LOCK_HOLD_DEFAULT_SECONDS,
  LOCK_HOLD_MAX_SECONDS,
} from "@/constants/DevLockHold";
import { PlatformType } from "@/enums/app";
import { renderWithTheme } from "@/test-helpers/theme";
import {
  createLockHolder,
  LockHoldStuckError,
  type LockHolder,
  type LockHoldRunner,
} from "@/utils/lockHolder";

jest.mock("react-native-safe-area-context", () =>
  jest.requireActual("@/test-helpers/safeAreaMock")
);
const mockHeader = jest.fn<null, [object]>(() => null);
jest.mock("@/components/ui/screen-header", () => ({
  ScreenHeader: (props: object) => mockHeader(props),
}));

// A hold runs until afterEach releases it, so no test starts mid-hold.
let mockRelease: (() => void) | null = null;
const mockRunner = jest.fn<ReturnType<LockHoldRunner>, Parameters<LockHoldRunner>>(
  () =>
    new Promise((resolve) => {
      mockRelease = () => resolve({ cutShort: false });
    })
);
// A fresh holder per test, so no state carries from one test to the next.
let mockHolder: LockHolder;
jest.mock("@/services/dev-lock-hold", () => ({
  get lockHolder() {
    return mockHolder;
  },
}));

const ALARM_LABEL = LOCK_HOLD_ACTION_COPY[LOCK_HOLD_ACTION.ALARM_DB].label;
const PRAYER_LABEL = LOCK_HOLD_ACTION_COPY[LOCK_HOLD_ACTION.PRAYER_DB].label;

beforeEach(() => {
  mockHolder = createLockHolder({
    [LOCK_HOLD_ACTION.ALARM_DB]: (seconds) => mockRunner(seconds),
    [LOCK_HOLD_ACTION.PRAYER_DB]: (seconds) => mockRunner(seconds),
  });
  mockRunner.mockClear();
  mockHeader.mockClear();
});

afterEach(async () => {
  mockRelease?.();
  mockRelease = null;
  // Lets the holder record the release before the next test reads it.
  await Promise.resolve();
});

describe("DevLockHoldBody", () => {
  it("says the hold is iOS only on Android and offers nothing to run", async () => {
    jest.replaceProperty(Platform, "OS", PlatformType.ANDROID);
    await renderWithTheme(<DevLockHoldBody />);

    expect(screen.getByText(/iOS only/)).toBeOnTheScreen();
    expect(screen.queryAllByRole("button")).toHaveLength(0);
    expect(mockRunner).not.toHaveBeenCalled();
  });

  // About lists the screen, so back falls back to About.
  it("has a header whose back control falls back to About", async () => {
    await renderWithTheme(<DevLockHoldBody />);
    expect(mockHeader).toHaveBeenCalledWith(
      expect.objectContaining({ back: { fallback: BACK_DESTINATION.SETTINGS_ABOUT } })
    );
  });

  it("holds once on iOS, says the state line, and refuses a second tap while holding", async () => {
    jest.replaceProperty(Platform, "OS", PlatformType.IOS);
    const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
    const user = userEvent.setup();
    await renderWithTheme(<DevLockHoldBody />);
    expect(screen.getByText("State: idle")).toBeOnTheScreen();
    expect(announce).not.toHaveBeenCalled();
    expect(screen.getByText(/alarm database writes fail/i)).toBeOnTheScreen();
    expect(screen.getByText(/every in-app nedaa\.db call, reads included/i)).toBeOnTheScreen();
    expect(screen.getByText(`Seconds (1-${LOCK_HOLD_MAX_SECONDS})`)).toBeOnTheScreen();

    await user.press(screen.getByRole("button", { name: ALARM_LABEL }));
    expect(mockRunner).toHaveBeenCalledWith(LOCK_HOLD_DEFAULT_SECONDS);
    const holdingLine = /^State: holding alarm DB since \d\d:\d\d:\d\d$/;
    expect(screen.getByText(holdingLine)).toBeOnTheScreen();
    // VoiceOver hears the same line the screen shows.
    expect(announce).toHaveBeenCalledWith(expect.stringMatching(holdingLine));
    expect(screen.getByRole("button", { name: PRAYER_LABEL })).toBeDisabled();

    await user.press(screen.getByRole("button", { name: PRAYER_LABEL }));
    expect(mockRunner).toHaveBeenCalledTimes(1);
  });

  it("keeps saying a stuck prayer DB after a later alarm hold", async () => {
    jest.replaceProperty(Platform, "OS", PlatformType.IOS);
    mockRunner.mockRejectedValueOnce(new LockHoldStuckError(new Error("disk I/O error")));
    const user = userEvent.setup();
    await renderWithTheme(<DevLockHoldBody />);
    const stuckLine = "prayer DB still locked: relaunch the app; writes since then are lost";

    await user.press(screen.getByRole("button", { name: PRAYER_LABEL }));
    expect(
      screen.getByText(/^State: prayer DB still locked: rollback failed at .*are lost$/)
    ).toBeOnTheScreen();
    expect(screen.getByText(stuckLine)).toBeOnTheScreen();
    const prayer = screen.getByRole("button", { name: PRAYER_LABEL });
    expect(prayer).toBeDisabled();
    expect(prayer.props.accessibilityHint).toBe(LOCK_HOLD_STUCK_HINT);

    await user.press(screen.getByRole("button", { name: ALARM_LABEL }));
    await act(async () => {
      mockRelease?.();
    });
    expect(screen.getByText(/^State: alarm DB released at/)).toBeOnTheScreen();
    expect(screen.getByText(stuckLine)).toBeOnTheScreen();
    expect(screen.getByRole("button", { name: PRAYER_LABEL })).toBeDisabled();
    expect(screen.getByRole("button", { name: ALARM_LABEL }).props.accessibilityHint).toBe(
      LOCK_HOLD_ACTION_COPY[LOCK_HOLD_ACTION.ALARM_DB].hint
    );
  });
});
