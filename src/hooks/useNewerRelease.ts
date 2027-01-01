import { useUpdateCheckStore } from "@/stores/updateCheck";
import { appVersion } from "@/utils/appVersion";
import { isNewerVersion, isVersion, type Release } from "@/utils/updateRules";

/** The known release newer than this install, dismissed or not; else null. */
export const useNewerRelease = (): Release | null => {
  const latest = useUpdateCheckStore((state) => state.latest);
  const installed = appVersion();
  return latest && isVersion(installed) && isNewerVersion(latest.version, installed)
    ? latest
    : null;
};
