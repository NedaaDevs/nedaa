import { useTranslation } from "react-i18next";

import {
  Actionsheet,
  ActionsheetCloseButton,
  ActionsheetContent,
  ActionsheetTitle,
} from "@/components/ui/actionsheet";
import { Button } from "@/components/ui/button";
import { HStack } from "@/components/ui/hstack";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";

type Props = {
  isOpen: boolean;
  onConfirm: () => void;
  onClose: () => void;
};

/** Asks before the Umrah under way is cleared, and says what stays. */
export const UmrahStartOverSheet = ({ isOpen, onConfirm, onClose }: Props) => {
  const { t } = useTranslation();
  return (
    <Actionsheet isOpen={isOpen} onClose={onClose} fitContent>
      <ActionsheetContent>
        <VStack gap="$group">
          <HStack alignItems="center" justifyContent="space-between" gap="$stack">
            <ActionsheetTitle>
              <Text size="xl" bold typography="title" color="$fg">
                {t("umrah.startOver.title")}
              </Text>
            </ActionsheetTitle>
            <ActionsheetCloseButton onPress={onClose} />
          </HStack>
          <VStack gap="$tight">
            <Text size="sm" typography="body" color="$fg">
              {t("umrah.startOver.body")}
            </Text>
            <Text size="sm" typography="body" color="$muted">
              {t("umrah.startOver.kept")}
            </Text>
          </VStack>
          <VStack gap="$2">
            <Button
              action="negative"
              variant="solid"
              size="lg"
              onPress={onConfirm}
              accessibilityRole="button"
              accessibilityLabel={t("umrah.startOver.confirm")}>
              <Button.Text>{t("umrah.startOver.confirm")}</Button.Text>
            </Button>
            <Button
              action="default"
              variant="outline"
              size="lg"
              onPress={onClose}
              accessibilityRole="button"
              accessibilityLabel={t("common.cancel")}>
              <Button.Text>{t("common.cancel")}</Button.Text>
            </Button>
          </VStack>
        </VStack>
      </ActionsheetContent>
    </Actionsheet>
  );
};
