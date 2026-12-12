import { useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import type { HostInstance } from "react-native";
import { SlidersHorizontal } from "lucide-react-native";

import { HijriAdjustmentSheet } from "@/components/hijri/HijriAdjustmentSheet";
import { HStack } from "@/components/ui/hstack";
import { Icon } from "@/components/ui/icon";
import { Pressable } from "@/components/ui/pressable";
import { Text } from "@/components/ui/text";
import { useAppStore } from "@/stores/app";
import { HIJRI_NO_OFFSET, hijriAdjustmentLabel } from "@/utils/hijriAdjustment";

/** The calendar's way into the Hijri adjustment, with the adjustment once one is set. */
export const HijriAdjustmentEntry = () => {
  const { t } = useTranslation();
  const stored = useAppStore((state) => state.hijriDaysOffset);
  // The offset when the sheet opened, so the row keeps its words until it closes.
  const [held, setHeld] = useState<number | null>(null);
  const opener = useRef<HostInstance | null>(null);
  const offset = held ?? stored;
  const adjusted = offset !== HIJRI_NO_OFFSET;

  return (
    <>
      <HStack marginTop="$stack" alignItems="center" gap="$inline">
        <Icon as={SlidersHorizontal} size="md" color="$accent" />
        {adjusted && (
          <Text size="md" fontWeight="600" color="$fg" flex={1}>
            {t("hijriCalendar.offsetLine", { value: hijriAdjustmentLabel(offset, t) })}
          </Text>
        )}
        <Pressable
          ref={opener}
          onPress={() => setHeld(stored)}
          justifyContent="center"
          paddingHorizontal={adjusted ? "$inline" : undefined}
          marginEnd={adjusted ? "$-2" : undefined}
          borderRadius="$control"
          accessibilityRole="button"
          accessibilityLabel={
            adjusted
              ? t("a11y.hijriCalendar.changeOffset")
              : t("settings.hijri.date.adjustmentTitle")
          }
          accessibilityHint={t("a11y.hijriCalendar.adjustHint")}>
          <Text size="md" fontWeight="600" color="$accentText">
            {adjusted ? t("hijriCalendar.change") : t("settings.hijri.date.adjustmentTitle")}
          </Text>
        </Pressable>
      </HStack>
      <HijriAdjustmentSheet isOpen={held !== null} onClose={() => setHeld(null)} opener={opener} />
    </>
  );
};
