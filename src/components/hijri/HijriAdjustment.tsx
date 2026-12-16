import { useState } from "react";
import { useTranslation } from "react-i18next";

import { HijriDateHero } from "@/components/settings/HijriDateHero";
import { Card } from "@/components/ui/card";
import { HStack } from "@/components/ui/hstack";
import { Section } from "@/components/ui/section";
import { SkyOccluder } from "@/components/ui/sky-background";
import { SteppedSlider } from "@/components/ui/stepped-slider";
import { Text } from "@/components/ui/text";
import { HIDDEN_FROM_READER } from "@/constants/Accessibility";
import { SECTION_KIND } from "@/constants/Section";
import { useAppStore } from "@/stores/app";
import { usePreferencesStore } from "@/stores/preferences";
import { LTR_ISOLATE, localizeDigits } from "@/utils/digits";
import {
  HIJRI_NO_OFFSET,
  HIJRI_OFFSET_LIMIT,
  HIJRI_OFFSETS,
  hijriAdjustmentLabel,
} from "@/utils/hijriAdjustment";

const SIGN = { MINUS: "−", PLUS: "+" } as const;

type Props = {
  /** A label above the card, where the host lists it as a section. */
  section?: string;
  /** The line under the slider; unset keeps the moon-sighting line. */
  help?: string;
};

/**
 * Today's dates over the Hijri adjustment's slider: the hero follows a drag,
 * the store a release. Its parts are siblings, so the host's gap spaces them.
 */
export const HijriAdjustment = ({ section, help }: Props) => {
  const { t } = useTranslation();
  const locale = useAppStore((state) => state.locale);
  const hijriDaysOffset = useAppStore((state) => state.hijriDaysOffset);
  const setHijirOffset = useAppStore((state) => state.setHijirOffset);
  const useWesternNumerals = usePreferencesStore((state) => state.useWesternNumerals);
  // The offset under a drag; null once the drag lands or comes back.
  const [draft, setDraft] = useState<number | null>(null);

  const shown = draft ?? hijriDaysOffset;
  const label = (offset: number) => hijriAdjustmentLabel(offset, t);
  const limit = localizeDigits(String(HIJRI_OFFSET_LIMIT), locale, useWesternNumerals);
  // Held left to right, so RTL text keeps the sign in front of the figure.
  const end = (sign: string) => (
    <Text size="sm" fontWeight="600" color="$fg">
      {`${LTR_ISOLATE.OPEN}${sign}${limit}${LTR_ISOLATE.CLOSE}`}
    </Text>
  );

  const card = (
    <SkyOccluder>
      <Card gap="$3">
        {/* The slider speaks its name and value; this row is for the eye. */}
        <HStack
          {...HIDDEN_FROM_READER}
          alignItems="baseline"
          justifyContent="space-between"
          gap="$3">
          <Text flex={1} size="md" fontWeight="600" color="$fg">
            {t("settings.hijri.date.adjustmentHead")}
          </Text>
          <Text size="sm" fontWeight="600" color="$accentText">
            {label(shown)}
          </Text>
        </HStack>
        <SteppedSlider
          stops={HIJRI_OFFSETS}
          value={hijriDaysOffset}
          fillFrom={HIJRI_NO_OFFSET}
          onDraft={(offset) => setDraft(offset === hijriDaysOffset ? null : offset)}
          onChange={(offset) => {
            setDraft(null);
            setHijirOffset(offset);
          }}
          formatValue={label}
          accessibilityLabel={t("settings.hijri.date.adjustmentTitle")}
          startMark={end(SIGN.MINUS)}
          endMark={end(SIGN.PLUS)}
        />
        <Text size="helper" color="$muted">
          {help ?? t("settings.hijri.date.moonHelp")}
        </Text>
      </Card>
    </SkyOccluder>
  );

  return (
    <>
      <HijriDateHero offset={shown} />
      {section === undefined ? (
        card
      ) : (
        <Section title={section} kind={SECTION_KIND.LABEL}>
          {card}
        </Section>
      )}
    </>
  );
};
