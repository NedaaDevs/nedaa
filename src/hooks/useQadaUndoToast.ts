import { AccessibilityInfo } from "react-native";
import { useTranslation } from "react-i18next";

import { MessageToast } from "@/components/feedback/MessageToast";

/** Every Qada write ends in the same toast: Undo reverses it, then says so. */
export const useQadaUndoToast = () => {
  const { t } = useTranslation();
  return (message: string, undo: () => Promise<boolean>, undone: string) =>
    MessageToast.showInfo(message, {
      action: {
        label: t("athkar.session.undo"),
        onPress: async () => {
          if (!(await undo())) {
            MessageToast.showError(t("qada.saveFailed"));
            return;
          }
          AccessibilityInfo.announceForAccessibility(undone);
        },
      },
    });
};
