import { useTranslation } from "react-i18next";

import { HStack } from "@/components/ui/hstack";
import { Pressable } from "@/components/ui/pressable";
import { Text } from "@/components/ui/text";

/** The bar's height, and the Undo button's least size, as drawn. */
export const UNDO_BAR_HEIGHT = "$14";
const UNDO = { WIDTH: 88, HEIGHT: "$12", BORDER: 1.5 } as const;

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
      paddingEnd="$2"
      paddingVertical="$1"
      borderRadius="$control"
      backgroundColor="$fg">
      <Text flex={1} size="md" fontWeight="600" color="$bg">
        {message}
      </Text>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t("umrah.count.undo")}
        onPress={onUndo}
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
      </Pressable>
    </HStack>
  );
};
