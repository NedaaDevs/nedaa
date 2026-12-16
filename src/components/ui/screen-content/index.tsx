import { type ComponentProps, createContext } from "react";
import { getTokenValue, styled } from "tamagui";

import { VStack } from "@/components/ui/vstack";
import { centredAt, EXPANDED_WIDTH, type ExpandedWidth } from "@/components/ui/expanded";

/** A screen's side gutter, shared by its header and its content column. */
export const SCREEN_GUTTER = "$screen";

/** The screen gutter in points, for layout math; read once a config exists. */
export const screenGutterWidth = () => getTokenValue(SCREEN_GUTTER, "space");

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
 * The column of an action bar, in the bar's own gutter. It is never wider than the
 * surface's cards at their widest, so past the cap an action lines up with them.
 */
export const ActionBarColumn = ({
  surface = EXPANDED_WIDTH.COLUMN,
  ...props
}: ActionBarColumnProps) => (
  <VStack paddingHorizontal={GROUP_GUTTER}>
    <VStack {...centredAt(surface - 2 * screenGutterWidth())} {...props} />
  </VStack>
);
