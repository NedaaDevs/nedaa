import { useTranslation } from "react-i18next";
import { Check } from "lucide-react-native";

import { HStack } from "@/components/ui/hstack";
import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";
import { UMRAH_STAGES } from "@/constants/UmrahGuide";
import type { ActiveProgress } from "@/types/umrah";

type Props = { progress: ActiveProgress };

/** The four rites in a row: done ones ticked, the one under way in bold. */
export const UmrahRiteStrip = ({ progress }: Props) => {
  const { t } = useTranslation();
  return (
    <HStack
      gap="$1"
      paddingHorizontal="$group"
      accessibilityRole="list"
      accessibilityLabel={t("umrah.home.rites")}>
      {UMRAH_STAGES.map((stage, index) => {
        const title = t(stage.titleKey);
        const done = progress.completedStages.includes(stage.id);
        const current = !done && index === progress.currentStageIndex;
        const state = done
          ? t("umrah.home.riteDone")
          : current
            ? t("a11y.umrah.riteNow")
            : t("umrah.home.riteNotStarted");
        return (
          <HStack
            key={stage.id}
            flex={1}
            minWidth={0}
            alignItems="center"
            justifyContent="center"
            gap="$1"
            paddingVertical="$1.5"
            borderRadius="$chip"
            backgroundColor={current ? "$accentSoft" : undefined}
            accessible
            accessibilityLabel={t("a11y.join", { first: title, second: state })}>
            {done ? <Icon as={Check} size="xs" color="$mutedSky" /> : null}
            <Text
              size="sm"
              bold={current}
              color={current ? "$accentText" : "$mutedSky"}
              numberOfLines={1}>
              {title}
            </Text>
          </HStack>
        );
      })}
    </HStack>
  );
};
