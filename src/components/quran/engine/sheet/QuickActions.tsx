import type { LucideIcon } from "lucide-react-native";
import { useTranslation } from "react-i18next";

import {
  ayahActionTestId,
  useAyahActions,
  type AyahActionHandlers,
} from "@/components/quran/engine/sheet/ayahActions";
import { HStack } from "@/components/ui/hstack";
import { SpokenStatus } from "@/components/ui/live-region";
import { Icon } from "@/components/ui/icon";
import { Pressable } from "@/components/ui/pressable";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { ReaderView } from "@/enums/quranReader";

// One quick action: its icon over its name, on the accent's tint.
const QuickButton = ({
  icon,
  label,
  spoken,
  expanded,
  disabled,
  onPress,
  testID,
}: {
  icon: LucideIcon;
  label: string;
  spoken: string;
  expanded?: boolean;
  disabled: boolean;
  onPress: () => void;
  testID: string;
}) => (
  <Pressable
    testID={testID}
    onPress={onPress}
    disabled={disabled}
    accessibilityRole="button"
    accessibilityLabel={spoken}
    accessibilityState={expanded === undefined ? { disabled } : { disabled, expanded }}
    opacity={disabled ? 0.4 : 1}
    flex={1}
    minHeight="$14"
    paddingVertical="$2"
    borderRadius="$control"
    backgroundColor="$accentTint"
    alignItems="center"
    justifyContent="center"
    gap="$1">
    <Icon as={icon} size="md" color="$accent" />
    <Text size="2xs" fontWeight="600" color="$accent" numberOfLines={1}>
      {label}
    </Text>
  </Pressable>
);

// A choice under the quick actions, as wide as its half of the row.
const ChoiceButton = ({ label, onPress }: { label: string; onPress: () => void }) => (
  <Pressable
    onPress={onPress}
    accessibilityRole="button"
    accessibilityLabel={label}
    flex={1}
    borderRadius="$control"
    borderWidth={1}
    borderColor="$accentEdge"
    alignItems="center"
    justifyContent="center"
    paddingHorizontal="$3">
    <Text size="sm" fontWeight="600" color="$accent">
      {label}
    </Text>
  </Pressable>
);

// The Full view's four quick actions, as buttons in one row.
const QuickActions = (handlers: AyahActionHandlers) => {
  const { t } = useTranslation();
  const { items, status, chooser } = useAyahActions(ReaderView.FULL, handlers);

  return (
    <VStack gap="$2">
      <HStack gap="$2">
        {items.map(({ id, ...item }) => (
          <QuickButton key={id} testID={ayahActionTestId(id)} {...item} />
        ))}
      </HStack>
      {chooser ? (
        <HStack gap="$2">
          <ChoiceButton label={t("quran.ayahSheet.copyAyah")} onPress={chooser.copyAyah} />
          <ChoiceButton label={t("quran.ayahSheet.copyWord")} onPress={chooser.copyWord} />
        </HStack>
      ) : null}
      <SpokenStatus message={status} />
    </VStack>
  );
};

export default QuickActions;
