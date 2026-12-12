import { applySettingToggle } from "@/utils/widgets/settingToggle";

describe("applySettingToggle", () => {
  it("puts a switch back on when turning it off is refused", async () => {
    const setLocalEnabled = jest.fn();
    const setNativeEnabled = jest.fn(() => Promise.resolve(false));

    await expect(
      applySettingToggle(false, true, { setLocalEnabled, setNativeEnabled })
    ).resolves.toBe(false);

    expect(setLocalEnabled.mock.calls).toEqual([[false], [true]]);
  });

  it("updates local state and native state together", async () => {
    const setLocalEnabled = jest.fn();
    const setNativeEnabled = jest.fn(() => Promise.resolve(true));

    await expect(
      applySettingToggle(true, false, { setLocalEnabled, setNativeEnabled })
    ).resolves.toBe(true);

    expect(setLocalEnabled).toHaveBeenCalledWith(true);
    expect(setNativeEnabled).toHaveBeenCalledWith(true);
  });

  it("restores the previous local state when the system refuses the change", async () => {
    const setLocalEnabled = jest.fn();
    const setNativeEnabled = jest.fn(() => Promise.resolve(false));

    await expect(
      applySettingToggle(true, false, { setLocalEnabled, setNativeEnabled })
    ).resolves.toBe(false);

    expect(setLocalEnabled).toHaveBeenNthCalledWith(1, true);
    expect(setLocalEnabled).toHaveBeenNthCalledWith(2, false);
  });

  it("restores the previous local state when native state fails", async () => {
    const setLocalEnabled = jest.fn();
    const error = new Error("native unavailable");
    const setNativeEnabled = jest.fn(() => Promise.reject(error));

    await expect(
      applySettingToggle(true, false, { setLocalEnabled, setNativeEnabled })
    ).rejects.toThrow(error);

    expect(setLocalEnabled).toHaveBeenNthCalledWith(1, true);
    expect(setLocalEnabled).toHaveBeenNthCalledWith(2, false);
  });
});
