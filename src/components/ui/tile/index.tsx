import { useTranslation } from "react-i18next";

import { Card } from "@/components/ui/card";
import { Icon, type IconProps } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";

type Props = {
  icon: IconProps["as"];
  label: string;
  hint?: string;
  onPress: () => void;
  /** Draws the tile large, at least `height` points tall, with a live line under its name. */
  large?: {
    height: number;
    status?: string;
    /** The line as spoken, where its signs would not read aloud. */
    spokenStatus?: string;
  };
};

/** The space between a tile's edge and its content. */
export const TILE_PADDING = "$3";

/** A tool to open: its icon at the top start, its name at the bottom start. */
export const Tile = ({ icon, label, hint, onPress, large }: Props) => {
  const { t } = useTranslation();
  const spoken = large?.spokenStatus ?? large?.status;
  return (
    <Card.Pressable
      onPress={onPress}
      accessibilityLabel={spoken ? t("a11y.join", { first: label, second: spoken }) : label}
      accessibilityHint={hint}
      minHeight={large?.height ?? "$20"}
      flexGrow={large ? 1 : undefined}
      padding={large ? "$5" : TILE_PADDING}
      gap="$2"
      // Both at the start edge, where the eye begins in either direction.
      flexDirection="column"
      alignItems="flex-start"
      justifyContent="space-between">
      <Icon as={icon} size={large ? "3xl" : "lg"} color={large ? "$accentText" : "$muted"} />
      {large ? (
        <VStack gap="$0.5">
          <Text size="lg" fontWeight="600" color="$fg">
            {label}
          </Text>
          {large.status ? (
            <Text size="sm" color="$muted">
              {large.status}
            </Text>
          ) : null}
        </VStack>
      ) : (
        <Text size="sm" fontWeight="600" color="$fg">
          {label}
        </Text>
      )}
    </Card.Pressable>
  );
};
