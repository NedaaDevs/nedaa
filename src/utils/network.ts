import { getNetworkStateAsync, NetworkStateType } from "expo-network";

/** Whether a download over this connection spends mobile data: only cellular does. */
export const spendsMobileData = (type: NetworkStateType | undefined): boolean =>
  type === NetworkStateType.CELLULAR;

/**
 * Whether a Wi-Fi-only download may run over this connection: any connection
 * that does not spend mobile data, but not none at all or one not read yet.
 */
export const wifiOnlyMayRun = (type: NetworkStateType | undefined): boolean =>
  type !== undefined && type !== NetworkStateType.NONE && !spendsMobileData(type);

/** The connection's type now; undefined when the phone can't read it. */
export const readNetworkType = async (): Promise<NetworkStateType | undefined> => {
  try {
    return (await getNetworkStateAsync()).type;
  } catch {
    return undefined;
  }
};
