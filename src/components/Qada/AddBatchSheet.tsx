import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { MessageToast } from "@/components/feedback/MessageToast";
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
import { useQadaUndoToast } from "@/hooks/useQadaUndoToast";
import { useRamadanName } from "@/hooks/useRamadanName";
import { useSingleFlight } from "@/hooks/useSingleFlight";
import { useCountText } from "@/hooks/useRatioText";
import { useTodayClock } from "@/hooks/useTodayClock";
import type { QadaEntryChange, QadaHistory } from "@/services/qada-db";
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

/** `batch` opens the sheet filled in, to edit that batch. */
type Props = { open: boolean; onClose: () => void; batch?: QadaHistory | null };

/** A Ramadan by its Hijri year, or a name in the reader's own words. */
type Naming = number | typeof QADA_OTHER_RAMADAN;

/** Does the change leave the batch as it is? */
const changesNothing = (batch: QadaHistory, change: QadaEntryChange) =>
  change.count === batch.count &&
  change.notes === (batch.notes ?? null) &&
  change.ramadanYear === (batch.ramadan_year ?? null);

/**
 * A batch of days owed: how many, and the Ramadan, or the note, that names it.
 * New, or an open batch edited in place.
 */
export const AddBatchSheet = ({ open, onClose, batch = null }: Props) => {
  const { t } = useTranslation();
  const countText = useCountText();
  const ramadanName = useRamadanName();
  const locale = useAppStore((s) => s.locale);
  const western = usePreferencesStore((s) => s.useWesternNumerals);
  const hijriDaysOffset = useAppStore((s) => s.hijriDaysOffset);
  const timezone = useLocationStore((s) => s.locationDetails.timezone);
  const now = useTodayClock();
  const addMissed = useQadaStore((s) => s.addMissed);
  const updateEntry = useQadaStore((s) => s.updateEntry);
  const restoreEditedEntry = useQadaStore((s) => s.restoreEditedEntry);
  const offerUndo = useQadaUndoToast();
  const success = useHaptic(HAPTIC_FEEDBACK.SUCCESS);
  const [days, setDays] = useState<number>(QADA_BATCH_DAYS.MIN);
  const [chosen, setChosen] = useState<Naming | null>(null);
  const [note, setNote] = useState("");
  // The batch being edited, kept while the sheet slides away.
  const [editing, setEditing] = useState<QadaHistory | null>(null);
  const insets = useSafeAreaInsets();
  // The body's room under the pinned footer, so its last row scrolls clear of it.
  const [footerHeight, setFooterHeight] = useState(0);
  // The sheet takes taps while it slides away; one batch per opening.
  const [sent, setSent] = useState(false);
  const [shownOpen, setShownOpen] = useState(open);
  if (open !== shownOpen) {
    setShownOpen(open);
    if (open) {
      setSent(false);
      setEditing(batch);
      // Each opening seeds the form; a close resets nothing.
      setDays(batch?.count ?? QADA_BATCH_DAYS.MIN);
      setChosen(batch ? (batch.ramadan_year ?? QADA_OTHER_RAMADAN) : null);
      setNote(batch?.notes ?? "");
    }
  }
  // Set once the screen is told of this opening's close. gorhom calls the
  // onClose it held while open once more after the sheet leaves.
  const told = useRef(!open);
  useEffect(() => {
    told.current = !open;
  }, [open]);

  const years = recentRamadanYears({ now, timezone, hijriDaysOffset });
  // An edited batch keeps its own Ramadan among the choices, however old.
  const own = editing?.ramadan_year;
  const shownYears = own == null || years.includes(own) ? years : [...years, own];
  const namings: readonly Naming[] = [...shownYears, QADA_OTHER_RAMADAN];
  // Unchosen, the latest Ramadan that has begun names the batch.
  const naming = chosen ?? years[0];

  const close = () => {
    if (told.current) return;
    told.current = true;
    onClose();
  };

  // A batch already changed since the sheet opened refuses the edit; the sheet
  // closes, so opening it again shows the batch as it now is.
  const save = async (opened: QadaHistory, change: QadaEntryChange) => {
    if (changesNothing(opened, change)) {
      close();
      return;
    }
    const edited = await updateEntry(opened, change);
    if (!edited) {
      MessageToast.showError(t("qada.saveFailed"));
      close();
      return;
    }
    setSent(true);
    close();
    offerUndo(t("qada.batch.edited"), () => restoreEditedEntry(edited), t("a11y.qada.editUndone"));
    await success();
  };

  const add = async (change: QadaEntryChange) => {
    const added =
      change.ramadanYear === null
        ? await addMissed(change.count, change.notes ?? undefined)
        : await addMissed(change.count, undefined, change.ramadanYear);
    if (added) {
      setSent(true);
      await success();
      close();
    }
  };

  // A second tap while the write runs would write the batch twice.
  const run = useSingleFlight();
  const submit = () =>
    run(async () => {
      if (sent) return;
      const change: QadaEntryChange =
        naming === QADA_OTHER_RAMADAN
          ? { count: days, notes: note.trim() || null, ramadanYear: null }
          : { count: days, notes: null, ramadanYear: naming };
      await (editing ? save(editing, change) : add(change));
    });

  const daysText = t("qada.days", { count: days });
  const words = editing
    ? { submit: t("common.save"), days: t("qada.editBatch.daysLeft") }
    : {
        submit: localizeDigits(t("qada.addBatch.add", { count: days }), locale, western),
        days: t("qada.addBatch.days"),
      };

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
            <VStack gap="$stack" paddingHorizontal="$3.5" paddingVertical="$stack">
              <Text size="label" fontWeight="500" color="$muted">
                {t("qada.addBatch.name")}
              </Text>
              <SheetInput
                // An edit opens on what is there; the keyboard waits for a tap.
                autoFocus={!editing}
                style={{ minHeight: NOTE_MIN_HEIGHT }}
                value={note}
                onChangeText={setNote}
                maxLength={NOTE_MAX_LENGTH}
                placeholder={t("qada.addBatch.nameHint")}
                accessibilityLabel={t("qada.addBatch.name")}
              />
            </VStack>
          </ListGroup>
        ) : null}
        <Button size="lg" borderRadius="$pill" accessibilityLabel={words.submit} onPress={submit}>
          <Button.Text>{words.submit}</Button.Text>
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
                {words.days}
              </Text>
              <Stepper
                value={days}
                onChange={setDays}
                min={QADA_BATCH_DAYS.MIN}
                max={QADA_BATCH_DAYS.MAX}
                accessibilityLabel={words.days}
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
                accessibilityLabel={words.days}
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
