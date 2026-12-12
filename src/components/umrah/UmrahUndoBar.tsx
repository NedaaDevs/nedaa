import { useTranslation } from "react-i18next";

import { Box } from "@/components/ui/box";
import { HStack } from "@/components/ui/hstack";
import { Pressable } from "@/components/ui/pressable";
import { Text } from "@/components/ui/text";

/** The bar's height: the Undo button's touch target. */
export const UNDO_BAR_HEIGHT = "$target";
const UNDO = { WIDTH: 88, HEIGHT: "$10", BORDER: 1.5 } as const;

type Props = {
  /** What was just counted, such as "Round 3 counted". */
  message: string;
  onUndo: () => void;
};

/** Says what was counted and offers to take it back; counting goes on. */
export const UmrahUndoBar = ({ message, onUndo }: Props) => {
  const { t } = useTranslation();
  return (
    <HStack
      minHeight={UNDO_BAR_HEIGHT}
      alignItems="center"
      gap="$2.5"
      paddingStart="$group"
      paddingEnd="$1"
      borderRadius="$control"
      backgroundColor="$fg">
      <Text flex={1} size="md" fontWeight="600" color="$bg">
        {message}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("umrah.count.undo")}
        onPress={onUndo}
        // The pressable fills the bar's height; the ring is drawn inside it.
        alignSelf="stretch"
        justifyContent="center">
        <Box
          minWidth={UNDO.WIDTH}
          minHeight={UNDO.HEIGHT}
          alignItems="center"
          justifyContent="center"
          paddingHorizontal="$3"
          borderRadius="$control"
          borderWidth={UNDO.BORDER}
          borderColor="$bg">
          <Text size="md" bold color="$bg">
            {t("umrah.count.undo")}
          </Text>
        </Box>
      </Pressable>
    </HStack>
  );
};
