import { useState } from "react";
import { useTranslation } from "react-i18next";
import { EyeOff, Headphones, Pointer } from "lucide-react-native";

import { StepBody } from "@/components/onboarding/flow/StepBody";
import { StepHeading } from "@/components/onboarding/flow/StepHeading";
import type { StepProps } from "@/components/onboarding/flow/types";
import { useStepPrimary } from "@/components/onboarding/flow/useStepPrimary";
import { ChoiceGroup, ChoiceRow } from "@/components/ui/choice-row";
import { LIST_ROW_VARIANT, ListRow } from "@/components/ui/list-row";
import { SkyOccluder } from "@/components/ui/sky-background";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { HAPTIC_FEEDBACK } from "@/constants/Haptics";
import { DownloadStatus } from "@/enums/quran";
import { useEngineInstall } from "@/hooks/useEngineData";
import { useHaptic } from "@/hooks/useHaptic";
import { useIsOffline } from "@/hooks/useIsOffline";
import { EngineData } from "@/services/quran-engine/engineData";
import { useQuranReaderStore } from "@/stores/quranReader";
import { formatNumberToLocale } from "@/utils/number";

const MB = 1024 * 1024;
const HUG = { alignSelf: "center" } as const;

const NEWS = [
  {
    icon: Headphones,
    title: "onboarding.reader.followTitle",
    body: "onboarding.reader.followBody",
  },
  { icon: EyeOff, title: "onboarding.reader.hideTitle", body: "onboarding.reader.hideBody" },
  { icon: Pointer, title: "onboarding.reader.simpleTitle", body: "onboarding.reader.simpleBody" },
] as const;

/** What the new reader asks of this phone; nothing while that is unknown. */
const useNewReaderLine = (): string | undefined => {
  const { t } = useTranslation();
  const { state, answered, sizeBytes } = useEngineInstall();
  const offline = useIsOffline();
  if (!answered) return undefined;
  if (state.status === DownloadStatus.COMPLETE) return t("onboarding.reader.newBodyInstalled");
  if (sizeBytes !== null) {
    const size = formatNumberToLocale(String(Math.round(sizeBytes / MB)));
    return t("onboarding.reader.newBody", { size });
  }
  return offline ? t("quran.engine.needsConnection") : undefined;
};

/** The new Quran reader or the Classic one, for a person coming from 2.x. */
export const ReaderChoiceStep = ({
  onNext,
  setPrimary,
  headingRef,
  onHeadingLayout,
  progress,
}: StepProps) => {
  const { t } = useTranslation();
  const hapticSelection = useHaptic(HAPTIC_FEEDBACK.SELECTION);
  const saved = useQuranReaderStore((state) => state.engineEnabled);
  const setEngineEnabled = useQuranReaderStore((state) => state.setEngineEnabled);
  const setEnginePagesDue = useQuranReaderStore((state) => state.setEnginePagesDue);
  // Null until a card is tapped: the saved choice shows until then.
  const [picked, setPicked] = useState<boolean | null>(null);
  const newReader = picked ?? saved;
  const newReaderLine = useNewReaderLine();

  const pick = (next: boolean) => {
    hapticSelection();
    setPicked(next);
  };
  // Continue is the answer: nothing is saved or downloaded before it.
  const proceed = () => {
    setEngineEnabled(newReader);
    const installed = EngineData.snapshot().status === DownloadStatus.COMPLETE;
    setEnginePagesDue(newReader && !installed);
    onNext();
  };
  useStepPrimary(setPrimary, { label: t("onboarding.continue"), onPress: proceed });

  return (
    <StepBody>
      <StepHeading
        headingRef={headingRef}
        onHeadingLayout={onHeadingLayout}
        progress={progress}
        title={t("onboarding.reader.title")}
        body={t("onboarding.reader.body")}
      />
      <SkyOccluder>
        <VStack gap="$1">
          {NEWS.map(({ icon, title, body }) => (
            <ListRow
              key={title}
              variant={LIST_ROW_VARIANT.PLAIN}
              icon={icon}
              title={t(title)}
              status={t(body)}
              item
              fullInk
            />
          ))}
        </VStack>
      </SkyOccluder>
      <SkyOccluder>
        <ChoiceGroup label={t("onboarding.reader.title")}>
          <ChoiceRow
            title={t("onboarding.reader.new")}
            pill={t("onboarding.reader.suggested")}
            subtitle={newReaderLine}
            selected={newReader}
            onPress={() => pick(true)}
          />
          <ChoiceRow
            title={t("onboarding.reader.classic")}
            subtitle={t("onboarding.reader.classicBody")}
            selected={!newReader}
            onPress={() => pick(false)}
          />
        </ChoiceGroup>
      </SkyOccluder>
      <SkyOccluder style={HUG}>
        <Text size="sm" typography="body" color="$mutedSky" textAlign="center">
          {t("onboarding.reader.later")}
        </Text>
      </SkyOccluder>
    </StepBody>
  );
};
