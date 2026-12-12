import { useCallback, useRef, useState } from "react";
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
  // The value on screen now, so a tap made while an earlier write is pending
  // rolls back to what the user saw, not to the value of an older render.
  const shown = useRef(initial);
  const show = useCallback((value: boolean) => {
    shown.current = value;
    setEnabled(value);
  }, []);

  // A read that throws keeps the value on screen.
  const refresh = useCallback(() => {
    try {
      show(read());
    } catch {}
  }, [read, show]);

  const onValueChange = useCallback(
    async (next: boolean) => {
      const saved = await applySettingToggle(next, shown.current, {
        setLocalEnabled: show,
        setNativeEnabled: write,
      }).catch(() => false);
      if (!saved) MessageToast.showError(t("errors.failedToUpdateSettings"));
    },
    [show, write, t]
  );

  return { enabled, refresh, onValueChange };
};
