import { useEffect, useState } from "react";
import { Keyboard, Platform } from "react-native";

import { PlatformType } from "@/enums/app";

/** Whether the keyboard is up; iOS reports it as it starts to rise. */
export const useKeyboardShown = () => {
  const [shown, setShown] = useState(() => Keyboard.isVisible());
  useEffect(() => {
    const ios = Platform.OS === PlatformType.IOS;
    const show = Keyboard.addListener(ios ? "keyboardWillShow" : "keyboardDidShow", () =>
      setShown(true)
    );
    const hide = Keyboard.addListener(ios ? "keyboardWillHide" : "keyboardDidHide", () =>
      setShown(false)
    );
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);
  return shown;
};
