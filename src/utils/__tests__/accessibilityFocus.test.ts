import { requireOptionalNativeModule } from "expo";
import { AccessibilityInfo, findNodeHandle, Platform, type HostInstance } from "react-native";

import { PlatformType } from "@/enums/app";
import { focusOn, restoreFocusOn } from "@/utils/accessibilityFocus";

jest.mock("expo", () => ({ requireOptionalNativeModule: jest.fn() }));
jest.mock("react-native", () => ({
  AccessibilityInfo: { sendAccessibilityEvent: jest.fn() },
  findNodeHandle: jest.fn(),
  Platform: { OS: "ios" },
}));

afterEach(() => {
  jest.clearAllMocks();
  jest.restoreAllMocks();
});

it("sends focus to a node and ignores a missing one", () => {
  const send = jest.spyOn(AccessibilityInfo, "sendAccessibilityEvent").mockImplementation(() => {});
  const node = {} as HostInstance;

  focusOn(node);
  focusOn(null);
  focusOn(undefined);

  expect(send).toHaveBeenCalledTimes(1);
  expect(send).toHaveBeenCalledWith(node, "focus");
  send.mockRestore();
});

it("uses Android accessibility focus to restore the opener", () => {
  jest.replaceProperty(Platform, "OS", PlatformType.ANDROID);
  const restoreFocus = jest.fn().mockResolvedValue(undefined);
  jest.mocked(requireOptionalNativeModule).mockReturnValue({ restoreFocus });
  jest.mocked(findNodeHandle).mockReturnValue(42);
  const node = {} as HostInstance;

  restoreFocusOn(node);

  expect(findNodeHandle).toHaveBeenCalledWith(node);
  expect(restoreFocus).toHaveBeenCalledWith(42);
  expect(AccessibilityInfo.sendAccessibilityEvent).not.toHaveBeenCalled();
});
