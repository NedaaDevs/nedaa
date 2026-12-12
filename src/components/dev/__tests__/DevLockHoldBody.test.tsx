import { AccessibilityInfo, Platform } from "react-native";
import { screen, userEvent } from "@testing-library/react-native";

import DevLockHoldBody from "@/components/dev/DevLockHoldBody";
import { LOCK_HOLD_DEFAULT_SECONDS, LOCK_HOLD_MAX_SECONDS } from "@/constants/DevLockHold";
import { PlatformType } from "@/enums/app";
import { renderWithTheme } from "@/test-helpers/theme";
import type { LockHoldRunner } from "@/utils/lockHolder";

jest.mock("react-native-safe-area-context", () => ({
  ...jest.requireActual("react-native-safe-area-context"),
  useSafeAreaInsets: () => ({ top: 0, right: 0, bottom: 0, left: 0 }),
}));

// Runners that never settle keep a hold running for the whole test.
const mockRunner = jest.fn<ReturnType<LockHoldRunner>, Parameters<LockHoldRunner>>(
  () => new Promise<void>(() => {})
);
jest.mock("@/services/dev-lock-hold", () => {
  const { createLockHolder: create } =
    jest.requireActual<typeof import("@/utils/lockHolder")>("@/utils/lockHolder");
  const { LOCK_HOLD_ACTION: ACTION } =
    jest.requireActual<typeof import("@/constants/DevLockHold")>("@/constants/DevLockHold");
  return {
    lockHolder: create({
      [ACTION.ALARM_DB]: (seconds: number) => mockRunner(seconds),
      [ACTION.PRAYER_DB]: (seconds: number) => mockRunner(seconds),
    }),
  };
});

const ALARM_LABEL = "Hold alarm DB lock";
const PRAYER_LABEL = "Hold prayer DB lock";

beforeEach(() => mockRunner.mockClear());

describe("DevLockHoldBody", () => {
  it("says the hold is iOS only on Android and offers nothing to run", async () => {
    jest.replaceProperty(Platform, "OS", PlatformType.ANDROID);
    await renderWithTheme(<DevLockHoldBody />);

    expect(screen.getByText(/iOS only/)).toBeOnTheScreen();
    expect(screen.queryAllByRole("button")).toHaveLength(0);
    expect(mockRunner).not.toHaveBeenCalled();
  });

  it("holds once on iOS, says the state line, and refuses a second tap while holding", async () => {
    jest.replaceProperty(Platform, "OS", PlatformType.IOS);
    const announce = jest.spyOn(AccessibilityInfo, "announceForAccessibility");
    const user = userEvent.setup();
    await renderWithTheme(<DevLockHoldBody />);
    expect(screen.getByText("State: idle")).toBeOnTheScreen();
    expect(announce).not.toHaveBeenCalled();
    expect(screen.getByText(/alarm database writes fail/i)).toBeOnTheScreen();
    expect(screen.getByText(/every nedaa\.db call, reads included/i)).toBeOnTheScreen();
    expect(screen.getByText(`Seconds (1-${LOCK_HOLD_MAX_SECONDS})`)).toBeOnTheScreen();

    await user.press(screen.getByRole("button", { name: ALARM_LABEL }));
    expect(mockRunner).toHaveBeenCalledWith(LOCK_HOLD_DEFAULT_SECONDS);
    const holdingLine = /^State: holding since \d\d:\d\d:\d\d$/;
    expect(screen.getByText(holdingLine)).toBeOnTheScreen();
    // VoiceOver hears the same line the screen shows.
    expect(announce).toHaveBeenCalledWith(expect.stringMatching(holdingLine));
    expect(screen.getByRole("button", { name: PRAYER_LABEL })).toBeDisabled();

    await user.press(screen.getByRole("button", { name: PRAYER_LABEL }));
    expect(mockRunner).toHaveBeenCalledTimes(1);
  });
});
