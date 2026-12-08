import type { RefObject } from "react";
import type { HostInstance } from "react-native";
import { useTranslation } from "react-i18next";

import { HijriAdjustment } from "@/components/hijri/HijriAdjustment";
import {
  Actionsheet,
  ActionsheetCloseButton,
  ActionsheetContent,
  ActionsheetTitle,
} from "@/components/ui/actionsheet";
import { HStack } from "@/components/ui/hstack";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";

type Props = {
  isOpen: boolean;
  onClose: () => void;
  /** Where reader focus returns once the sheet is down. */
  opener: RefObject<HostInstance | null>;
};

/** The Hijri date adjustment over the calendar; a release saves it. */
export const HijriAdjustmentSheet = ({ isOpen, onClose, opener }: Props) => {
  const { t } = useTranslation();
  return (
    <Actionsheet isOpen={isOpen} onClose={onClose} finalFocusRef={opener} fitContent>
      <ActionsheetContent>
        <VStack gap="$group">
          <HStack alignItems="center" justifyContent="space-between" gap="$stack">
            <ActionsheetTitle>
              <Text size="xl" bold typography="title" color="$fg">
                {t("settings.hijri.date.adjustmentTitle")}
              </Text>
            </ActionsheetTitle>
            <ActionsheetCloseButton onPress={onClose} />
          </HStack>
          <HijriAdjustment />
        </VStack>
      </ActionsheetContent>
    </Actionsheet>
  );
};
