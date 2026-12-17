import { Card } from "@/components/ui/card";
import { Icon, type IconProps } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";

type Props = { icon: IconProps["as"]; label: string; hint?: string; onPress: () => void };

/** The space between a tile's edge and its content. */
export const TILE_PADDING = "$3";

/** A tool to open: its icon at the top start, its name at the bottom start. */
export const Tile = ({ icon, label, hint, onPress }: Props) => (
  <Card.Pressable
    onPress={onPress}
    accessibilityLabel={label}
    accessibilityHint={hint}
    minHeight="$20"
    padding={TILE_PADDING}
    gap="$2"
    // Both at the start edge, where the eye begins in either direction.
    flexDirection="column"
    alignItems="flex-start"
    justifyContent="space-between">
    <Icon as={icon} size="lg" color="$muted" />
    <Text size="sm" fontWeight="600" color="$fg">
      {label}
    </Text>
  </Card.Pressable>
);
