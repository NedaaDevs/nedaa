import { act, renderHook } from "@testing-library/react-native";

import { MessageToast } from "@/components/feedback/MessageToast";
import { useNativeSettingSwitch } from "@/hooks/useNativeSettingSwitch";

jest.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

jest.mock("@/components/feedback/MessageToast", () => ({
  MessageToast: { showError: jest.fn() },
}));

const mount = (write: (enabled: boolean) => Promise<boolean>, read = () => false) =>
  renderHook(() => useNativeSettingSwitch(false, read, write));

describe("useNativeSettingSwitch", () => {
  beforeEach(() => jest.clearAllMocks());

  it("keeps the new value when the write takes", async () => {
    const { result } = await mount(() => Promise.resolve(true));
    await act(() => result.current.onValueChange(true));
    expect(result.current.enabled).toBe(true);
    expect(MessageToast.showError).not.toHaveBeenCalled();
  });

  it("puts the switch back and says so when the write is refused", async () => {
    const { result } = await mount(() => Promise.resolve(false));
    await act(() => result.current.onValueChange(true));
    expect(result.current.enabled).toBe(false);
    expect(MessageToast.showError).toHaveBeenCalledWith("errors.failedToUpdateSettings");
  });

  it("puts the switch back without re-reading the native value when the write throws", async () => {
    const read = jest.fn(() => true);
    const { result } = await mount(() => Promise.reject(new Error("bridge")), read);
    await act(() => result.current.onValueChange(true));
    expect(result.current.enabled).toBe(false);
    expect(read).not.toHaveBeenCalled();
    expect(MessageToast.showError).toHaveBeenCalledWith("errors.failedToUpdateSettings");
  });

  it("reads the stored value on refresh", async () => {
    const { result } = await mount(
      () => Promise.resolve(true),
      () => true
    );
    await act(async () => result.current.refresh());
    expect(result.current.enabled).toBe(true);
  });
});
