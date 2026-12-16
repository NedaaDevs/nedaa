import type { ComponentProps } from "react";

import { Box } from "@/components/ui/box";
import { centredAt, EXPANDED_WIDTH } from "@/components/ui/expanded";

/**
 * The column for what a reader draws, with the page's side padding. A scroll view or
 * a tap surface stays outside it, so the window's margins scroll and count too.
 */
export const ReaderColumn = (props: ComponentProps<typeof Box>) => (
  <Box paddingHorizontal="$4" {...centredAt(EXPANDED_WIDTH.COLUMN)} {...props} />
);
