import { act, renderHook } from "@testing-library/react-native";
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";

import { FOCUS_AWAKE_TAG, FOCUS_IDLE_MS } from "@/constants/AthkarFocus";
import { useFocusAwake } from "@/hooks/useFocusAwake";

jest.mock("expo-keep-awake", () => ({
  activateKeepAwakeAsync: jest.fn(() => Promise.resolve()),
  deactivateKeepAwake: jest.fn(() => Promise.resolve()),
}));
const mockWarn = jest.fn();
jest.mock("@/utils/appLogger", () => ({
  AppLogger: {
    create: () => ({ i: jest.fn(), w: (...args: unknown[]) => mockWarn(...args), e: jest.fn() }),
  },
}));

type Props = { ready: boolean; playing: boolean; activity: string };
const READY: Props = { ready: true, playing: false, activity: "0:0" };

const activated = () => jest.mocked(activateKeepAwakeAsync).mock.calls.length;
const released = () => jest.mocked(deactivateKeepAwake).mock.calls.length;
const wait = (ms: number) => act(() => jest.advanceTimersByTime(ms));
const mount = (props: Props) => renderHook((p: Props) => useFocusAwake(p), { initialProps: props });

beforeEach(() => {
  jest.useFakeTimers();
  jest.clearAllMocks();
});
afterEach(() => {
  jest.clearAllTimers();
  jest.useRealTimers();
});

describe("useFocusAwake", () => {
  it("keeps the screen awake under its own tag while the session is ready", async () => {
    await mount(READY);
    expect(activateKeepAwakeAsync).toHaveBeenCalledWith(FOCUS_AWAKE_TAG);
    expect(released()).toBe(0);
  });

  it("does not keep the screen awake before the session is ready", async () => {
    await mount({ ...READY, ready: false });
    expect(activated()).toBe(0);
  });

  it("lets the screen sleep after three idle minutes", async () => {
    await mount(READY);
    await wait(FOCUS_IDLE_MS - 1);
    expect(released()).toBe(0);
    await wait(1);
    expect(deactivateKeepAwake).toHaveBeenCalledWith(FOCUS_AWAKE_TAG);
  });

  it("starts the idle time again on a touch", async () => {
    const { result } = await mount(READY);
    await wait(FOCUS_IDLE_MS - 1000);
    await act(() => result.current());
    await wait(FOCUS_IDLE_MS - 1000);
    expect(released()).toBe(0);
    await wait(1000);
    expect(released()).toBe(1);
  });

  it("starts the idle time again on a count or a move", async () => {
    const view = await mount(READY);
    await wait(FOCUS_IDLE_MS - 1000);
    await view.rerender({ ...READY, activity: "0:1" });
    await wait(FOCUS_IDLE_MS - 1000);
    expect(released()).toBe(0);
  });

  it("holds the screen awake again at a touch after it let go", async () => {
    const { result } = await mount(READY);
    await wait(FOCUS_IDLE_MS);
    expect(released()).toBe(1);
    await act(() => result.current());
    expect(activated()).toBe(2);
  });

  it("stays awake while audio plays, however long", async () => {
    await mount({ ...READY, playing: true });
    await wait(FOCUS_IDLE_MS * 4);
    expect(released()).toBe(0);
  });

  it("counts the idle time from when the audio stops", async () => {
    const view = await mount({ ...READY, playing: true });
    await wait(FOCUS_IDLE_MS * 2);
    await view.rerender(READY);
    await wait(FOCUS_IDLE_MS - 1);
    expect(released()).toBe(0);
    await wait(1);
    expect(released()).toBe(1);
  });

  it("notes a screen it could not hold awake, and still lets go of it", async () => {
    jest.mocked(activateKeepAwakeAsync).mockRejectedValueOnce(new Error("no activity"));
    const view = await mount(READY);
    await act(async () => {});
    expect(mockWarn).toHaveBeenCalledWith("KeepAwake", expect.stringContaining("no activity"));
    await view.unmount();
    expect(released()).toBe(1);
  });

  it("lets go when the session ends and when the screen closes", async () => {
    const view = await mount(READY);
    await view.rerender({ ...READY, ready: false });
    expect(released()).toBe(1);
    await view.rerender(READY);
    await view.unmount();
    expect(released()).toBe(2);
  });
});
