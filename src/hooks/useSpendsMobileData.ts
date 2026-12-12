import { useNetworkState } from "expo-network";

import { spendsMobileData } from "@/utils/network";

// Whether a download now would spend mobile data; undefined until the first read.
export const useSpendsMobileData = (): boolean | undefined => {
  const { type } = useNetworkState();
  return type === undefined ? undefined : spendsMobileData(type);
};
