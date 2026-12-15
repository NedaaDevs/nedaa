import { act, fireEvent, screen } from "@testing-library/react-native";

import { FULL_CHROME_PART } from "@/components/quran/engine/chrome/FullChrome";

/** The bars' native layout event, outside any act. */
export const fireBarsLayout = () =>
  fireEvent(screen.getByTestId(FULL_CHROME_PART.TOP_BAR), "layout", {
    nativeEvent: { layout: { x: 0, y: 0, width: 390, height: 96 } },
  });

/** The bars' native layout, which lands a few frames after a tap shows them. */
export const layOutBars = () =>
  act(async () => {
    fireBarsLayout();
  });
