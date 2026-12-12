import { useTranslation } from "react-i18next";
import { Check } from "lucide-react-native";

import { Box } from "@/components/ui/box";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { SpokenStatus } from "@/components/ui/live-region";
import { HighlightEdge, useElevationShadow } from "@/components/ui/material/edge";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { ELEVATION_LEVEL } from "@/constants/Elevation";

export const SESSION_DONE_ID = "athkar-session-done";

/** Test ids for the parts a test reaches. */
export const SESSION_DONE_PART = {
  MARK: "athkar-session-done-mark",
  NEXT: "athkar-session-done-next",
} as const;

/** The check's soft circle; no size token is 56. */
const MARK_SIZE = 56;
const MARK_ICON_SIZE = 26;

type Props = {
  message: string;
  /** Says the message aloud; a card that opens finished is read by focus. */
  announce: boolean;
  /** Opens the session's list to read again. */
  onSeeAll: () => void;
  /** Takes back the last count; null when there is none to take back. */
  onUndo: (() => void) | null;
  /** When the other period starts, under the card. */
  next?: string;
};

/** Every dhikr is counted: the blessing, the list, undo, what is next. */
export const SessionDone = ({ message, announce, onSeeAll, onUndo, next }: Props) => {
  const { t } = useTranslation();
  const lift = useElevationShadow(ELEVATION_LEVEL.E2);
  const seeAll = t("athkar.done.seeAll");
  const undoLast = t("athkar.done.undoLast");
  return (
    <VStack testID={SESSION_DONE_ID} marginTop="$3" gap="$3">
      <VStack
        alignItems="center"
        paddingTop="$5"
        paddingBottom="$3"
        paddingHorizontal="$4"
        borderRadius="$hero"
        backgroundColor="$raised"
        style={{ boxShadow: lift }}>
        <HighlightEdge owner={SESSION_DONE_ID} radius="$hero" />
        <Box
          testID={SESSION_DONE_PART.MARK}
          width={MARK_SIZE}
          height={MARK_SIZE}
          borderRadius="$pill"
          backgroundColor="$accentSoft"
          alignItems="center"
          justifyContent="center"
          marginBottom="$2"
          accessibilityElementsHidden
          importantForAccessibility="no-hide-descendants">
          <Icon as={Check} size={MARK_ICON_SIZE} color="$accentText" />
        </Box>
        <Text size="headline" fontWeight="600" color="$fg" textAlign="center">
          {message}
        </Text>
        <Text size="md" color="$muted" textAlign="center" marginTop="$1">
          {t("athkar.focus.mayAllahAccept")}
        </Text>
        <Button
          intent="outline"
          alignSelf="stretch"
          marginTop="$4"
          onPress={onSeeAll}
          accessibilityLabel={seeAll}
          accessibilityHint={t("a11y.athkar.sessionListHint")}>
          <Button.Text textAlign="center">{seeAll}</Button.Text>
        </Button>
        {onUndo ? (
          <Button
            intent="link"
            tone="accent"
            marginTop="$1"
            onPress={onUndo}
            accessibilityLabel={undoLast}
            accessibilityHint={t("a11y.athkar.undoLastHint")}>
            <Button.Text>{undoLast}</Button.Text>
          </Button>
        ) : null}
        <SpokenStatus message={announce ? message : null} />
      </VStack>
      {next ? (
        <Text testID={SESSION_DONE_PART.NEXT} size="sm" color="$muted" textAlign="center">
          {next}
        </Text>
      ) : null}
    </VStack>
  );
};
