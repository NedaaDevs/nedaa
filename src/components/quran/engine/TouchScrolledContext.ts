import { createContext } from "react";
import type { SharedValue } from "react-native-reanimated";

/**
 * Whether the touch in hand has scrolled the reader: a scroller sets it as its
 * drag takes the touch and clears it when the touch ends. An ayah press made
 * by such a touch opens nothing. The page moves with the finger, so on iOS the
 * press measures the finger in the page and finds it still.
 */
export const TouchScrolledContext = createContext<SharedValue<boolean> | null>(null);
