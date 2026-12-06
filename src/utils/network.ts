import { getNetworkStateAsync, NetworkStateType, type NetworkState } from "expo-network";

/** Whether a download over this connection spends mobile data: only cellular does. */
export const spendsMobileData = (type: NetworkStateType | undefined): boolean =>
  type === NetworkStateType.CELLULAR;

/**
 * Whether a Wi-Fi-only download may run over this connection: any connection
 * that does not spend mobile data, but not none at all or one not read yet.
 */
export const wifiOnlyMayRun = (type: NetworkStateType | undefined): boolean =>
  type !== undefined && type !== NetworkStateType.NONE && !spendsMobileData(type);

/** Known to have no connection; a state not read yet is not offline. */
export const isOffline = ({ isConnected, isInternetReachable }: NetworkState): boolean =>
  isConnected === false || isInternetReachable === false;

/** Whether the phone is offline now; false when it can't read its connection. */
export const readOffline = async (): Promise<boolean> => {
  try {
    return isOffline(await getNetworkStateAsync());
  } catch {
    return false;
  }
};

/** The connection's type now; undefined when the phone can't read it. */
export const readNetworkType = async (): Promise<NetworkStateType | undefined> => {
  try {
    return (await getNetworkStateAsync()).type;
  } catch {
    return undefined;
  }
};
