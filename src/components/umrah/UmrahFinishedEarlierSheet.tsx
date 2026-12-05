import { useState } from "react";
import { useTranslation } from "react-i18next";
import { addMinutes } from "date-fns";

import {
  Actionsheet,
  ActionsheetCloseButton,
  ActionsheetContent,
  ActionsheetTitle,
} from "@/components/ui/actionsheet";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { HStack } from "@/components/ui/hstack";
import { SpokenStatus } from "@/components/ui/live-region";
import { Pressable } from "@/components/ui/pressable";
import { Stepper } from "@/components/ui/stepper";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { useDuration, UmrahRiteTime } from "@/components/umrah/UmrahRiteTime";
import { UMRAH_STAGES, UMRAH_TIME_ZONE } from "@/constants/UmrahGuide";
import { UMRAH_STAGE, type TimedRite } from "@/enums/umrah";
import { useClockTime } from "@/hooks/useClockTime";
import type { ActiveProgress } from "@/types/umrah";
import {
  clockMinutesBetween,
  endTimeBounds,
  riteTime,
  type EndTimeBounds,
} from "@/utils/umrahTime";

/** Test ids for the parts tests reach. */
export const FINISHED_EARLIER_PART = {
  SET_END: "umrah-finished-earlier-set-end",
  STILL: "umrah-finished-earlier-still",
  LAST_LAP: "umrah-finished-earlier-last-lap",
  SAVE: "umrah-finished-earlier-save",
} as const;

/** Minutes one screen-reader swipe moves the end time; the buttons move 1. */
export const READER_STEP_MINUTES = 5;

type Props = {
  isOpen: boolean;
  progress: ActiveProgress;
  /** When the guide asked; the latest end it allows. */
  now: Date;
  /** The rite has not ended: it is not asked again in this visit. */
  onStill: () => void;
  onSave: (end: Date) => void;
};

/** Asks once whether a long rite ended earlier, and takes the end time. */
export const UmrahFinishedEarlierSheet = ({ isOpen, progress, now, onStill, onSave }: Props) => {
  const { t } = useTranslation();
  // An answer closes the question at once; the sheet keeps what it asked
  // about while it slides away.
  const [held, setHeld] = useState(progress);
  if (isOpen && held !== progress) setHeld(progress);
  const shown = isOpen ? progress : held;
  const open = shown.openVisit;
  // Picking belongs to the visit asked about, so a later question opens fresh.
  const [pickingFor, setPickingFor] = useState<string | null>(null);
  const picking = open !== null && pickingFor === open.enteredAt;
  const bounds = endTimeBounds(shown, now);
  const stage = UMRAH_STAGES.find((each) => each.id === open?.rite);
  const riteName = stage ? t(stage.titleKey) : "";
  const heading = t(picking ? "umrah.tooLong.pickTitle" : "umrah.tooLong.title", {
    rite: riteName,
  });
  return (
    // A close by the person answers "still doing", so it is asked once. A
    // close from code, after an answer, answers nothing.
    <Actionsheet isOpen={isOpen} onClose={isOpen ? onStill : undefined} fitContent>
      <ActionsheetContent>
        {open && bounds && stage ? (
          <VStack gap="$group">
            <HStack alignItems="center" justifyContent="space-between" gap="$stack">
              <ActionsheetTitle>
                <Text size="headline" bold typography="title" color="$fg">
                  {heading}
                </Text>
              </ActionsheetTitle>
              <ActionsheetCloseButton onPress={onStill} />
            </HStack>
            {picking ? (
              <Picking
                progress={shown}
                rite={open.rite}
                enteredAt={open.enteredAt}
                riteName={riteName}
                bounds={bounds}
                onSave={onSave}
              />
            ) : (
              <Asked
                began={new Date(open.enteredAt)}
                riteName={riteName}
                now={now}
                onSetEnd={() => setPickingFor(open.enteredAt)}
                onStill={onStill}
              />
            )}
            {/* The question gives way to the time field in place. */}
            <SpokenStatus message={picking ? heading : null} queue />
          </VStack>
        ) : null}
      </ActionsheetContent>
    </Actionsheet>
  );
};

type AskedProps = {
  /** When the open visit began: the question is about this visit. */
  began: Date;
  riteName: string;
  now: Date;
  onSetEnd: () => void;
  onStill: () => void;
};

/** When the rite began and how long ago, and the two answers. */
const Asked = ({ began, riteName, now, onSetEnd, onStill }: AskedProps) => {
  const { t } = useTranslation();
  const clock = useClockTime();
  const duration = useDuration();
  const time = clock(began, UMRAH_TIME_ZONE);
  const ago = duration(clockMinutesBetween(began, now));
  const stillLabel = t("umrah.tooLong.still", { rite: riteName });
  return (
    <VStack gap="$group">
      <Text
        size="lg"
        typography="body"
        color="$muted"
        accessibilityLabel={t("umrah.tooLong.body", {
          rite: riteName,
          time: time.spoken,
          duration: ago.spoken,
        })}>
        {t("umrah.tooLong.body", { rite: riteName, time: time.shown, duration: ago.shown })}
      </Text>
      <VStack gap="$2">
        <Button
          size="lg"
          intent="primary"
          testID={FINISHED_EARLIER_PART.SET_END}
          onPress={onSetEnd}
          accessibilityRole="button"
          accessibilityLabel={t("umrah.tooLong.setEnd")}>
          <Button.Text>{t("umrah.tooLong.setEnd")}</Button.Text>
        </Button>
        <Button
          size="lg"
          intent="outline"
          testID={FINISHED_EARLIER_PART.STILL}
          onPress={onStill}
          accessibilityRole="button"
          accessibilityLabel={stillLabel}>
          <Button.Text>{stillLabel}</Button.Text>
        </Button>
      </VStack>
      <Text size="md" typography="helper" color="$muted">
        {t("umrah.tooLong.once")}
      </Text>
    </VStack>
  );
};

type PickingProps = {
  progress: ActiveProgress;
  rite: TimedRite;
  /** When the open visit began. */
  enteredAt: string;
  riteName: string;
  bounds: EndTimeBounds;
  onSave: (end: Date) => void;
};

/** The last lap as one tap, the end by the minute, and the new rite time. */
const Picking = ({ progress, rite, enteredAt, riteName, bounds, onSave }: PickingProps) => {
  const { t } = useTranslation();
  const clock = useClockTime();
  // Minutes after the earliest end allowed; it opens on the earliest.
  const [offset, setOffset] = useState(0);
  const most = clockMinutesBetween(bounds.earliest, bounds.latest);
  const end = addMinutes(bounds.earliest, offset);
  const endTime = clock(end, UMRAH_TIME_ZONE);
  const span = riteTime(
    progress,
    [...progress.visits, { rite, enteredAt, leftAt: end.toISOString() }],
    rite
  );
  const lastLapKey = rite === UMRAH_STAGE.SAI ? "umrah.tooLong.lastLap" : "umrah.tooLong.lastRound";
  const lastLap = bounds.lastLap ? clock(bounds.lastLap, UMRAH_TIME_ZONE) : null;
  return (
    <VStack gap="$group">
      {lastLap ? (
        <Pressable
          testID={FINISHED_EARLIER_PART.LAST_LAP}
          onPress={() => setOffset(0)}
          accessibilityRole="button"
          accessibilityLabel={t("a11y.sentences", { first: t(lastLapKey), second: lastLap.spoken })}
          accessibilityState={{ selected: offset === 0 }}
          minHeight="$12"
          paddingVertical="$1"
          paddingHorizontal="$4"
          borderRadius="$control"
          borderWidth={offset === 0 ? 2 : 1}
          borderColor={offset === 0 ? "$accent" : "$border"}>
          <HStack flex={1} alignItems="center" justifyContent="space-between" gap="$3">
            <Text flex={1} size="label" bold color="$fg">
              {t(lastLapKey)}
            </Text>
            <Text size="label" bold color="$fg">
              {lastLap.shown}
            </Text>
          </HStack>
        </Pressable>
      ) : null}
      <Card variant="outline" size="sm" flexDirection="row" alignItems="center" gap="$2">
        <VStack flex={1}>
          <Text size="lg" bold color="$fg">
            {t("umrah.tooLong.endTime")}
          </Text>
          <Text size="md" color="$muted">
            {t("umrah.makkahTime")}
          </Text>
        </VStack>
        <Stepper
          value={offset}
          onChange={setOffset}
          min={0}
          max={most}
          readerStep={READER_STEP_MINUTES}
          accessibilityLabel={t("a11y.sentences", {
            first: t("umrah.tooLong.endTime"),
            second: t("umrah.makkahTime"),
          })}
          valueText={endTime.spoken}>
          <Text size="xl" bold color="$fg" textAlign="center">
            {endTime.shown}
          </Text>
        </Stepper>
      </Card>
      {span ? (
        <Card variant="outline">
          <UmrahRiteTime rite={riteName} span={span} />
        </Card>
      ) : null}
      <Button
        size="lg"
        intent="primary"
        testID={FINISHED_EARLIER_PART.SAVE}
        onPress={() => onSave(end)}
        accessibilityRole="button"
        accessibilityLabel={t("umrah.tooLong.save")}>
        <Button.Text>{t("umrah.tooLong.save")}</Button.Text>
      </Button>
    </VStack>
  );
};
