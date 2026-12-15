import type { LucideIcon } from "lucide-react-native";

import {
  ayahActionTestId,
  useAyahActions,
  type AyahActionHandlers,
} from "@/components/quran/engine/sheet/ayahActions";
import { ButtonPair } from "@/components/ui/button-pair";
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

// The Full view's four quick actions, as buttons in one row.
const QuickActions = (handlers: AyahActionHandlers) => {
  const { items, status, chooser } = useAyahActions(ReaderView.FULL, handlers);

  return (
    <VStack gap="$2">
      <HStack gap="$2">
        {items.map(({ id, ...item }) => (
          <QuickButton key={id} testID={ayahActionTestId(id)} {...item} />
        ))}
      </HStack>
      {/* Under the row, so no action moves when a choice opens. */}
      {chooser ? (
        // A new choice is a new pair, so the reader's focus moves to it.
        <ButtonPair
          key={chooser.action}
          focusFirst
          primary={chooser.primary}
          secondary={chooser.secondary}
        />
      ) : null}
      <SpokenStatus message={status} />
    </VStack>
  );
};

export default QuickActions;
