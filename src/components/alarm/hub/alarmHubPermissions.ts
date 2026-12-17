import { useLayoutEffect } from "react";
import { AppState, type AppStateStatus } from "react-native";
import { create } from "zustand";

import { APP_STATE } from "@/constants/AppState";
import { readAlarmPermissions, type AlarmPermission } from "@/utils/alarmPermissions";

type State = {
  /** Alarm lists mounted now; the last one out ends the visit. */
  lists: number;
  /** Counts reads and visits, so only the newest read lands. */
  read: number;
  /** A read has started in this visit. */
  readStarted: boolean;
  isChecking: boolean;
  permissions: AlarmPermission[];
};

const visitStart = { readStarted: false, isChecking: true, permissions: [] };
const usePermissions = create<State>(() => ({ lists: 0, read: 0, ...visitStart }));

/** A read; `checking` draws the hub's spinner until it answers. */
const readNow = (checking: boolean) => {
  const read = usePermissions.getState().read + 1;
  usePermissions.setState(checking ? { read, readStarted: true, isChecking: true } : { read });
  readAlarmPermissions().then((permissions) => {
    if (usePermissions.getState().read !== read) return;
    usePermissions.setState({ permissions, isChecking: false });
  });
};

// One listener for every list, so a return to the app reads once.
let previous = AppState.currentState;
let subscription: { remove: () => void } | null = null;
const onAppState = (next: AppStateStatus) => {
  const wasAway = previous === APP_STATE.INACTIVE || previous === APP_STATE.BACKGROUND;
  previous = next;
  // Most grants happen in system settings, so every return reads again.
  if (wasAway && next === APP_STATE.ACTIVE) readNow(false);
};

/** Takes a fresh read, such as after an in-app prompt answers. */
export const setAlarmPermissions = (permissions: AlarmPermission[]) =>
  usePermissions.setState(({ read }) => ({ permissions, isChecking: false, read: read + 1 }));

// Shared by every alarm list. A hub reads on each open, as the switch's gate
// promises; a list beside an alarm reads only when it opens the visit.
export const useAlarmHubPermissions = (hub: boolean) => {
  useLayoutEffect(() => {
    const { lists, readStarted } = usePermissions.getState();
    usePermissions.setState({ lists: lists + 1 });
    if (lists === 0) {
      previous = AppState.currentState;
      subscription = AppState.addEventListener("change", onAppState);
    }
    if (hub || !readStarted) readNow(true);
    return () => {
      const state = usePermissions.getState();
      if (state.lists > 1) {
        usePermissions.setState({ lists: state.lists - 1 });
        return;
      }
      subscription?.remove();
      subscription = null;
      usePermissions.setState({ lists: 0, read: state.read + 1, ...visitStart });
    };
  }, [hub]);

  const isChecking = usePermissions((state) => state.isChecking);
  const permissions = usePermissions((state) => state.permissions);
  return { isChecking, permissions };
};
