import { useState } from "react";

import { useUpdateCheckStore } from "@/stores/updateCheck";
import { appVersion } from "@/utils/appVersion";
import { offersUpdateCheck } from "@/utils/updateCheckOffered";
import { shouldShowUpdate, type Release } from "@/utils/updateRules";

/** The newer release the notice brings up now, or null. */
export const useUpdateToShow = (): Release | null => {
  // A release saved before the install stopped looking for updates stays hidden.
  const [offered] = useState(offersUpdateCheck);
  const latest = useUpdateCheckStore((state) => state.latest);
  const dismissedVersion = useUpdateCheckStore((state) => state.dismissedVersion);
  const autoCheck = useUpdateCheckStore((state) => state.autoCheck);
  const shown =
    offered && shouldShowUpdate({ installed: appVersion(), latest, dismissedVersion, autoCheck });
  return shown ? latest : null;
};
