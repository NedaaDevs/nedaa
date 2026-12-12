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

  it("ignores a tap made while a write is pending, so two refusals cannot show an unsaved value", async () => {
    const refusals: ((saved: boolean) => void)[] = [];
    const write = jest.fn(() => new Promise<boolean>((resolve) => refusals.push(resolve)));
    const { result } = await mount(write);
    const tap = result.current.onValueChange;
    await act(async () => {
      const first = tap(true);
      const second = tap(false);
      refusals.forEach((refuse) => refuse(false));
      await Promise.all([first, second]);
    });
    expect(write).toHaveBeenCalledTimes(1);
    expect(result.current.enabled).toBe(false);
  });

  it("keeps a refresh from replacing the switch while a write is pending", async () => {
    let landWrite: (saved: boolean) => void = () => {};
    const write = jest.fn(() => new Promise<boolean>((resolve) => (landWrite = resolve)));
    const { result } = await mount(write, () => false);
    let pending: Promise<void> = Promise.resolve();
    await act(async () => {
      pending = result.current.onValueChange(true);
    });
    await act(async () => result.current.refresh());
    expect(result.current.enabled).toBe(true);
    await act(async () => {
      landWrite(true);
      await pending;
    });
    expect(result.current.enabled).toBe(true);
  });
});
