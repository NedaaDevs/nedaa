import { act } from "@testing-library/react-native";
import { State } from "react-native-gesture-handler";
import { fireGestureHandler, getByGestureTestId } from "react-native-gesture-handler/jest-utils";

import { ayahPressId } from "@/components/quran/engine/sheet/useAyahPress";

// A long-press at a point of an engine page, as the gesture handler reports it.
export const longPressPage = async (page: number, x = 120, y = 300) => {
  await act(async () => {
    fireGestureHandler(getByGestureTestId(ayahPressId(page)), [
      { state: State.BEGAN, x, y },
      { state: State.ACTIVE, x, y },
      { state: State.END, x, y },
    ]);
  });
};
