import { act, render, renderHook } from "@testing-library/react-native";
import { createElement } from "react";
import * as Notifications from "expo-notifications";

import { ALARM_WORK_FIRST_MAX_MS } from "@/constants/Alarm";
import { useAlarmWorkFirst } from "@/utils/alarmWorkFirst";
import { checkPermissions } from "@/utils/notifications";

jest.mock("expo-notifications", () => {
  const actual = jest.requireActual("expo-notifications");
  return {
    ...actual,
    getPermissionsAsync: jest.fn(async () => ({ status: actual.PermissionStatus.GRANTED })),
  };
});

const GRANTED = { status: Notifications.PermissionStatus.GRANTED };
const reads = () => jest.mocked(Notifications.getPermissionsAsync).mock.calls.length;
const settle = () => act(() => jest.advanceTimersByTimeAsync(0));

/** A screen that holds the reads while `on` is true. */
const holdWhile = (on: boolean) =>
  renderHook((props: { on: boolean }) => useAlarmWorkFirst(props.on), {
    initialProps: { on },
  });

/** A route that holds while it checks, then hands over to the screen. */
const Screen = () => {
  useAlarmWorkFirst(true);
  return null;
};
const Route = ({ checking }: { checking: boolean }) => {
  useAlarmWorkFirst(checking);
  return checking ? null : createElement(Screen);
};

beforeEach(() => {
  jest.useFakeTimers();
  jest.mocked(Notifications.getPermissionsAsync).mockClear();
});
afterEach(() => jest.useRealTimers());

describe("the notification permission read beside a ringing alarm", () => {
  it("adds no wait and no timer when no alarm holds the native queue", async () => {
    // No timer is advanced here, so any wait would leave this unsettled.
    await expect(checkPermissions()).resolves.toEqual(GRANTED);

    expect(reads()).toBe(1);
    expect(jest.getTimerCount()).toBe(0);
  });

  it("adds no wait while the screen is mounted but not holding", async () => {
    await holdWhile(false);

    await expect(checkPermissions()).resolves.toEqual(GRANTED);
    expect(reads()).toBe(1);
  });

  it("reads as soon as the screen stops holding, and leaves no timer", async () => {
    const view = await holdWhile(true);
    const status = checkPermissions();
    await act(() => jest.advanceTimersByTimeAsync(1000));
    expect(reads()).toBe(0);

    await view.rerender({ on: false });
    await settle();

    expect(reads()).toBe(1);
    // The cap's timer is cleared, so nothing fires later.
    expect(jest.getTimerCount()).toBe(0);
    await expect(status).resolves.toEqual(GRANTED);
  });

  it("reads when the holding screen unmounts", async () => {
    const view = await holdWhile(true);
    const status = checkPermissions();
    await settle();
    expect(reads()).toBe(0);

    await act(async () => view.unmount());
    await settle();

    expect(reads()).toBe(1);
    await expect(status).resolves.toEqual(GRANTED);
  });

  it("reads after the longest wait when the hold never ends", async () => {
    const view = await holdWhile(true);
    const status = checkPermissions();
    await act(() => jest.advanceTimersByTimeAsync(ALARM_WORK_FIRST_MAX_MS - 1));
    expect(reads()).toBe(0);

    await act(() => jest.advanceTimersByTimeAsync(1));

    expect(reads()).toBe(1);
    await expect(status).resolves.toEqual(GRANTED);
    await act(async () => view.unmount());
  });

  it("waits for the last of two holding screens", async () => {
    const first = await holdWhile(true);
    const second = await holdWhile(true);
    const status = checkPermissions();

    await first.rerender({ on: false });
    await act(async () => first.unmount());
    await settle();
    expect(reads()).toBe(0);

    await second.rerender({ on: false });
    await settle();

    expect(reads()).toBe(1);
    await status;
    await act(async () => second.unmount());
  });
  it("keeps a read waiting across the route's hand-over to the screen", async () => {
    const view = await render(createElement(Route, { checking: true }));
    const status = checkPermissions();
    await settle();

    // The route's cleanup runs before the screen's mount in one commit.
    await view.rerender(createElement(Route, { checking: false }));
    await settle();
    expect(reads()).toBe(0);

    await act(async () => view.unmount());
    await settle();
    expect(reads()).toBe(1);
    await status;
  });

  it("delays every read of one hold by one window in all, not one each", async () => {
    const view = await holdWhile(true);
    const first = checkPermissions();
    await act(() => jest.advanceTimersByTimeAsync(ALARM_WORK_FIRST_MAX_MS / 2));
    const second = checkPermissions();

    await act(() => jest.advanceTimersByTimeAsync(ALARM_WORK_FIRST_MAX_MS / 2 - 1));
    expect(reads()).toBe(0);
    await act(() => jest.advanceTimersByTimeAsync(1));
    expect(reads()).toBe(2);

    // The window is spent, so a later read of the same hold goes at once.
    await expect(checkPermissions()).resolves.toEqual(GRANTED);
    expect(reads()).toBe(3);
    await Promise.all([first, second]);
    await act(async () => view.unmount());
  });

  it("gives a new hold a new window", async () => {
    const view = await holdWhile(true);
    const spent = checkPermissions();
    await act(() => jest.advanceTimersByTimeAsync(ALARM_WORK_FIRST_MAX_MS));
    await spent;
    await view.rerender({ on: false });
    await settle();

    await view.rerender({ on: true });
    const status = checkPermissions();
    await settle();
    expect(reads()).toBe(1);

    await act(() => jest.advanceTimersByTimeAsync(ALARM_WORK_FIRST_MAX_MS));
    expect(reads()).toBe(2);
    await status;
    await act(async () => view.unmount());
  });
});
