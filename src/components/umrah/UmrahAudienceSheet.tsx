import { useState } from "react";
import { useTranslation } from "react-i18next";

import {
  Actionsheet,
  ActionsheetCloseButton,
  ActionsheetContent,
  ActionsheetTitle,
} from "@/components/ui/actionsheet";
import { Button } from "@/components/ui/button";
import { ChoiceGroup, ChoiceRow } from "@/components/ui/choice-row";
import { HStack } from "@/components/ui/hstack";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { HAPTIC_FEEDBACK } from "@/constants/Haptics";
import { UMRAH_AUDIENCE_ORDER, UMRAH_AUDIENCE_TEXT } from "@/constants/UmrahGuide";
import type { Gender } from "@/enums/umrah";
import { useHaptic } from "@/hooks/useHaptic";

type Props = {
  isOpen: boolean;
  /** The saved choice; none on the first start. */
  current: Gender | null;
  /** The button's label: going on into the guide, or saving a change. */
  confirmLabel: string;
  onConfirm: (audience: Gender) => void;
  onClose: () => void;
};

/** Asks who the guide is for; nothing applies until the button is pressed. */
export const UmrahAudienceSheet = ({
  isOpen,
  current,
  confirmLabel,
  onConfirm,
  onClose,
}: Props) => {
  const { t } = useTranslation();
  const selection = useHaptic(HAPTIC_FEEDBACK.SELECTION);
  const [picked, setPicked] = useState<Gender | null>(current);
  // Each opening starts from the saved choice.
  const [wasOpen, setWasOpen] = useState(isOpen);
  if (isOpen !== wasOpen) {
    setWasOpen(isOpen);
    if (isOpen) setPicked(current);
  }

  return (
    <Actionsheet isOpen={isOpen} onClose={onClose} fitContent>
      <ActionsheetContent>
        <VStack gap="$group">
          <HStack alignItems="center" justifyContent="space-between" gap="$stack">
            <ActionsheetTitle>
              <Text size="xl" bold typography="title" color="$fg">
                {t("umrah.audience.title")}
              </Text>
            </ActionsheetTitle>
            <ActionsheetCloseButton onPress={onClose} />
          </HStack>
          <Text size="sm" typography="body" color="$muted">
            {t("umrah.audience.body")}
          </Text>
          <ChoiceGroup label={t("umrah.menu.audience")}>
            {UMRAH_AUDIENCE_ORDER.map((audience) => (
              <ChoiceRow
                key={audience}
                title={t(UMRAH_AUDIENCE_TEXT[audience].title)}
                subtitle={t(UMRAH_AUDIENCE_TEXT[audience].detail)}
                selected={picked === audience}
                onPress={() => {
                  selection();
                  setPicked(audience);
                }}
              />
            ))}
          </ChoiceGroup>
          <Button
            action="primary"
            variant="solid"
            size="lg"
            disabled={picked === null}
            onPress={() => picked && onConfirm(picked)}
            accessibilityRole="button"
            accessibilityLabel={confirmLabel}
            accessibilityState={{ disabled: picked === null }}>
            <Button.Text>{confirmLabel}</Button.Text>
          </Button>
          <Text size="xs" typography="helper" color="$muted">
            {t("umrah.audience.note")}
          </Text>
        </VStack>
      </ActionsheetContent>
    </Actionsheet>
  );
};
