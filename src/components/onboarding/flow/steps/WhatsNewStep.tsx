import { useTranslation } from "react-i18next";
import { Bell, ShieldCheck, Sunrise } from "lucide-react-native";

import { StepBody } from "@/components/onboarding/flow/StepBody";
import { StepHeading } from "@/components/onboarding/flow/StepHeading";
import type { StepProps } from "@/components/onboarding/flow/types";
import { LIST_ROW_VARIANT, ListRow } from "@/components/ui/list-row";
import { PrayerGrid } from "@/components/today/PrayerGrid";
import { SkyOccluder } from "@/components/ui/sky-background";
import { VStack } from "@/components/ui/vstack";

/** What moved and what is new, in the order the page tells it. */
const NEWS = [
  { icon: Bell, title: "onboarding.upgrade.alertsTitle", body: "onboarding.upgrade.alertsBody" },
  { icon: Sunrise, title: "onboarding.upgrade.skyTitle", body: "onboarding.upgrade.skyBody" },
  { icon: ShieldCheck, title: "onboarding.upgrade.keptTitle", body: "onboarding.upgrade.kept" },
] as const;

/** A 2.x user's first page: what changed, with nothing to fill in. */
export const WhatsNewStep = ({ headingRef, onHeadingLayout, progress }: StepProps) => {
  const { t } = useTranslation();

  return (
    <StepBody>
      <StepHeading
        headingRef={headingRef}
        onHeadingLayout={onHeadingLayout}
        progress={progress}
        title={t("onboarding.upgrade.title")}
      />
      <SkyOccluder>
        <PrayerGrid withPrevious />
      </SkyOccluder>
      <SkyOccluder>
        <VStack gap="$1">
          {NEWS.map((news) => (
            <ListRow
              key={news.title}
              variant={LIST_ROW_VARIANT.PLAIN}
              icon={news.icon}
              title={t(news.title)}
              status={t(news.body)}
              item
              fullInk
            />
          ))}
        </VStack>
      </SkyOccluder>
    </StepBody>
  );
};
