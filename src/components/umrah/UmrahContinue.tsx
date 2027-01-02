import { useTranslation } from "react-i18next";
import { router } from "expo-router";

import { Card } from "@/components/ui/card";
import { HStack } from "@/components/ui/hstack";
import { Meter } from "@/components/ui/meter";
import { Text } from "@/components/ui/text";
import { useUmrahStepTitle } from "@/components/umrah/UmrahResumeCard";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { UMRAH_RESUME } from "@/enums/umrah";
import { useTodayClock } from "@/hooks/useTodayClock";
import { useUmrahDone } from "@/hooks/useUmrahDone";
import { useUmrahGuideStore } from "@/stores/umrahGuide";
import { umrahResumeOf } from "@/utils/umrahResume";

/** An Umrah under way: how far it has come, and the step that comes next. */
export const UmrahContinue = () => {
  const { t } = useTranslation();
  const active = useUmrahGuideStore((state) => state.activeProgress);
  const completed = useUmrahGuideStore((state) => state.getOverallProgress().completed);
  const total = useUmrahGuideStore((state) => state.getOverallProgress().total);
  const stepTitle = useUmrahStepTitle(active);
  const done = useUmrahDone();
  const now = useTodayClock();

  if (!active || !stepTitle) return null;

  // Left for days, the card names it unfinished, as the guide's home does.
  const title =
    umrahResumeOf(active, now) === UMRAH_RESUME.LONG_ABSENCE
      ? t("umrah.home.unfinishedTitle")
      : t("tools.umrah.continue");
  const next = t("tools.umrah.nextStep", { step: stepTitle });

  return (
    <Card.Pressable
      onPress={() => router.push(BACK_DESTINATION.UMRAH.href)}
      accessibilityLabel={t("a11y.join", {
        first: t("a11y.join", { first: title, second: done }),
        second: next,
      })}
      accessibilityHint={t("a11y.tools.continueHint")}
      padding="$3"
      gap="$2">
      <HStack alignItems="center" justifyContent="space-between" gap="$2.5">
        <Text size="label" bold color="$fg">
          {title}
        </Text>
        <Text size="helper" typography="helper" color="$muted">
          {done}
        </Text>
      </HStack>
      <Meter value={completed} max={total} label={t("a11y.tools.umrahProgress")} />
      <Text size="helper" typography="helper" color="$muted">
        {next}
      </Text>
    </Card.Pressable>
  );
};
