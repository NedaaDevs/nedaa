import { useNetworkState } from "expo-network";

import { isOffline } from "@/utils/network";

// True only when connectivity is known-unavailable; an undefined initial probe is not offline.
export const useIsOffline = (): boolean => isOffline(useNetworkState());
