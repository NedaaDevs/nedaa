import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Actionsheet, ActionsheetContent, ActionsheetTitle } from "@/components/ui/actionsheet";
import { Box } from "@/components/ui/box";
import { Button } from "@/components/ui/button";
import { HStack } from "@/components/ui/hstack";
import { ListGroup } from "@/components/ui/list-group";
import { SEGMENTED_FORM, SegmentedChoice } from "@/components/ui/segmented-choice";
import { SheetInput } from "@/components/ui/sheet-input";
import { Stepper } from "@/components/ui/stepper";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { HAPTIC_FEEDBACK } from "@/constants/Haptics";
import { QADA_BATCH_DAYS, QADA_OTHER_RAMADAN, QADA_QUICK_DAYS } from "@/constants/Qada";
import { useHaptic } from "@/hooks/useHaptic";
import { useRamadanName } from "@/hooks/useRamadanName";
import { useSingleFlight } from "@/hooks/useSingleFlight";
import { useCountText } from "@/hooks/useRatioText";
import { useTodayClock } from "@/hooks/useTodayClock";
import { useAppStore } from "@/stores/app";
import { useLocationStore } from "@/stores/location";
import { usePreferencesStore } from "@/stores/preferences";
import { useQadaStore } from "@/stores/qada";
import { localizeDigits } from "@/utils/digits";
import { recentRamadanYears } from "@/utils/qadaRamadan";

/** Notes past this length are cut. */
const NOTE_MAX_LENGTH = 200;
/** The bare field draws no box, so it sets its own 44pt touch target. */
const NOTE_MIN_HEIGHT = 44;

type Props = { open: boolean; onClose: () => void };

/** A Ramadan by its Hijri year, or a name in the reader's own words. */
type Naming = number | typeof QADA_OTHER_RAMADAN;

/** A new batch of days owed: how many, and the Ramadan, or the note, that names it. */
export const AddBatchSheet = ({ open, onClose }: Props) => {
  const { t } = useTranslation();
  const countText = useCountText();
  const ramadanName = useRamadanName();
  const locale = useAppStore((s) => s.locale);
  const western = usePreferencesStore((s) => s.useWesternNumerals);
  const hijriDaysOffset = useAppStore((s) => s.hijriDaysOffset);
  const timezone = useLocationStore((s) => s.locationDetails.timezone);
  const now = useTodayClock();
  const addMissed = useQadaStore((s) => s.addMissed);
  const success = useHaptic(HAPTIC_FEEDBACK.SUCCESS);
  const [days, setDays] = useState<number>(QADA_BATCH_DAYS.MIN);
  const years = recentRamadanYears({ now, timezone, hijriDaysOffset });
  const namings: readonly Naming[] = [...years, QADA_OTHER_RAMADAN];
  // Unchosen, the latest Ramadan that has begun names the batch.
  const [chosen, setChosen] = useState<Naming | null>(null);
  const naming = chosen ?? years[0];
  const [note, setNote] = useState("");
  const insets = useSafeAreaInsets();
  // The body's room under the pinned footer, so its last row scrolls clear of it.
  const [footerHeight, setFooterHeight] = useState(0);
  // The sheet takes taps while it slides away; one batch per opening.
  const [sent, setSent] = useState(false);
  const [shownOpen, setShownOpen] = useState(open);
  if (open !== shownOpen) {
    setShownOpen(open);
    if (open) setSent(false);
  }

  const close = () => {
    setDays(QADA_BATCH_DAYS.MIN);
    setChosen(null);
    setNote("");
    onClose();
  };

  // A second tap while the write runs would add the batch twice.
  const run = useSingleFlight();
  const submit = () =>
    run(async () => {
      if (sent) return;
      const added =
        naming === QADA_OTHER_RAMADAN
          ? await addMissed(days, note.trim() || undefined)
          : await addMissed(days, undefined, naming);
      if (added) {
        setSent(true);
        await success();
        close();
      }
    });

  const daysText = t("qada.days", { count: days });
  const submitText = localizeDigits(t("qada.addBatch.add", { count: days }), locale, western);

  // Pinned to the sheet's foot, which a keyboard raises; on a short screen the
  // keyboard covers the body's end, so the field being typed in sits here too.
  const footer = (
    <Box
      backgroundColor="$raised"
      paddingBottom={insets.bottom}
      onLayout={(event) => setFooterHeight(event.nativeEvent.layout.height)}>
      <VStack gap="$group" paddingHorizontal="$screen" paddingVertical="$stack">
        {naming === QADA_OTHER_RAMADAN ? (
          <ListGroup>
            <Box paddingHorizontal="$3.5" paddingVertical="$stack">
              <SheetInput
                autoFocus
                style={{ minHeight: NOTE_MIN_HEIGHT }}
                value={note}
                onChangeText={setNote}
                maxLength={NOTE_MAX_LENGTH}
                placeholder={t("qada.notesPlaceholder")}
                accessibilityLabel={t("qada.notes")}
              />
            </Box>
          </ListGroup>
        ) : null}
        <Button size="lg" borderRadius="$pill" accessibilityLabel={submitText} onPress={submit}>
          <Button.Text>{submitText}</Button.Text>
        </Button>
      </VStack>
    </Box>
  );

  return (
    <Actionsheet isOpen={open} onClose={close} fitContent footer={footer}>
      <ActionsheetContent>
        <VStack gap="$group" paddingBottom={footerHeight}>
          <HStack alignItems="center">
            <Box flex={1} alignItems="flex-start">
              <Button intent="link" onPress={close} accessibilityLabel={t("common.cancel")}>
                <Button.Text>{t("common.cancel")}</Button.Text>
              </Button>
            </Box>
            <ActionsheetTitle>
              <Text size="lg" bold typography="title" color="$fg">
                {t("qada.addBatch.missedDays")}
              </Text>
            </ActionsheetTitle>
            <Box flex={1} />
          </HStack>

          <ListGroup>
            <VStack gap="$stack" paddingHorizontal="$3.5" paddingVertical="$stack">
              <Text size="label" fontWeight="500" color="$muted">
                {t("qada.addBatch.days")}
              </Text>
              <Stepper
                value={days}
                onChange={setDays}
                min={QADA_BATCH_DAYS.MIN}
                max={QADA_BATCH_DAYS.MAX}
                accessibilityLabel={t("qada.addBatch.days")}
                valueText={daysText}>
                <Text size="headline" fontWeight="600" color="$fg" numeric>
                  {countText(days)}
                </Text>
              </Stepper>
              <SegmentedChoice
                form={SEGMENTED_FORM.COMPACT}
                options={QADA_QUICK_DAYS}
                value={days}
                onChange={setDays}
                accessibilityLabel={t("qada.addBatch.days")}
                label={String}
                spokenLabel={(quick) => t("qada.days", { count: quick })}
              />
            </VStack>
          </ListGroup>

          <ListGroup>
            <VStack gap="$stack" paddingHorizontal="$3.5" paddingVertical="$stack">
              <Text size="label" fontWeight="500" color="$muted">
                {t("qada.addBatch.whichRamadan")}
              </Text>
              <SegmentedChoice
                form={SEGMENTED_FORM.COMPACT}
                options={namings}
                value={naming}
                onChange={setChosen}
                accessibilityLabel={t("qada.addBatch.whichRamadan")}
                label={(option) =>
                  option === QADA_OTHER_RAMADAN
                    ? t("qada.addBatch.otherRamadan")
                    : ramadanName(option)
                }
              />
            </VStack>
          </ListGroup>
        </VStack>
      </ActionsheetContent>
    </Actionsheet>
  );
};
