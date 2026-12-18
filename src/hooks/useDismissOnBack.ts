import { useEffect, useEffectEvent } from "react";
import { BackHandler } from "react-native";

export const useDismissOnBack = (enabled: boolean, onDismiss: () => void) => {
  const dismiss = useEffectEvent(onDismiss);

  useEffect(() => {
    if (!enabled) return;
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      dismiss();
      return true;
    });
    return () => subscription.remove();
  }, [enabled]);
};
