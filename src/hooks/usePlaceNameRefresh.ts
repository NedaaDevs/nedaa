import { useEffect } from "react";
import { addNetworkStateListener } from "expo-network";

import { syncWidgetPayloads } from "@/services/widgetPayloads";
import { useAppStore } from "@/stores/app";
import { useLocationStore, type LocationStore } from "@/stores/location";
import { onForeground } from "@/utils/appForeground";
import { isOffline, readOffline } from "@/utils/network";

/** The names the widgets show: the current place's and a held one's. */
const shownNames = (state: LocationStore) => [
  state.localizedLocation,
  state.previousPlace?.localizedLocation,
];

// Looks the name up at start, on return and on reconnect; redraws widgets.
export const usePlaceNameRefresh = () => {
  // The saved language decides which name is stale.
  const appHydrated = useAppStore((state) => state.hasHydrated);

  useEffect(() => {
    if (!appHydrated) return;
    const refresh = () => void useLocationStore.getState().refreshPlaceName();
    const { persist } = useLocationStore;
    let stopWaiting: (() => void) | undefined;
    if (persist.hasHydrated()) refresh();
    else stopWaiting = persist.onFinishHydration(refresh);
    const foreground = onForeground(refresh);

    // A lookup that failed offline is asked again once the connection returns.
    // A launch offline sends no event, so the state at start is read.
    let wasOffline = false;
    let heard = false;
    void readOffline().then((offline) => {
      if (!heard) wasOffline = offline;
    });
    const network = addNetworkStateListener((state) => {
      heard = true;
      const offline = isOffline(state);
      if (wasOffline && !offline) {
        void useLocationStore.getState().refreshPlaceName({ retry: true });
      }
      wasOffline = offline;
    });

    const stopNames = useLocationStore.subscribe((state, previous) => {
      const [name, held] = shownNames(state);
      const [oldName, oldHeld] = shownNames(previous);
      if (name !== oldName || held !== oldHeld) void syncWidgetPayloads();
    });

    return () => {
      stopWaiting?.();
      foreground.remove();
      network.remove();
      stopNames();
    };
  }, [appHydrated]);
};
