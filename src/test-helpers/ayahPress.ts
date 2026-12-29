import { act } from "@testing-library/react-native";
import { PointerType, State } from "react-native-gesture-handler";
import { fireGestureHandler, getByGestureTestId } from "react-native-gesture-handler/jest-utils";

import { ayahPressId } from "@/components/quran/engine/sheet/useAyahPress";
import type { Finger } from "@/components/quran/engine/textAnchorUnder";
import { gestureConfig } from "@/test-helpers/pageTap";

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

// The gesture handler keeps its touch event names to itself.
const TOUCHES_DOWN = 1;

// Fingers down on an engine page, as the gesture handler reports each landing.
export const touchPage = async (
  page: number,
  fingers: Finger[] = [{ x: 1, y: 1, absoluteY: 1 }]
) => {
  const landed = fingers.map((finger, id) => ({ ...finger, id, absoluteX: finger.x }));
  await act(async () => {
    landed.forEach((finger, before) =>
      gestureConfig(ayahPressId(page)).onTouchesDown?.({
        handlerTag: 0,
        numberOfTouches: before + 1,
        state: State.BEGAN,
        eventType: TOUCHES_DOWN,
        allTouches: landed.slice(0, before + 1),
        changedTouches: [finger],
        pointerType: PointerType.TOUCH,
      })
    );
  });
};
