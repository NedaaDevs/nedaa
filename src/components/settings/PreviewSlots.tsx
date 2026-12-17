import { use, type ReactNode } from "react";

import { ScreenContent } from "@/components/ui/screen-content";
import { PanePairedContext } from "@/contexts/PaneWidthContext";

/**
 * A preview that leads the choices in one pane. Draws nothing where a pane has
 * another beside it, so the preview moves to the end pane.
 */
export const PreviewWhenStacked = ({ children }: { children: ReactNode }) => (
  <>{use(PanePairedContext) ? null : children}</>
);

/**
 * The end pane's page: a preview beside the choices. With one pane it draws
 * nothing, so it adds no height to the column.
 */
export const PreviewBeside = ({ children }: { children: ReactNode }) =>
  use(PanePairedContext) ? (
    <ScreenContent paddingTop="$2" paddingBottom="$8">
      {children}
    </ScreenContent>
  ) : null;
