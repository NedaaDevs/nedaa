import { useCallback, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { MessageToast } from "@/components/feedback/MessageToast";
import { applySettingToggle } from "@/utils/widgets/settingToggle";

/**
 * A switch backed by a native setting. [refresh] reads the stored value; a write
 * that is refused or fails puts the switch back and shows an error. One write runs
 * at a time: a tap or a refresh made while it is pending is skipped.
 */
export const useNativeSettingSwitch = (
  initial: boolean,
  read: () => boolean,
  write: (enabled: boolean) => Promise<boolean>
) => {
  const { t } = useTranslation();
  const [enabled, setEnabled] = useState(initial);
  // The value on screen now; a callback from an older render would roll back
  // to that render's value.
  const shown = useRef(initial);
  const show = useCallback((value: boolean) => {
    shown.current = value;
    setEnabled(value);
  }, []);

  // True while a write is pending; only its result may change the switch.
  const writing = useRef(false);

  const refresh = useCallback(() => {
    if (writing.current) return;
    try {
      show(read());
    } catch {
      // A read that throws keeps the value on screen.
    }
  }, [read, show]);

  const onValueChange = useCallback(
    async (next: boolean) => {
      if (writing.current) return;
      writing.current = true;
      try {
        const saved = await applySettingToggle(next, shown.current, {
          setLocalEnabled: show,
          setNativeEnabled: write,
        }).catch(() => false);
        if (!saved) MessageToast.showError(t("errors.failedToUpdateSettings"));
      } finally {
        writing.current = false;
      }
    },
    [show, write, t]
  );

  return { enabled, refresh, onValueChange };
};
