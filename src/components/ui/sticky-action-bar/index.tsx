import { useSafeAreaInsets } from "react-native-safe-area-context";
import { getTokenValue } from "tamagui";

import { Box } from "@/components/ui/box";
import { Button } from "@/components/ui/button";
import { centredOnExpanded, EXPANDED_WIDTH } from "@/components/ui/expanded";
import { SCREEN_GUTTER } from "@/components/ui/screen-content";
import { HStack } from "@/components/ui/hstack";
import { LiveRegion } from "@/components/ui/live-region";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { STICKY_ACTION_STATE, type StickyActionState } from "@/constants/StickyActionBar";
import { useIosAnnouncement } from "@/hooks/useIosAnnouncement";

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
  /** Spans the window on every size, for a screen whose body is full width. */
  fullWidth?: boolean;
};

// Drawn like the tab bar; it sits in the layout, so no row scrolls beneath it.
// The surface spans the window; on an expanded window the content takes the
// screen's column, gutter included, so the action lines up with the cards.
export const StickyActionBar = ({
  state,
  label,
  busyStatus,
  onPress,
  fullWidth = false,
}: Props) => {
  const insets = useSafeAreaInsets();
  const busy = state === STICKY_ACTION_STATE.BUSY;

  // Android speaks the live region below; iOS has no live regions.
  useIosAnnouncement(busy ? busyStatus : null);

  if (state === STICKY_ACTION_STATE.HIDDEN) return null;

  return (
    <VStack
      testID={STICKY_ACTION_PART.ROOT}
      paddingHorizontal="$group"
      paddingTop="$2.5"
      paddingBottom={insets.bottom + getTokenValue("$2.5", "space")}
      backgroundColor="$bar"
      $expanded={fullWidth ? undefined : { paddingHorizontal: 0 }}>
      <VStack
        testID={STICKY_ACTION_PART.CONTENT}
        $expanded={
          fullWidth
            ? undefined
            : {
                ...centredOnExpanded(EXPANDED_WIDTH.COLUMN).$expanded,
                paddingHorizontal: SCREEN_GUTTER,
              }
        }>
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
        <Button
          testID={STICKY_ACTION_PART.ACTION}
          size="lg"
          disabled={busy}
          onPress={onPress}
          accessibilityRole="button"
          accessibilityLabel={label}
          accessibilityState={{ disabled: busy }}>
          <Button.Text>{label}</Button.Text>
        </Button>
      </VStack>
    </VStack>
  );
};
