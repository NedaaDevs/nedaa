import { View } from "react-native";
import { screen } from "@testing-library/react-native";

import { ScreenContent } from "@/components/ui/screen-content";
import { EXPANDED_WIDTH } from "@/constants/ExpandedWidth";
import { AppDirection } from "@/enums/app";
import { renderWithTheme } from "@/test-helpers/theme";
import { WINDOW_ROWS, cappedSpan, setWindow } from "@/test-helpers/window";
import { YOGA_ERRATA, layOutHost } from "@/test-helpers/yogaPlacement";

const COLUMN = "column";
const SCREEN = "screen";

const expectedSpan = (window: { width: number; height: number }) =>
  cappedSpan(window, EXPANDED_WIDTH.COLUMN);

const renderColumn = (props: { fullWidth?: boolean } = {}, isRTL = false) =>
  renderWithTheme(
    <View testID={SCREEN}>
      <ScreenContent testID={COLUMN} {...props} />
    </View>,
    { isRTL }
  );

const spanOf = async (window: { width: number }, direction: AppDirection) => {
  const layout = await layOutHost(screen.getByTestId(SCREEN), {
    width: window.width,
    direction,
    errata: YOGA_ERRATA.REACT_NATIVE,
  });
  return layout.span(screen.getByTestId(COLUMN));
};

describe("ScreenContent on every window", () => {
  it.each(WINDOW_ROWS)(
    "$name $orientation ($width x $height): a centred column",
    async (window) => {
      await setWindow(window);
      await renderColumn();

      expect(await spanOf(window, AppDirection.LTR)).toEqual(expectedSpan(window));
    }
  );

  it.each(WINDOW_ROWS)(
    "$name $orientation ($width x $height): the same span in Arabic",
    async (window) => {
      await setWindow(window);
      await renderColumn({}, true);

      expect(await spanOf(window, AppDirection.RTL)).toEqual(expectedSpan(window));
    }
  );

  // A screen that arranges its own columns keeps the full width.
  it.each(WINDOW_ROWS)(
    "$name $orientation: full width when the screen arranges",
    async (window) => {
      await setWindow(window);
      await renderColumn({ fullWidth: true });

      expect(await spanOf(window, AppDirection.LTR)).toEqual({ left: 0, width: window.width });
    }
  );
});
