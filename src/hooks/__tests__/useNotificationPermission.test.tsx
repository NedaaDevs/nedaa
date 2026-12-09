import { AppState, AppStateStatus } from "react-native";
import { PermissionStatus } from "expo-notifications";
import { act, renderHook, waitFor } from "@testing-library/react-native";

import { useNotificationPermission } from "@/hooks/useNotificationPermission";
import { AppLogger } from "@/utils/appLogger";
import { askNotificationPermission } from "@/utils/notificationAccess";
import * as notifications from "@/utils/notifications";

type Listener = (state: AppStateStatus) => void;

describe("useNotificationPermission", () => {
  let listeners: Listener[];
  let nowSpy: jest.SpyInstance;

  beforeEach(() => {
    listeners = [];
    let time = 1000;
    nowSpy = jest.spyOn(Date, "now").mockImplementation(() => ++time);
    jest.spyOn(AppState, "addEventListener").mockImplementation((_type, handler) => {
      const listener = handler as Listener;
      listeners.push(listener);
      return { remove: () => listeners.splice(listeners.indexOf(listener), 1) } as ReturnType<
        typeof AppState.addEventListener
      >;
    });
  });

  afterEach(() => {
    nowSpy.mockRestore();
    jest.restoreAllMocks();
  });

  const returnToApp = async () => {
    await act(() => [...listeners].forEach((listener) => listener("background")));
    await act(() => [...listeners].forEach((listener) => listener("active")));
  };

  it("reads the permission again on a return to the app", async () => {
    const check = jest
      .spyOn(notifications, "checkPermissions")
      .mockResolvedValue({ status: PermissionStatus.DENIED });
    const { result } = await renderHook(() => useNotificationPermission());
    await waitFor(() => expect(result.current).toBe(PermissionStatus.DENIED));

    check.mockResolvedValue({ status: PermissionStatus.GRANTED });
    await returnToApp();

    await waitFor(() => expect(result.current).toBe(PermissionStatus.GRANTED));
  });

  it("keeps the last status read when a later read fails, and logs it", async () => {
    const logError = jest
      .spyOn(AppLogger.create("notifications"), "e")
      .mockImplementation(() => {});
    const check = jest
      .spyOn(notifications, "checkPermissions")
      .mockResolvedValue({ status: PermissionStatus.DENIED });
    const { result } = await renderHook(() => useNotificationPermission());
    await waitFor(() => expect(result.current).toBe(PermissionStatus.DENIED));

    check.mockRejectedValue(new Error("read failed"));
    await returnToApp();

    await waitFor(() => expect(check).toHaveBeenCalledTimes(2));
    expect(result.current).toBe(PermissionStatus.DENIED);
    expect(logError).toHaveBeenCalledTimes(1);
  });

  // Two readers of one permission: a prompt answered through one updates both.
  it("reads the permission again in every reader after an in-app prompt", async () => {
    const check = jest
      .spyOn(notifications, "checkPermissions")
      .mockResolvedValue({ status: PermissionStatus.UNDETERMINED });
    jest
      .spyOn(notifications, "requestNotificationPermission")
      .mockResolvedValue({ status: PermissionStatus.GRANTED });
    const first = await renderHook(() => useNotificationPermission());
    const second = await renderHook(() => useNotificationPermission());
    await waitFor(() => expect(second.result.current).toBe(PermissionStatus.UNDETERMINED));

    check.mockResolvedValue({ status: PermissionStatus.GRANTED });
    await act(() => askNotificationPermission());

    await waitFor(() => expect(first.result.current).toBe(PermissionStatus.GRANTED));
    expect(second.result.current).toBe(PermissionStatus.GRANTED);
  });
});
