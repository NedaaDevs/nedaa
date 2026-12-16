import { type ComponentProps, createContext } from "react";
import { useWindowDimensions } from "react-native";
import { getTokenValue, styled } from "tamagui";

import { VStack } from "@/components/ui/vstack";
import { centredAt, EXPANDED_WIDTH, type ExpandedWidth } from "@/components/ui/expanded";
import { EXPANDED_MIN_DP } from "@/hooks/useDeviceClass";

/** A screen's side gutter, shared by its header and its content column. */
export const SCREEN_GUTTER = "$screen";

/** A space token in points, for layout math; read once a config exists. */
export const spaceWidth = (token: Parameters<typeof getTokenValue>[0]) =>
  getTokenValue(token, "space");

/** The screen gutter in points. */
export const screenGutterWidth = () => spaceWidth(SCREEN_GUTTER);

/** The gutter of a screen off the sky, which pads its content by hand. */
const GROUP_GUTTER = "$group";

/** The gutter a screen header takes; a sky screen sets the screen gutter. */
export const ScreenGutterContext = createContext<typeof SCREEN_GUTTER | typeof GROUP_GUTTER>(
  GROUP_GUTTER
);

/** A screen's content column, inset by the screen gutter, centred at its widest. */
export const ScreenContent = styled(VStack, {
  name: "ScreenContent",
  paddingHorizontal: SCREEN_GUTTER,

  variants: {
    /** True for a screen that arranges its own columns across an expanded window. */
    fullWidth: {
      true: {},
      false: centredAt(EXPANDED_WIDTH.COLUMN),
    },
  } as const,

  defaultVariants: { fullWidth: false },
});

type ActionBarColumnProps = ComponentProps<typeof VStack> & {
  /** The widest the surface under the bar draws: a screen's column, or a sheet. */
  surface?: ExpandedWidth;
};

/**
 * The side gutter of a bar at a surface's foot: the cards' own, so the two line up.
 * A window narrower than `EXPANDED_MIN_DP` keeps the bar's `narrow` gutter.
 */
export const useFootBarGutter = <Narrow extends string>(narrow: Narrow) =>
  useWindowDimensions().width >= EXPANDED_MIN_DP ? SCREEN_GUTTER : narrow;

/** The column of an action bar, no wider than the surface's cards at their widest. */
export const ActionBarColumn = ({
  surface = EXPANDED_WIDTH.COLUMN,
  ...props
}: ActionBarColumnProps) => {
  const gutter = useFootBarGutter(GROUP_GUTTER);
  return (
    <VStack paddingHorizontal={gutter}>
      <VStack {...centredAt(surface - 2 * screenGutterWidth())} {...props} />
    </VStack>
  );
};
