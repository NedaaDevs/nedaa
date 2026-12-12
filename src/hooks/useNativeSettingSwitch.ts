import { useCallback, useState } from "react";
import { useTranslation } from "react-i18next";

import { MessageToast } from "@/components/feedback/MessageToast";
import { applySettingToggle } from "@/utils/widgets/settingToggle";

/**
 * A switch backed by a native setting. [refresh] reads the stored value; a write
 * that is refused or fails puts the switch back and shows an error.
 */
export const useNativeSettingSwitch = (
  initial: boolean,
  read: () => boolean,
  write: (enabled: boolean) => Promise<boolean>
) => {
  const { t } = useTranslation();
  const [enabled, setEnabled] = useState(initial);

  const refresh = useCallback(() => setEnabled(read()), [read]);

  const onValueChange = useCallback(
    async (next: boolean) => {
      const saved = await applySettingToggle(next, enabled, {
        setLocalEnabled: setEnabled,
        setNativeEnabled: write,
      }).catch(() => false);
      if (!saved) MessageToast.showError(t("errors.failedToUpdateSettings"));
    },
    [enabled, write, t]
  );

  return { enabled, refresh, onValueChange };
};
