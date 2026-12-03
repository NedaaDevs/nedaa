import { useTranslation } from "react-i18next";
import { useRouter } from "expo-router";

import { Button } from "@/components/ui/button";
import { Callout, CALLOUT_TONE } from "@/components/ui/callout";
import { Section } from "@/components/ui/section";
import { SkyOccluder } from "@/components/ui/sky-background";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { IhramGarments } from "@/components/umrah/IhramGarments";
import { UmrahChecklist } from "@/components/umrah/UmrahChecklist";
import { UmrahDuaCard } from "@/components/umrah/UmrahDuaCard";
import { UmrahMiqatCard } from "@/components/umrah/UmrahMiqatCard";
import { IdtibaNote, UmrahStepDrawing } from "@/components/umrah/UmrahStepDrawing";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { SECTION_KIND } from "@/constants/Section";
import {
  SAI_DIRECTION,
  UMRAH_NOTE_DRAWING,
  UMRAH_STEP_CONTENT,
  type Gender,
  type SaiDirection,
} from "@/enums/umrah";
import { useAppStore } from "@/stores/app";
import { usePreferencesStore } from "@/stores/preferences";
import type { SubStep } from "@/types/umrah";
import { localizeDigits } from "@/utils/digits";
import { audienceLines } from "@/utils/umrahAudience";

/** The line naming which way a Sa'i lap runs. */
const SAI_DIRECTION_TEXT: Record<SaiDirection, string> = {
  [SAI_DIRECTION.SAFA_TO_MARWA]: "umrah.safaToMarwa",
  [SAI_DIRECTION.MARWA_TO_SAFA]: "umrah.marwaToSafa",
};

/** A ruling for men or women, boxed beside the step; Idtiba is drawn. */
const NoteLines = ({ keys, idtiba }: { keys: string[]; idtiba?: string }) => {
  const { t } = useTranslation();
  return keys.map((key) =>
    key === idtiba ? (
      <IdtibaNote key={key} text={key} />
    ) : (
      <Callout key={key} tone={CALLOUT_TONE.INFO} live={false} body={t(key)} />
    )
  );
};

type Props = {
  step: SubStep;
  audience: Gender | null;
  checked: Record<string, boolean>;
  onToggle: (item: string) => void;
};

/** A step's text, then what it draws: a du'a, a checklist, or its card. */
export const UmrahStepBody = ({ step, audience, checked, onToggle }: Props) => {
  const { t } = useTranslation();
  const router = useRouter();
  const locale = useAppStore((state) => state.locale);
  const western = usePreferencesStore((state) => state.useWesternNumerals);
  const title =
    step.lapNumber !== undefined
      ? t(step.titleKey, { number: localizeDigits(String(step.lapNumber), locale, western) })
      : t(step.titleKey);
  const descriptions = step.audienceDescription
    ? audienceLines(step.audienceDescription, audience)
    : step.descriptionKey
      ? [step.descriptionKey]
      : [];
  const notes = step.audienceNote ? audienceLines(step.audienceNote, audience) : [];
  const notesAfterDua = step.audienceNote?.afterDua === true;
  const idtiba =
    step.audienceNote?.menDrawing === UMRAH_NOTE_DRAWING.IDTIBA ? step.audienceNote.men : undefined;

  return (
    <VStack gap="$group">
      <SkyOccluder>
        <VStack gap="$2">
          <Text size="heading" bold typography="title" color="$fg" accessibilityRole="header">
            {title}
          </Text>
          {step.lapDirection ? (
            <Text size="xl" typography="body" color="$mutedSky">
              {t(SAI_DIRECTION_TEXT[step.lapDirection])}
            </Text>
          ) : null}
          {descriptions.map((key) => (
            <Text key={key} size="xl" typography="body" color="$mutedSky">
              {t(key)}
            </Text>
          ))}
        </VStack>
      </SkyOccluder>

      {step.content ? <UmrahStepDrawing content={step.content} audience={audience} /> : null}
      {!notesAfterDua ? <NoteLines keys={notes} idtiba={idtiba} /> : null}
      {step.dua ? <UmrahDuaCard key={step.id} dua={step.dua} /> : null}
      {notesAfterDua ? <NoteLines keys={notes} idtiba={idtiba} /> : null}

      {step.content === UMRAH_STEP_CONTENT.MIQAT ? <UmrahMiqatCard /> : null}
      {step.content === UMRAH_STEP_CONTENT.GARMENTS ? (
        <VStack gap="$group">
          <SkyOccluder>
            <IhramGarments audience={audience} />
          </SkyOccluder>
          <Button
            size="lg"
            intent="outline"
            onPress={() => router.push(BACK_DESTINATION.UMRAH_PREPARE.href)}
            accessibilityRole="button"
            accessibilityLabel={t("umrah.step.morePrepare")}
            accessibilityHint={t("a11y.umrah.prepareHint")}>
            <Button.Text>{t("umrah.step.morePrepare")}</Button.Text>
          </Button>
        </VStack>
      ) : null}
      {step.content === UMRAH_STEP_CONTENT.OPEN_DUA ? (
        <Callout tone={CALLOUT_TONE.INFO} live={false} body={t("umrah.duaNote")} />
      ) : null}

      {step.checklistItems ? (
        <SkyOccluder>
          <Section title={t("umrah.step.checklist")} kind={SECTION_KIND.LABEL}>
            <UmrahChecklist items={step.checklistItems} checked={checked} onToggle={onToggle} />
          </Section>
        </SkyOccluder>
      ) : null}
    </VStack>
  );
};
