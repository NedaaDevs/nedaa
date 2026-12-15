import { renderHook } from "@testing-library/react-native";
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";

import { AUTO_SCROLL_AWAKE_TAG } from "@/constants/Quran";
import { useAutoScrollAwake } from "@/hooks/useAutoScrollAwake";

jest.mock("expo-keep-awake", () => ({
  activateKeepAwakeAsync: jest.fn(() => Promise.resolve()),
  deactivateKeepAwake: jest.fn(() => Promise.resolve()),
}));
let mockFocused = true;
jest.mock("expo-router", () => ({ useIsFocused: () => mockFocused }));

const activated = () => jest.mocked(activateKeepAwakeAsync).mock.calls.length;
const released = () => jest.mocked(deactivateKeepAwake).mock.calls.length;
const mount = (playing: boolean) =>
  renderHook((p: { playing: boolean }) => useAutoScrollAwake(p.playing), {
    initialProps: { playing },
  });

beforeEach(() => {
  jest.clearAllMocks();
  mockFocused = true;
});

describe("useAutoScrollAwake", () => {
  it("keeps the screen awake under its own tag while auto-scroll plays", async () => {
    await mount(true);
    expect(activateKeepAwakeAsync).toHaveBeenCalledWith(AUTO_SCROLL_AWAKE_TAG);
    expect(released()).toBe(0);
  });

  it("lets the screen sleep while auto-scroll is paused", async () => {
    await mount(false);
    expect(activated()).toBe(0);
  });

  it("releases the screen on a pause or at the end", async () => {
    const { rerender } = await mount(true);
    await rerender({ playing: false });
    expect(deactivateKeepAwake).toHaveBeenCalledWith(AUTO_SCROLL_AWAKE_TAG);
  });

  it("releases the screen when the reader leaves view", async () => {
    const { rerender } = await mount(true);
    mockFocused = false;
    await rerender({ playing: true });
    expect(released()).toBe(1);
  });

  it("releases the screen when the reader closes", async () => {
    const { unmount } = await mount(true);
    await unmount();
    expect(released()).toBe(1);
  });
});
