import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, View, type ViewInstance } from "react-native";
import { useLocalSearchParams, Stack, Redirect } from "expo-router";
import * as ExpoAlarm from "expo-alarm";
import { useTranslation } from "react-i18next";

import { VStack } from "@/components/ui/vstack";
import { HStack } from "@/components/ui/hstack";
import { Text } from "@/components/ui/text";
import { Button } from "@/components/ui/button";
import { COUNT_DIRECTION, Countdown } from "@/components/ui/countdown";

import { useAlarmScreen, type EmergencyQuietControl } from "@/hooks/useAlarmScreen";
import { useAlarmLarge } from "@/hooks/useAlarmLarge";
import { useAlarmPrayer } from "@/hooks/useAlarmPrayer";
import { useClockTime } from "@/hooks/useClockTime";
import { useMinuteClock } from "@/hooks/useMinuteClock";
import { useQuietOffer } from "@/hooks/useQuietOffer";
import ArabicSaying from "@/components/alarm/ArabicSaying";
import { TaskShell, TaskStart } from "@/components/alarm/challenges";
import EmergencyQuiet from "@/components/alarm/challenges/EmergencyQuiet";
import QuietBanner, { QuietStatus } from "@/components/alarm/challenges/QuietBanner";
import RingingHalo from "@/components/alarm/challenges/RingingHalo";
import { RingingPanes } from "@/components/alarm/RingingColumn";
import RingingGround from "@/components/alarm/RingingGround";
import SolvedPanel from "@/components/alarm/challenges/SolvedPanel";
import type { WakeTask } from "@/types/alarm";
import { PRESENTATION } from "@/constants/Navigation";
import {
  RINGING_CALL,
  RINGING_HALO,
  RINGING_PART,
  RINGING_TIME,
  RINGING_TYPE,
  SNOOZE_PLACE,
} from "@/constants/AlarmRinging";
import { COUNT_WIDEST } from "@/constants/Countdown";
import { ScheduledAlarmType } from "@/enums/alarm";
import { useAlarmStore } from "@/stores/alarm";
import { useAppStore } from "@/stores/app";
import { usePreferencesStore } from "@/stores/preferences";
import { deviceTimeZone } from "@/utils/date";
import { canSnoozeWith } from "@/utils/emergencyQuiet";
import { localizeDigits } from "@/utils/digits";
import { focusOn } from "@/utils/accessibilityFocus";
import { SCREENSHOT_ALARM_TASK } from "@/constants/Screenshot";
import { IS_SCREENSHOT_MODE } from "@/screenshot-mode/flag";
import { isAlarmDue } from "@/utils/alarmDue";
import { useAlarmWorkFirst } from "@/utils/alarmWorkFirst";
import { waitForHydration } from "@/utils/storeHydration";
import { withTimeout } from "@/utils/withTimeout";
import { ALARM_HYDRATION_TIMEOUT_MS, ALARM_SCREEN_READ_TIMEOUT_MS } from "@/constants/Alarm";
import { ringingHeader, ringingTypeOf, snoozePlace } from "@/utils/alarmRinging";
import { formatTimeRemaining } from "@/utils/timeRemaining";
import { wayOutShown } from "@/utils/taskClock";
import { isNonEmpty, type TaskRunSnapshot } from "@/utils/taskRun";

const SECONDS_PER_MINUTE = 60;

/** Snoozes left when the button starts to show the count; the label always says it. */
const LAST_SNOOZE = 1;

const DUE_STATUS = { CHECKING: "checking", DUE: "due", NOT_DUE: "notDue" } as const;
type DueStatus = (typeof DUE_STATUS)[keyof typeof DUE_STATUS];

type TaskRun = Readonly<{
  /** When the task screen last opened, in epoch ms. */
  openedAt: number;
  snoozed: boolean;
  open: boolean;
  /** Where Back left the run, so reopening resumes it. */
  saved?: TaskRunSnapshot;
}>;

// Links reach this route before the alarm rings (the status bar's next-alarm
// entry, a stale Live Activity); only a ringing alarm may open the challenge.
export default function AlarmRoute() {
  const { alarmType, alarmId, task } = useLocalSearchParams<{
    alarmType: string;
    alarmId: string;
    task?: string;
  }>();
  const [status, setStatus] = useState<DueStatus>(DUE_STATUS.CHECKING);
  // The ringing screen adds its hold before this release reaches a read.
  useAlarmWorkFirst(status === DUE_STATUS.CHECKING);

  useEffect(() => {
    let active = true;
    // A held queue answers late or never; past the limit the record decides.
    Promise.all([
      withTimeout(ExpoAlarm.getPendingChallenge(), ALARM_SCREEN_READ_TIMEOUT_MS, null),
      waitForHydration(useAlarmStore.persist, { timeoutMs: ALARM_HYDRATION_TIMEOUT_MS }),
    ]).then(([pending]) => {
      if (!active) return;
      // Read once: a late answer or a snooze's new record cannot change it.
      const record = useAlarmStore.getState().scheduledAlarms[alarmId];
      const due = isAlarmDue({
        alarmId,
        record,
        pendingAlarmId: pending?.alarmId ?? null,
        now: Date.now(),
      });
      setStatus(due ? DUE_STATUS.DUE : DUE_STATUS.NOT_DUE);
    });
    return () => {
      active = false;
    };
  }, [alarmId]);

  if (status === DUE_STATUS.CHECKING) return null;
  if (status === DUE_STATUS.NOT_DUE) return <Redirect href="/" />;
  // Keyed, so the next alarm starts with none of this one's state.
  // A screenshot of the task opens it with no press; nothing else can.
  const taskOpen = IS_SCREENSHOT_MODE && task === SCREENSHOT_ALARM_TASK.OPEN;
  return (
    <AlarmTriggeredScreen
      key={alarmId}
      alarmId={alarmId}
      alarmType={alarmType}
      taskOpen={taskOpen}
    />
  );
}

function AlarmTriggeredScreen({
  alarmId,
  alarmType,
  taskOpen,
}: {
  alarmId: string;
  alarmType: string;
  taskOpen: boolean;
}) {
  const {
    isSnoozed,
    isDismissed,
    stopDisabled,
    snoozeDisabled,
    snoozeEndTime,
    snoozeTimeRemaining,
    snoozeIsOpen,
    snoozeEnabled,
    snoozeMinutes,
    remainingSnoozes,
    tasks,
    handleChallengeComplete,
    handlePlainStop,
    handleClose,
    handleStop,
    handleSnooze,
    handleQuietStart,
    handleQuietEnd,
    emergency,
  } = useAlarmScreen(alarmId, alarmType);

  const type = ringingTypeOf(alarmType);

  // The task run of this ring; Back keeps it, a snooze starting or ending
  // drops it.
  const [run, setRun] = useState<TaskRun | null>(() =>
    taskOpen ? { openedAt: Date.now(), snoozed: false, open: true } : null
  );
  if (run && run.snoozed !== isSnoozed) setRun(null);
  const openTask = () =>
    setRun({ openedAt: Date.now(), snoozed: isSnoozed, open: true, saved: run?.saved });
  // A film's open step sets the param once the ringing screen is up.
  const openedByParam = useRef(taskOpen);
  useEffect(() => {
    if (!taskOpen || openedByParam.current) return;
    openedByParam.current = true;
    setRun({ openedAt: Date.now(), snoozed: false, open: true });
  }, [taskOpen]);
  const closeTask = (saved: TaskRunSnapshot) => {
    if (run) setRun({ ...run, open: false, saved });
  };

  return (
    <>
      <Stack.Screen
        options={{
          gestureEnabled: false,
          headerShown: false,
          presentation: PRESENTATION.FULL_SCREEN_MODAL,
        }}
      />
      <RingingGround>
        {run?.open && isNonEmpty(tasks) ? (
          <RingingPanes
            // The task holds the sound, so the ring beside it stays still.
            face={<TaskRingingFace alarmId={alarmId} alarmType={type} />}
            task={
              <VStack flex={1} paddingVertical="$section">
                <TaskShell
                  tasks={tasks}
                  openedAt={run.openedAt}
                  resume={run.saved}
                  audible={!run.snoozed && emergency.quietUntil === null}
                  onComplete={handleChallengeComplete}
                  onStop={handleStop}
                  onBack={closeTask}
                  onQuietStart={handleQuietStart}
                  onQuietEnd={handleQuietEnd}
                  emergency={emergency}
                  solved={<SolvedPanel alarmId={alarmId} alarmType={type} onClose={handleClose} />}
                />
              </VStack>
            }
          />
        ) : isSnoozed && snoozeEndTime ? (
          <SnoozedView
            snoozeTimeRemaining={snoozeTimeRemaining}
            tasks={tasks}
            disabled={stopDisabled}
            onStart={openTask}
            onStop={handlePlainStop}
          />
        ) : (
          <ActiveAlarmView
            alarmId={alarmId}
            alarmType={type}
            tasks={tasks}
            snooze={{
              open: snoozeIsOpen,
              enabled: snoozeEnabled,
              minutes: snoozeMinutes,
              left: remainingSnoozes,
            }}
            emergency={emergency}
            // A run Back left with the way out showing keeps the quiet hidden.
            wayOut={run?.saved ? wayOutShown(run.saved.clock) : false}
            stopDisabled={stopDisabled}
            snoozeDisabled={snoozeDisabled}
            onStart={openTask}
            onStop={handlePlainStop}
            onSnooze={handleSnooze}
          />
        )}
        <QuietStatus
          quietUntil={emergency.quietUntil}
          used={emergency.used && !emergency.snoozed && !isDismissed}
        />
      </RingingGround>
    </>
  );
}

function SnoozedView({
  snoozeTimeRemaining,
  tasks,
  disabled,
  onStart,
  onStop,
}: {
  snoozeTimeRemaining: number;
  tasks: readonly WakeTask[];
  /** The alarm is ending; its controls take no press. */
  disabled: boolean;
  onStart: () => void;
  onStop: () => void;
}) {
  const { t } = useTranslation();
  const locale = useAppStore((state) => state.locale);
  const western = usePreferencesStore((state) => state.useWesternNumerals);
  const digits = (text: string) => localizeDigits(text, locale, western);
  // Said in whole minutes, so the label changes once a minute, not each second.
  const minutesLeft = Math.ceil(snoozeTimeRemaining / SECONDS_PER_MINUTE);

  return (
    <RingingPanes
      face={
        <VStack
          flex={1}
          alignItems="center"
          justifyContent="center"
          gap="$inline"
          paddingVertical="$section">
          <Text size="lg" fontWeight="500" color="$muted" accessibilityRole="header">
            {t("alarm.snoozed")}
          </Text>
          <View
            accessible
            accessibilityLabel={t("a11y.alarm.countdown", {
              time: t("common.minute", { count: minutesLeft }),
            })}>
            <Countdown
              value={digits(formatTimeRemaining(snoozeTimeRemaining))}
              reserve={digits(COUNT_WIDEST.minutes)}
              counting={COUNT_DIRECTION.DOWN}
              openKey={0}
              switchKey=""
              centred
              fontSize={RINGING_TYPE.COUNT.fontSize}
              lineHeight={RINGING_TYPE.COUNT.lineHeight}
              fontWeight="600"
              color="$fg"
            />
          </View>
          <Text size="lg" fontWeight="500" color="$muted" textAlign="center">
            {t("alarm.untilRingsAgain")}
          </Text>
        </VStack>
      }
      foot={
        <VStack paddingBottom="$section">
          <TaskStart tasks={tasks} disabled={disabled} onStart={onStart} onStop={onStop} />
        </VStack>
      }
    />
  );
}

type Snooze = Readonly<{
  /** A snooze is left. */
  open: boolean;
  enabled: boolean;
  minutes: number;
  left: number;
}>;

function ActiveAlarmView({
  alarmId,
  alarmType,
  tasks,
  snooze,
  emergency,
  wayOut,
  stopDisabled,
  snoozeDisabled,
  onStart,
  onStop,
  onSnooze,
}: {
  alarmId: string;
  alarmType: ScheduledAlarmType;
  tasks: readonly WakeTask[];
  snooze: Snooze;
  emergency: EmergencyQuietControl;
  wayOut: boolean;
  /** Stop began, or a snooze request still within its wait. */
  stopDisabled: boolean;
  /** Stop or a snooze request began. */
  snoozeDisabled: boolean;
  onStart: () => void;
  onStop: () => void;
  onSnooze: () => void;
}) {
  const { t } = useTranslation();
  const quietOffer = useQuietOffer(emergency, wayOut);
  const alarmPrayer = useAlarmPrayer(alarmId, alarmType);
  const { prayer, moment } = alarmPrayer;
  const quiet = emergency.quietUntil !== null;
  const header = ringingHeader(alarmType, moment !== null);

  // Announced and focused once per screen; a re-render must not repeat it.
  const announced = useRef(false);
  const mainButton = useRef<ViewInstance>(null);
  useEffect(() => {
    if (announced.current) return;
    announced.current = true;
    AccessibilityInfo.announceForAccessibility(t(header.announcementKey, { prayer }));
    focusOn(mainButton.current);
  }, [t, prayer, header.announcementKey]);

  return (
    <RingingPanes
      face={<RingingFace {...alarmPrayer} alarmType={alarmType} breathing={!quiet} />}
      foot={
        <VStack gap="$stack" paddingBottom="$section">
          {emergency.quietUntil !== null && <QuietBanner until={emergency.quietUntil} />}
          <TaskStart
            ref={mainButton}
            tasks={tasks}
            disabled={stopDisabled}
            onStart={onStart}
            onStop={onStop}
          />
          {/* The confirm stands in snooze's place; a running quiet holds none. */}
          {canSnoozeWith(!quietOffer.confirmOpen, emergency.quietUntil) && (
            <SnoozeSlot snooze={snooze} disabled={snoozeDisabled} onSnooze={onSnooze} />
          )}
          <EmergencyQuiet control={emergency} offer={quietOffer} />
        </VStack>
      }
    />
  );
}

const TaskRingingFace = ({
  alarmId,
  alarmType,
}: {
  alarmId: string;
  alarmType: ScheduledAlarmType;
}) => {
  const alarmPrayer = useAlarmPrayer(alarmId, alarmType);
  return <RingingFace {...alarmPrayer} alarmType={alarmType} breathing={false} />;
};

/** The alarm's name and its time over the ring, and Fajr's call under it. */
const RingingFace = ({
  alarm,
  prayer,
  moment,
  alarmType,
  breathing,
}: ReturnType<typeof useAlarmPrayer> & {
  alarmType: ScheduledAlarmType;
  breathing: boolean;
}) => {
  const { t } = useTranslation();
  const now = useMinuteClock();
  const clockTime = useClockTime();

  const header = ringingHeader(alarmType, moment !== null);
  const time =
    header.time === RINGING_TIME.PRAYER && moment
      ? clockTime(moment.time, moment.timezone)
      : clockTime(now, deviceTimeZone());
  const name = t(header.nameKey);
  const heading = t(header.headingKey, { alarm, time: time.spoken });
  const call = RINGING_CALL[alarmType];
  const large = useAlarmLarge();
  const ringScale = large?.ring ?? 1;
  const ring = RINGING_HALO.SIZE * ringScale;
  const timeScale = large?.time ?? 1;
  // In a short window the ring would cross the call, so it is left out.
  const [ringRoom, setRingRoom] = useState<number | null>(null);
  const ringFits = ringRoom === null || ringRoom >= ring;

  const ringed = (
    <>
      {ringFits ? <RingingHalo breathing={breathing} /> : null}
      <View accessible accessibilityRole="header" accessibilityLabel={heading}>
        <VStack alignItems="center" gap="$tight">
          {prayer ? (
            <Text size="lg" fontWeight="500" color="$muted" textAlign="center">
              {t("alarm.ringing.prayerAlarm")}
            </Text>
          ) : null}
          <Text
            fontSize={RINGING_TYPE.NAME.fontSize}
            lineHeight={RINGING_TYPE.NAME.lineHeight}
            bold
            color="$fg"
            textAlign="center">
            {name}
          </Text>
          <HStack
            alignItems="baseline"
            justifyContent="center"
            gap="$inline"
            maxWidth={RINGING_HALO.TIME_WIDTH * ringScale}>
            <Text
              fontSize={RINGING_TYPE.TIME.fontSize * timeScale}
              lineHeight={RINGING_TYPE.TIME.lineHeight * timeScale}
              fontWeight="600"
              color="$fg"
              numeric
              numberOfLines={1}
              adjustsFontSizeToFit
              flexShrink={1}
              minWidth={0}>
              {time.figure}
            </Text>
            {time.period ? (
              <Text size="headline" fontWeight="600" color="$fg" flexShrink={0}>
                {time.period}
              </Text>
            ) : null}
          </HStack>
        </VStack>
      </View>
    </>
  );

  return (
    <VStack flex={1} alignItems="center" justifyContent="center" paddingVertical="$section">
      {call ? (
        <>
          {/* Up to the ring's height, so the call stands clear of it. */}
          <VStack
            testID={RINGING_PART.RING_ROOM}
            onLayout={({ nativeEvent }) => setRingRoom(nativeEvent.layout.height)}
            flexGrow={1}
            maxHeight={ring * RINGING_HALO.SCALE}
            alignSelf="stretch"
            alignItems="center"
            justifyContent="center">
            {ringed}
          </VStack>
          <VStack testID={RINGING_PART.CALL} paddingTop="$stack">
            <ArabicSaying
              {...call}
              type={RINGING_TYPE.CALL}
              meaningSize="md"
              color="$fg"
              fontWeight="600"
            />
          </VStack>
        </>
      ) : (
        ringed
      )}
    </VStack>
  );
};

/** Snooze, or one line in its place, so the main button keeps its place. */
const SnoozeSlot = ({
  snooze,
  disabled,
  onSnooze,
}: {
  snooze: Snooze;
  disabled: boolean;
  onSnooze: () => void;
}) => {
  const { t } = useTranslation();

  const place = snoozePlace(snooze.open, snooze.enabled);
  if (place !== SNOOZE_PLACE.BUTTON) {
    return (
      <VStack testID={RINGING_PART.SNOOZE_OFF} minHeight="$16" justifyContent="center">
        <Text size="lg" fontWeight="500" color="$muted" textAlign="center">
          {t(place)}
        </Text>
      </VStack>
    );
  }

  const title = t("alarm.ringing.snooze", { count: snooze.minutes });
  const left = t("alarm.ringing.snoozesLeft", { count: snooze.left });
  return (
    <Button
      intent="outline"
      size="xl"
      borderWidth={1.5}
      borderColor="$hairline"
      backgroundColor="$surface"
      borderRadius="$control"
      disabled={disabled}
      onPress={onSnooze}
      accessibilityLabel={t("a11y.join", { first: title, second: left })}>
      <VStack alignItems="center" gap="$0.5">
        <Button.Text size="xl" fontWeight="600" color="$fg">
          {title}
        </Button.Text>
        {snooze.left === LAST_SNOOZE ? (
          <Button.Text size="md" fontWeight="500" color="$muted">
            {left}
          </Button.Text>
        ) : null}
      </VStack>
    </Button>
  );
};
