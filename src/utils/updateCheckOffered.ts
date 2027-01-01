import { ExpoInstallSourceModule } from "expo-foss-platform";

import { F_DROID_CLIENTS } from "@/constants/UpdateCheck";
import { isFossBuild } from "@/utils/androidVariant";

const installer = (): string | null => {
  try {
    return ExpoInstallSourceModule.installerPackageName();
  } catch {
    return null;
  }
};

/** Whether this install finds its own updates: foss, not from F-Droid. */
export const offersUpdateCheck = (): boolean => {
  if (!isFossBuild()) return false;
  const source = installer();
  return source === null || !F_DROID_CLIENTS.includes(source);
};
