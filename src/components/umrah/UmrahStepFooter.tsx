import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { ChevronLeft, ChevronRight, Info } from "lucide-react-native";

import { Button } from "@/components/ui/button";
import { HStack } from "@/components/ui/hstack";
import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { useRTL } from "@/contexts/RTLContext";

/** A text action under the buttons, such as skipping the step. */
type FooterAction = { label: string; hint?: string; onPress: () => void };

type Props = {
  nextLabel: string;
  onNext: () => void;
  /** Why the person cannot go on yet; Next is dimmed while it shows. */
  held: string | null;
  onPrevious: () => void;
  /** Off on the Umrah's first step, which has nothing before it. */
  canGoBack: boolean;
  action?: FooterAction;
};

/** Back and Next at the foot of a step, with what holds the person there. */
export const UmrahStepFooter = ({
  nextLabel,
  onNext,
  held,
  onPrevious,
  canGoBack,
  action,
}: Props) => {
  const { t } = useTranslation();
  const { isRTL } = useRTL();
  const insets = useSafeAreaInsets();
  const blocked = held !== null;
  return (
    <VStack paddingBottom={insets.bottom} backgroundColor="$bar">
      <VStack gap="$2.5" paddingHorizontal="$group" paddingVertical="$2.5">
        {held ? (
          <HStack alignItems="center" gap="$1.5">
            <Icon as={Info} size="sm" color="$muted" />
            <Text flex={1} size="sm" color="$muted">
              {held}
            </Text>
          </HStack>
        ) : null}
        <HStack gap="$2.5">
          <Button
            size="lg"
            intent="outline"
            // A square: as wide as the lg button beside it is tall.
            width="$14"
            paddingHorizontal={0}
            disabled={!canGoBack}
            onPress={onPrevious}
            accessibilityRole="button"
            accessibilityLabel={t("umrah.step.previous")}
            accessibilityState={{ disabled: !canGoBack }}>
            <Button.Icon as={isRTL ? ChevronRight : ChevronLeft} />
          </Button>
          <Button
            flex={1}
            size="lg"
            intent="primary"
            disabled={blocked}
            onPress={onNext}
            accessibilityRole="button"
            accessibilityLabel={nextLabel}
            accessibilityHint={held ?? undefined}
            accessibilityState={{ disabled: blocked }}>
            <Button.Text>{nextLabel}</Button.Text>
          </Button>
        </HStack>
        {action ? (
          <Button
            intent="link"
            alignSelf="center"
            onPress={action.onPress}
            accessibilityRole="button"
            accessibilityLabel={action.label}
            accessibilityHint={action.hint}>
            <Button.Text>{action.label}</Button.Text>
          </Button>
        ) : null}
      </VStack>
    </VStack>
  );
};
