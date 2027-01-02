import { use, type ReactNode } from "react";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { getTokenValue } from "tamagui";

import { Box } from "@/components/ui/box";
import { Button } from "@/components/ui/button";
import type { ExpandedWidth } from "@/components/ui/expanded";
import { ActionBarColumn } from "@/components/ui/screen-content";
import { HStack } from "@/components/ui/hstack";
import { LiveRegion } from "@/components/ui/live-region";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { STICKY_ACTION_STATE, type StickyActionState } from "@/constants/StickyActionBar";
import { PanePairedContext } from "@/contexts/PaneWidthContext";
import { useIosAnnouncement } from "@/hooks/useIosAnnouncement";
import { useSideBleed } from "@/hooks/useSideBleed";

/** Test ids for the bar and its status line. */
export const STICKY_ACTION_PART = {
  ROOT: "sticky-action-bar",
  CONTENT: "sticky-action-content",
  ACTION: "sticky-action-button",
  STATUS: "sticky-action-status",
} as const;

type Props = {
  state: StickyActionState;
  label: string;
  /** Shown and announced while the action runs. */
  busyStatus: string;
  onPress: () => void;
  /** The widest the surface under the bar draws; a screen's column by default. */
  surface?: ExpandedWidth;
  note?: string;
  secondaryAction?: ReactNode;
  keyboardVisible?: boolean;
  /** Lies straight on the sky, without a ground of its own. */
  onSky?: boolean;
};

// Drawn like the tab bar; it sits in the layout, so no row scrolls beneath it.
// The surface spans the window, and a bar under one of two panes has none;
// its content takes the bar's column.
export const StickyActionBar = ({
  state,
  label,
  busyStatus,
  onPress,
  surface,
  note,
  secondaryAction,
  keyboardVisible = false,
  onSky = false,
}: Props) => {
  const insets = useSafeAreaInsets();
  const bleed = useSideBleed();
  const paired = use(PanePairedContext);
  const busy = state === STICKY_ACTION_STATE.BUSY;

  const disabled = busy || state === STICKY_ACTION_STATE.DISABLED;

  // Android speaks the live region below; iOS has no live regions.
  useIosAnnouncement(busy ? busyStatus : null);

  if (state === STICKY_ACTION_STATE.HIDDEN) return null;

  return (
    <VStack
      testID={STICKY_ACTION_PART.ROOT}
      paddingTop="$2.5"
      paddingBottom={(keyboardVisible ? 0 : insets.bottom) + getTokenValue("$2.5", "space")}
      backgroundColor={onSky || paired ? undefined : "$bar"}
      style={bleed}>
      <ActionBarColumn surface={surface} testID={STICKY_ACTION_PART.CONTENT}>
        <LiveRegion testID={STICKY_ACTION_PART.STATUS} message={busy ? busyStatus : null}>
          {busy ? (
            // The row brings its own space, so an idle region takes none.
            <HStack alignItems="center" gap="$1.5" marginBottom="$tight">
              <Box width="$2" height="$2" borderRadius="$pill" backgroundColor="$accent" />
              <Text flex={1} size="xs" color="$muted">
                {busyStatus}
              </Text>
            </HStack>
          ) : null}
        </LiveRegion>
        {note ? (
          <Text size="sm" color="$muted" marginBottom="$tight">
            {note}
          </Text>
        ) : null}
        <Button
          testID={STICKY_ACTION_PART.ACTION}
          size="lg"
          disabled={disabled}
          onPress={onPress}
          accessibilityRole="button"
          accessibilityLabel={label}
          accessibilityState={{ disabled }}>
          <Button.Text>{label}</Button.Text>
        </Button>
        {secondaryAction}
      </ActionBarColumn>
    </VStack>
  );
};
