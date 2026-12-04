import { NetworkStateType } from "expo-network";

type NetworkRule = { spendsMobileData: boolean; wifiOnlyMayRun: boolean };

// Keyed by the enum, so a connection type expo-network adds fails the build here.
const RULES: Record<NetworkStateType, NetworkRule> = {
  [NetworkStateType.WIFI]: { spendsMobileData: false, wifiOnlyMayRun: true },
  [NetworkStateType.ETHERNET]: { spendsMobileData: false, wifiOnlyMayRun: true },
  [NetworkStateType.CELLULAR]: { spendsMobileData: true, wifiOnlyMayRun: false },
  [NetworkStateType.NONE]: { spendsMobileData: false, wifiOnlyMayRun: false },
  [NetworkStateType.UNKNOWN]: { spendsMobileData: false, wifiOnlyMayRun: true },
  [NetworkStateType.BLUETOOTH]: { spendsMobileData: false, wifiOnlyMayRun: true },
  [NetworkStateType.WIMAX]: { spendsMobileData: false, wifiOnlyMayRun: true },
  [NetworkStateType.VPN]: { spendsMobileData: false, wifiOnlyMayRun: true },
  [NetworkStateType.OTHER]: { spendsMobileData: false, wifiOnlyMayRun: true },
};

/**
 * Every connection type the phone can report, and no answer at all: whether it
 * spends mobile data (the download asks first), and whether a Wi-Fi-only
 * download may run on it. The sheet's tests and the store's tests both walk it.
 */
export const NETWORK_TYPE_RULES: readonly ({ type: NetworkStateType | undefined } & NetworkRule)[] =
  [
    ...Object.values(NetworkStateType).map((type) => ({ type, ...RULES[type] })),
    { type: undefined, spendsMobileData: false, wifiOnlyMayRun: false },
  ];
