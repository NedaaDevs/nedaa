import { useEffect, useState } from "react";
import { Linking, Platform } from "react-native";
import * as Notifications from "expo-notifications";
import { getSnoozeQueue } from "expo-alarm";

import { LAUNCH_READ, LOG_EVENT, type LaunchRead } from "@/constants/LogEvents";
import { NATIVE_READ_TIMEOUT_MS } from "@/constants/Onboarding";
import { PlatformType } from "@/enums/app";
import { useAlarmStore } from "@/stores/alarm";
import { mayOpenAlarm } from "@/utils/activeAlarmDetector";
import { isAlarmLink } from "@/utils/alarmLink";
import { AppLogger } from "@/utils/appLogger";
import { waitForHydration } from "@/utils/storeHydration";

/** What one native read says about the launch; `plain` is true with no sign of an opener. */
type Reading = { fromAlarm: boolean; plain: boolean };

const readLink = async (): Promise<Reading> => {
  const url = await Linking.getInitialURL();
  return { fromAlarm: !!url && isAlarmLink(url), plain: !url };
};

// The Android overlay opens the app with no link after a snooze. The queue
// drains only in the app shell, which mounts after this read.
const readSnooze = async (): Promise<Reading> => {
  const snoozed = Platform.OS === PlatformType.ANDROID && (await getSnoozeQueue()).length > 0;
  return { fromAlarm: snoozed, plain: !snoozed };
};

// AlarmKit's Stop button and the Android overlay open the app with no link or tap.
// An alarm that rang stays stored, past its time, until the app shell handles it.
// Native is not asked: its reads run ahead of the font loads on one queue, so a
// slow one would hold the first frame.
const readNoAlarm = async (): Promise<boolean> => {
  await waitForHydration(useAlarmStore.persist);
  return !mayOpenAlarm(useAlarmStore.getState().scheduledAlarms, Date.now());
};

const hasTap = () => Notifications.getLastNotificationResponse() !== null;

/** A failed or late read: not an alert, and not a plain open. */
const NO_ANSWER: Reading = { fromAlarm: false, plain: false };
const orNoAnswer = (read: Promise<Reading>) => read.catch(() => NO_ANSWER);

type LaunchSource = {
  ready: boolean;
  launchedByAlert: boolean;
  /**
   * Every read answered and none shows a tap, a link or an alarm. False until
   * then. An opener that leaves no trace, as an Android widget, counts as the icon.
   */
  fromIcon: boolean;
};

/** What the taps, links and alarm records at launch say about its source. */
export const useLaunchSource = (): LaunchSource => {
  // Read before useNotificationResponses handles the tap and clears it.
  const [tapped] = useState(hasTap);
  const [reading, setReading] = useState<Reading | null>(null);
  const [noAlarm, setNoAlarm] = useState(false);

  useEffect(() => {
    let settled = false;
    // Never holds the first frame: no answer is not from the icon.
    readNoAlarm().then(
      (none) => setNoAlarm(none && !hasTap()),
      () => undefined
    );
    const settle = (next: Reading, read: LaunchRead) => {
      if (settled) return;
      settled = true;
      AppLogger.event(LOG_EVENT.LAUNCH_SOURCE, { tap: tapped, alarm: next.fromAlarm, read });
      setReading(next);
    };
    // A read with no answer stops holding the first frame.
    const timer = setTimeout(
      () => settle(NO_ANSWER, LAUNCH_READ.TIMED_OUT),
      NATIVE_READ_TIMEOUT_MS
    );
    void Promise.all([orNoAnswer(readLink()), orNoAnswer(readSnooze())]).then(([link, snooze]) =>
      settle(
        {
          fromAlarm: link.fromAlarm || snooze.fromAlarm,
          plain: link.plain && snooze.plain,
        },
        // A failed read resolves to NO_ANSWER itself.
        link === NO_ANSWER || snooze === NO_ANSWER ? LAUNCH_READ.FAILED : LAUNCH_READ.ANSWERED
      )
    );
    return () => {
      settled = true;
      clearTimeout(timer);
    };
  }, [tapped]);

  return {
    ready: reading !== null,
    launchedByAlert: tapped || reading?.fromAlarm === true,
    fromIcon: !tapped && noAlarm && reading?.plain === true,
  };
};
