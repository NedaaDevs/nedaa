import { StyleSheet } from "react-native";
import { useTranslation } from "react-i18next";

import { HStack } from "@/components/ui/hstack";
import { Pressable } from "@/components/ui/pressable";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";

type Props<T extends string> = {
  /** The question the chips answer, shown above them and read for the group. */
  labelKey: string;
  items: readonly T[];
  /** Each item's name. */
  itemKeys: Record<T, string>;
  /** Said on the chosen chip, whose second press clears it. */
  hintKey: string;
  value: T | undefined;
  /** The new choice; unset when the chosen chip is pressed again. */
  onChange: (next: T | undefined) => void;
  disabled?: boolean;
};

/** One optional choice among wrapped chips; a second press clears it. */
export const ChoiceChips = <T extends string>({
  labelKey,
  items,
  itemKeys,
  hintKey,
  value,
  onChange,
  disabled = false,
}: Props<T>) => {
  const { t } = useTranslation();
  return (
    <VStack gap="$2">
      <Text size="sm" fontWeight="600" color="$typography">
        {t(labelKey)}
      </Text>
      <HStack
        gap="$2"
        flexWrap="wrap"
        accessibilityRole="radiogroup"
        accessibilityLabel={t(labelKey)}>
        {items.map((item) => {
          const selected = value === item;
          return (
            <Pressable
              key={item}
              onPress={() => onChange(selected ? undefined : item)}
              disabled={disabled}
              borderWidth={StyleSheet.hairlineWidth}
              borderColor={selected ? "$accentPrimary" : "$borderColor"}
              backgroundColor={selected ? "$backgroundMuted" : "$backgroundSecondary"}
              borderRadius="$pill"
              minHeight="$target"
              minWidth="$target"
              justifyContent="center"
              paddingVertical="$2"
              paddingHorizontal="$3"
              accessibilityRole="radio"
              accessibilityState={{ selected, disabled }}
              accessibilityLabel={t(itemKeys[item])}
              accessibilityHint={selected ? t(hintKey) : undefined}>
              <Text
                size="sm"
                color={selected ? "$accentPrimary" : "$typography"}
                fontWeight={selected ? "600" : "400"}>
                {t(itemKeys[item])}
              </Text>
            </Pressable>
          );
        })}
      </HStack>
    </VStack>
  );
};
