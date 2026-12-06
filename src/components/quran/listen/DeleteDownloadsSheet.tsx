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
import { formatFileSizeLocale } from "@/utils/number";
import { spokenSize } from "@/utils/quranListen";

type Props = {
  isOpen: boolean;
  count: number;
  bytes: number;
  onConfirm: () => void;
  onClose: () => void;
};

/** Asks before every saved surah leaves the device, with count and space. */
export const DeleteDownloadsSheet = ({ isOpen, count, bytes, onConfirm, onClose }: Props) => {
  const { t } = useTranslation();
  return (
    <Actionsheet isOpen={isOpen} onClose={onClose} fitContent>
      <ActionsheetContent>
        <VStack gap="$group">
          <HStack alignItems="center" justifyContent="space-between" gap="$stack">
            <ActionsheetTitle>
              <Text size="xl" bold typography="title" color="$fg">
                {t("quran.listen.downloads.deleteAllTitle")}
              </Text>
            </ActionsheetTitle>
            <ActionsheetCloseButton onPress={onClose} />
          </HStack>
          <Text
            size="sm"
            typography="body"
            color="$fg"
            accessibilityLabel={t("quran.listen.downloads.deleteAllBody", {
              count,
              size: spokenSize(t, bytes),
            })}>
            {t("quran.listen.downloads.deleteAllBody", {
              count,
              size: formatFileSizeLocale(bytes, t),
            })}
          </Text>
          <VStack gap="$2">
            <Button
              size="lg"
              intent="destructive"
              onPress={() => {
                onClose();
                onConfirm();
              }}
              accessibilityRole="button"
              accessibilityLabel={t("quran.listen.downloads.deleteConfirm")}>
              <Button.Text>{t("quran.listen.downloads.deleteConfirm")}</Button.Text>
            </Button>
            <Button
              size="lg"
              intent="outline"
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
