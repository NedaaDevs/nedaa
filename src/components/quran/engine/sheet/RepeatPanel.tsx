import { Repeat } from "lucide-react-native";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";

import { Button } from "@/components/ui/button";
import { ErrorLine } from "@/components/ui/error-line";
import { SegmentedChoice, SEGMENTED_FORM } from "@/components/ui/segmented-choice";
import { Stepper } from "@/components/ui/stepper";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import {
  REPEAT_EACH,
  REPEAT_EACH_OPTIONS,
  REPEAT_PASSAGE,
  REPEAT_PASSAGE_OPTIONS,
  type RepeatEach,
  type RepeatPassage,
} from "@/constants/QuranRepeat";
import {
  ayahAtOrdinal,
  ayahOrdinal,
  mushafAyahCount,
  type AyahsIn,
  type RepeatChoice,
} from "@/services/quran-audio/repeatPlan";
import type { AyahRef } from "@/utils/mushafAddress";
import { formatNumberToLocale } from "@/utils/number";
import { localizedSurahName } from "@/utils/surahName";

type Props = {
  /** The ayah From and To open on. */
  start: AyahRef;
  ayahsIn: AyahsIn;
  /** Resolves true once the passage plays; false keeps the panel, saying so. */
  onStart: (choice: RepeatChoice) => Promise<boolean>;
};

/** Repeat's choices: the passage, each ayah's times and the passage's. */
export const RepeatPanel = ({ start, ayahsIn, onStart }: Props) => {
  const { t } = useTranslation();
  const at = (ref: AyahRef) => ayahOrdinal(ref, ayahsIn);
  const [from, setFrom] = useState(at(start));
  const [to, setTo] = useState(at(start));
  const [each, setEach] = useState<RepeatEach>(REPEAT_EACH.ONCE);
  const [passage, setPassage] = useState<RepeatPassage>(REPEAT_PASSAGE.THREE);
  const last = mushafAyahCount(ayahsIn);
  const refAt = (ordinal: number) => ayahAtOrdinal(ordinal, ayahsIn) ?? start;
  const named = (ordinal: number) => {
    const { surah, ayah } = refAt(ordinal);
    const name = localizedSurahName(surah);
    return t("quran.ayahSheet.title", { surah: name, ayah: formatNumberToLocale(String(ayah)) });
  };
  // To never sits before From: a From moved past it takes To along.
  const moveFrom = (next: number) => {
    setFrom(next);
    if (next > to) setTo(next);
  };
  const times = (count: number) => t("quran.repeat.times", { count });
  const [failed, setFailed] = useState(false);
  // Only the latest press, while the panel shows, may report.
  const presses = useRef(0);
  useEffect(
    () => () => {
      presses.current++;
    },
    []
  );
  const begin = async () => {
    setFailed(false);
    const press = ++presses.current;
    const choice = { from: refAt(from), to: refAt(to), each, passage };
    const started = await onStart(choice).catch(() => false);
    if (press === presses.current && !started) setFailed(true);
  };

  const field = (label: string, value: number, min: number, onChange: (n: number) => void) => (
    <VStack gap="$inline">
      <Text size="sm" color="$muted">
        {label}
      </Text>
      <Stepper
        value={value}
        onChange={onChange}
        min={min}
        max={last}
        accessibilityLabel={label}
        valueText={named(value)}>
        <Text size="md" color="$fg" textAlign="center" numberOfLines={2}>
          {named(value)}
        </Text>
      </Stepper>
    </VStack>
  );

  return (
    <VStack gap="$group">
      {failed ? <ErrorLine message={t("quran.ayahSheet.playFailed")} announce /> : null}
      {field(t("quran.repeat.from"), from, 1, moveFrom)}
      {field(t("quran.repeat.to"), to, from, setTo)}
      <VStack gap="$inline">
        <Text size="sm" color="$muted">
          {t("quran.repeat.each")}
        </Text>
        <SegmentedChoice
          options={REPEAT_EACH_OPTIONS}
          value={each}
          onChange={setEach}
          accessibilityLabel={t("quran.repeat.each")}
          label={(n) => (n === REPEAT_EACH.ONCE ? times(n) : formatNumberToLocale(String(n)))}
          spokenLabel={times}
        />
      </VStack>
      <VStack gap="$inline">
        <Text size="sm" color="$muted">
          {t("quran.repeat.passage")}
        </Text>
        <SegmentedChoice
          options={REPEAT_PASSAGE_OPTIONS}
          value={passage}
          onChange={setPassage}
          accessibilityLabel={t("quran.repeat.passage")}
          form={SEGMENTED_FORM.COMPACT}
          label={(n) =>
            n === REPEAT_PASSAGE.UNTIL_STOP
              ? t("quran.repeat.untilStop")
              : n === REPEAT_PASSAGE.ONCE
                ? times(n)
                : formatNumberToLocale(String(n))
          }
          spokenLabel={(n) =>
            n === REPEAT_PASSAGE.UNTIL_STOP ? t("quran.repeat.untilStop") : times(n)
          }
        />
      </VStack>
      <Button onPress={() => void begin()} accessibilityLabel={t("quran.repeat.start")}>
        <Button.Icon as={Repeat} />
        <Button.Text>{t("quran.repeat.start")}</Button.Text>
      </Button>
    </VStack>
  );
};
