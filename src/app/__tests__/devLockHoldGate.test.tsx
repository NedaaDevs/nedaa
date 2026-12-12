import type { ReactElement } from "react";

// Records whether anything required the screen's body.
let mockBodyLoaded = false;
jest.mock("@/components/dev/DevLockHoldBody", () => {
  mockBodyLoaded = true;
  return { __esModule: true, default: () => null };
});
jest.mock("expo-router", () => ({ Redirect: () => null }));
let mockDebugEnabled = false;
jest.mock("@/stores/debugMode", () => ({
  useDebugModeStore: <T,>(select: (state: { isEnabled: boolean }) => T) =>
    select({ isEnabled: mockDebugEnabled }),
}));

// Each test loads the route afresh, so only what that test loads counts.
// eslint-disable-next-line @typescript-eslint/no-require-imports
const load = <T,>(path: string): T => require(path) as T;

beforeEach(() => {
  jest.resetModules();
  mockBodyLoaded = false;
});

describe("the lock-hold route", () => {
  it("goes home while debug mode is off and never loads its body", () => {
    mockDebugEnabled = false;
    const { Redirect } = load<typeof import("expo-router")>("expo-router");
    const { default: DevLockHold } =
      load<typeof import("@/app/dev-lock-hold")>("@/app/dev-lock-hold");
    const shown = DevLockHold() as ReactElement<{ href?: string }>;
    expect(shown.type).toBe(Redirect);
    expect(shown.props.href).toBe("/");
    expect(mockBodyLoaded).toBe(false);
  });

  it("loads its body while debug mode is on", () => {
    mockDebugEnabled = true;
    const { default: DevLockHold } =
      load<typeof import("@/app/dev-lock-hold")>("@/app/dev-lock-hold");
    DevLockHold();
    expect(mockBodyLoaded).toBe(true);
  });
});
