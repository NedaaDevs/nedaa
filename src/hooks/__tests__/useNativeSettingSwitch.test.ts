import { act, renderHook } from "@testing-library/react-native";

import { MessageToast } from "@/components/feedback/MessageToast";
import { useNativeSettingSwitch } from "@/hooks/useNativeSettingSwitch";

jest.mock("react-i18next", () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

jest.mock("@/components/feedback/MessageToast", () => ({
  MessageToast: { showError: jest.fn() },
}));

const mount = (
  write: (enabled: boolean) => Promise<boolean>,
  read = () => false,
  initial = false
) => renderHook(() => useNativeSettingSwitch(initial, read, write));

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

  it("keeps the value on screen when the native read throws", async () => {
    const { result } = await mount(
      () => Promise.resolve(true),
      () => {
        throw new Error("bridge");
      },
      true
    );
    await act(async () => result.current.refresh());
    expect(result.current.enabled).toBe(true);
  });

  it("puts the switch back on when turning it off is refused", async () => {
    const { result } = await mount(
      () => Promise.resolve(false),
      () => true,
      true
    );
    await act(() => result.current.onValueChange(false));
    expect(result.current.enabled).toBe(true);
    expect(MessageToast.showError).toHaveBeenCalledWith("errors.failedToUpdateSettings");
  });

  it("follows two taps in a row when both writes take", async () => {
    const { result } = await mount(() => Promise.resolve(true));
    await act(() => result.current.onValueChange(true));
    await act(() => result.current.onValueChange(false));
    expect(result.current.enabled).toBe(false);
    expect(MessageToast.showError).not.toHaveBeenCalled();
  });

  it("rolls a refused second tap back to the first tap's value, even before it lands", async () => {
    let landFirst: (saved: boolean) => void = () => {};
    const write = jest
      .fn<Promise<boolean>, [boolean]>()
      .mockImplementationOnce(() => new Promise((resolve) => (landFirst = resolve)))
      .mockResolvedValueOnce(false);
    const { result } = await mount(write);
    const tap = result.current.onValueChange;
    await act(async () => {
      const first = tap(true);
      await tap(false);
      landFirst(true);
      await first;
    });
    expect(result.current.enabled).toBe(true);
  });
});
