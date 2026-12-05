import { useTranslation } from "react-i18next";
import { Check } from "lucide-react-native";

import { Box } from "@/components/ui/box";
import { Icon } from "@/components/ui/icon";
import { ListGroup } from "@/components/ui/list-group";
import { Pressable } from "@/components/ui/pressable";
import { Text } from "@/components/ui/text";
import { HAPTIC_FEEDBACK } from "@/constants/Haptics";
import { useHaptic } from "@/hooks/useHaptic";

const CHECK_SIZE = 28;

type Props<Item extends string> = {
  items: readonly Item[];
  checked: Record<string, boolean>;
  onToggle: (item: Item) => void;
  /** The locale key of an item's text; by default the item is its own key. */
  labelKey?: (item: Item) => string;
};

/** Items to tick before going on, each a row with its box. */
export const UmrahChecklist = <Item extends string>({
  items,
  checked,
  onToggle,
  labelKey = (item) => item,
}: Props<Item>) => {
  const { t } = useTranslation();
  const selection = useHaptic(HAPTIC_FEEDBACK.SELECTION);
  return (
    <ListGroup>
      {items.map((item) => {
        const ticked = checked[item] === true;
        const label = t(labelKey(item));
        return (
          <Pressable
            key={item}
            onPress={() => {
              selection();
              onToggle(item);
            }}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: ticked }}
            accessibilityLabel={label}
            flexDirection="row"
            alignItems="center"
            gap="$3"
            minHeight="$target"
            paddingHorizontal="$4"
            paddingVertical="$3.5"
            pressStyle={{ backgroundColor: "$pressed", opacity: 1 }}>
            <Box
              width={CHECK_SIZE}
              height={CHECK_SIZE}
              borderRadius="$chip"
              borderWidth={1.5}
              borderColor={ticked ? "$accent" : "$muted"}
              backgroundColor={ticked ? "$accent" : "transparent"}
              alignItems="center"
              justifyContent="center">
              {ticked ? <Icon as={Check} size="sm" color="$bg" strokeWidth={2.4} /> : null}
            </Box>
            <Text flex={1} size="md" color="$fg">
              {label}
            </Text>
          </Pressable>
        );
      })}
    </ListGroup>
  );
};
