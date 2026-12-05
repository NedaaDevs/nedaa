import { useState, type RefObject } from "react";
import type { HostInstance } from "react-native";
import { useTranslation } from "react-i18next";
import { addMinutes } from "date-fns";

import {
  Actionsheet,
  ActionsheetCloseButton,
  ActionsheetContent,
  ActionsheetTitle,
} from "@/components/ui/actionsheet";
import { ButtonPair } from "@/components/ui/button-pair";
import { Card } from "@/components/ui/card";
import { ErrorLine } from "@/components/ui/error-line";
import { HStack } from "@/components/ui/hstack";
import { SegmentedChoice } from "@/components/ui/segmented-choice";
import { Stepper } from "@/components/ui/stepper";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { UmrahRiteTime, useDuration, useRiteName } from "@/components/umrah/UmrahRiteTime";
import { READER_STEP_MINUTES, UMRAH_TIME_ZONE, UMRAH_TIMED_RITES } from "@/constants/UmrahGuide";
import { UMRAH_TIME_EDGE, type TimedRite, type UmrahTimeEdge } from "@/enums/umrah";
import { useClockTime } from "@/hooks/useClockTime";
import type { RiteVisit, UmrahRecord } from "@/types/umrah";
import { correctedVisits, edgeBounds, type CorrectionEdits } from "@/utils/umrahCorrection";
import { riteSpan, riteTimeOf, umrahMinutes } from "@/utils/umrahTime";

/** Test ids for the parts tests reach. */
export const CORRECTION_SHEET_PART = {
  START: "umrah-correction-start",
  END: "umrah-correction-end",
  SAVE: "umrah-correction-save",
  CANCEL: "umrah-correction-cancel",
  RITE: (rite: TimedRite) => `umrah-correction-rite-${rite}`,
} as const;

const EDGE_LABEL = {
  [UMRAH_TIME_EDGE.START]: "umrah.correction.start",
  [UMRAH_TIME_EDGE.END]: "umrah.correction.end",
} as const;

const EDGE_TEST_ID = {
  [UMRAH_TIME_EDGE.START]: CORRECTION_SHEET_PART.START,
  [UMRAH_TIME_EDGE.END]: CORRECTION_SHEET_PART.END,
} as const;

const NO_EDIT = { [UMRAH_TIME_EDGE.START]: 0, [UMRAH_TIME_EDGE.END]: 0 } as const;

type Props = {
  isOpen: boolean;
  record: UmrahRecord;
  /** When the sheet opened; no time moves past it. */
  now: Date;
  onClose: () => void;
  /** Writes the correction; false when it could not be saved. */
  onSave: (visits: RiteVisit[]) => Promise<boolean>;
  /** Where focus returns when the sheet closes without a save. */
  finalFocusRef?: RefObject<HostInstance | null>;
};

/** The record's one correction: any start or end, saved together. */
export const UmrahCorrectionSheet = (props: Props) => {
  const { isOpen, record, now, onClose, onSave, finalFocusRef } = props;
  const { t } = useTranslation();
  const visits = record.visits ?? [];
  const rites = UMRAH_TIMED_RITES.filter((rite) => riteSpan(visits, rite) !== null);
  const [edits, setEdits] = useState<CorrectionEdits>({});
  const [rite, setRite] = useState<TimedRite | null>(rites[0] ?? null);
  const [failed, setFailed] = useState(false);
  const [saving, setSaving] = useState(false);
  // Each opening starts from the record as saved.
  const [wasOpen, setWasOpen] = useState(isOpen);
  if (isOpen !== wasOpen) {
    setWasOpen(isOpen);
    if (isOpen) {
      setEdits({});
      setRite(rites[0] ?? null);
      setFailed(false);
    }
  }

  const changed = Object.values(edits).some(
    (edit) => edit[UMRAH_TIME_EDGE.START] !== 0 || edit[UMRAH_TIME_EDGE.END] !== 0
  );
  const moved = correctedVisits(visits, edits);
  const riteName = useRiteName();
  const setEdge = (each: TimedRite, edge: UmrahTimeEdge, minutes: number) => {
    setFailed(false);
    setEdits((current) => ({
      ...current,
      [each]: { ...(current[each] ?? NO_EDIT), [edge]: minutes },
    }));
  };
  const save = async () => {
    setSaving(true);
    // Cleared first, so a second failure mounts its line and is said again.
    setFailed(false);
    const saved = await onSave(moved);
    setSaving(false);
    setFailed(!saved);
  };

  return (
    <Actionsheet isOpen={isOpen} onClose={onClose} fitContent finalFocusRef={finalFocusRef}>
      <ActionsheetContent>
        {rite ? (
          <VStack gap="$group">
            <HStack alignItems="center" justifyContent="space-between" gap="$stack">
              <ActionsheetTitle>
                <Text size="headline" bold typography="title" color="$fg">
                  {t("umrah.correction.title")}
                </Text>
              </ActionsheetTitle>
              <ActionsheetCloseButton onPress={onClose} />
            </HStack>
            <Text size="lg" typography="body" color="$muted">
              {t("umrah.correction.once")}
            </Text>
            {rites.length > 1 ? (
              <SegmentedChoice
                options={rites}
                value={rite}
                onChange={setRite}
                label={riteName}
                accessibilityLabel={t("umrah.correction.rite")}
                optionTestID={CORRECTION_SHEET_PART.RITE}
              />
            ) : null}
            {[UMRAH_TIME_EDGE.START, UMRAH_TIME_EDGE.END].map((edge) => (
              <EdgeField
                key={`${rite}:${edge}`}
                visits={visits}
                edits={edits}
                rite={rite}
                edge={edge}
                now={now}
                disabled={saving}
                onChange={(minutes) => setEdge(rite, edge, minutes)}
              />
            ))}
            <Preview
              rite={riteName(rite)}
              time={riteTimeOf(moved, rite, record.resumed)}
              totalMinutes={umrahMinutes(moved, record.resumed)}
            />
            {failed ? <ErrorLine message={t("umrah.correction.failed")} announce /> : null}
            <ButtonPair
              primary={{
                label: t("umrah.correction.save"),
                onPress: save,
                disabled: !changed || saving,
                testID: CORRECTION_SHEET_PART.SAVE,
              }}
              secondary={{
                label: t("common.cancel"),
                onPress: onClose,
                testID: CORRECTION_SHEET_PART.CANCEL,
              }}
            />
          </VStack>
        ) : null}
      </ActionsheetContent>
    </Actionsheet>
  );
};

type EdgeFieldProps = {
  visits: readonly RiteVisit[];
  edits: CorrectionEdits;
  rite: TimedRite;
  edge: UmrahTimeEdge;
  now: Date;
  /** Held while a save runs: the save carries the times it started with. */
  disabled: boolean;
  onChange: (minutes: number) => void;
};

/** One start or end by the minute; once moved, it says what it was. */
const EdgeField = ({ visits, edits, rite, edge, now, disabled, onChange }: EdgeFieldProps) => {
  const { t } = useTranslation();
  const clock = useClockTime();
  const span = riteSpan(visits, rite);
  if (!span) return null;
  const original = edge === UMRAH_TIME_EDGE.START ? span.start : span.end;
  const offset = edits[rite]?.[edge] ?? 0;
  const bounds = edgeBounds(visits, edits, rite, edge, now);
  const time = clock(addMinutes(original, offset), UMRAH_TIME_ZONE);
  const was = clock(original, UMRAH_TIME_ZONE);
  const moved = offset !== 0;
  const label = t(EDGE_LABEL[edge]);
  const note = moved ? t("umrah.correction.was", { time: was.shown }) : t("umrah.makkahTime");
  return (
    <Card
      variant="outline"
      size="sm"
      flexDirection="row"
      alignItems="center"
      gap="$2"
      minHeight="$16"
      borderWidth={moved ? 2 : undefined}
      borderColor={moved ? "$fg" : undefined}>
      <VStack flex={1}>
        <Text size="lg" bold color="$fg">
          {label}
        </Text>
        <Text size="md" color="$muted">
          {note}
        </Text>
      </VStack>
      <Stepper
        value={offset}
        onChange={onChange}
        min={bounds.min}
        max={bounds.max}
        disabled={disabled}
        readerStep={READER_STEP_MINUTES}
        accessibilityLabel={
          moved ? label : t("a11y.sentences", { first: label, second: t("umrah.makkahTime") })
        }
        valueText={
          moved
            ? t("a11y.sentences", {
                first: time.spoken,
                second: t("umrah.correction.was", { time: was.spoken }),
              })
            : time.spoken
        }>
        <Text testID={EDGE_TEST_ID[edge]} size="xl" bold color="$fg" textAlign="center">
          {time.shown}
        </Text>
      </Stepper>
    </Card>
  );
};

type PreviewProps = {
  rite: string;
  time: ReturnType<typeof riteTimeOf>;
  totalMinutes: number;
};

/** The rite's time and the total as the correction would save them. */
const Preview = ({ rite, time, totalMinutes }: PreviewProps) => {
  const { t } = useTranslation();
  const total = useDuration()(totalMinutes);
  return (
    <Card variant="outline" gap="$1">
      {time ? <UmrahRiteTime rite={rite} span={time} /> : null}
      <Text
        size="label"
        typography="helper"
        color="$muted"
        accessibilityLabel={t("umrah.correction.total", { duration: total.spoken })}>
        {t("umrah.correction.total", { duration: total.shown })}
      </Text>
    </Card>
  );
};
