import { useRef } from "react";
import type { ViewInstance } from "react-native";
import { useTranslation } from "react-i18next";
import { parseISO } from "date-fns";

import { DuhaTimeChoice } from "@/components/today/DuhaTimeChoice";
import { NotificationAccessCallout } from "@/components/NotificationAccessCallout";
import { Disclosure } from "@/components/ui/disclosure";
import { Grid } from "@/components/ui/grid";
import { HStack } from "@/components/ui/hstack";
import { SwitchGroup } from "@/components/ui/switch-group";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { BIG_SKY } from "@/constants/BigSky";
import {
  OTHER_TIME_LABEL_KEY,
  OTHER_TIMING,
  type OtherTimingId,
  type OtherTimingName,
} from "@/constants/Prayer";
import { MIDNIGHT_MODE } from "@/constants/providers";
import { useShownPlace } from "@/contexts/ShownPlaceContext";
import { useClockTime } from "@/hooks/useClockTime";
import { useFocusWhenUnblocked, useNotificationAccess } from "@/hooks/useNotificationAccess";
import { useShownDay } from "@/hooks/useShownDay";
import { useScreenshotSeed } from "@/screenshot-mode/useScreenshotSeed";
import { useAppStore } from "@/stores/app";
import { useNotificationStore } from "@/stores/notification";
import { useProviderSettingsStore } from "@/stores/providerSettings";
import type { AladhanMidnightModeId } from "@/types/providers/aladhan";
import { otherTimingTime } from "@/utils/otherTimingCalculations";
import { leadOtherTime, todayOtherTimes } from "@/utils/todayOtherTimes";

/** The morning's times that can remind, before the provider's own. */
const MORNING_TIMES = [OTHER_TIMING.ISHRAQ, OTHER_TIMING.DUHA] as const;

type ListedTime = OtherTimingName | (typeof MORNING_TIMES)[number];

const REMINDS = new Set<ListedTime>([
  OTHER_TIMING.ISHRAQ,
  OTHER_TIMING.DUHA,
  OTHER_TIMING.MIDNIGHT,
  OTHER_TIMING.FIRST_THIRD,
  OTHER_TIMING.LAST_THIRD,
  OTHER_TIMING.IMSAK,
]);
const canRemind = (name: ListedTime): name is OtherTimingId => REMINDS.has(name);

const LABEL_KEY: Record<ListedTime, string> = {
  ...OTHER_TIME_LABEL_KEY,
  [OTHER_TIMING.ISHRAQ]: "notification.otherTiming.ishraq.label",
  [OTHER_TIMING.DUHA]: "notification.otherTiming.duha.label",
};

const NIGHT_NOTE_KEY: Record<AladhanMidnightModeId, string> = {
  [MIDNIGHT_MODE.STANDARD]: "notification.otherTiming.group.night.description.standard",
  [MIDNIGHT_MODE.JAFARI]: "notification.otherTiming.group.night.description.jafari",
};

type Props = {
  /** A note above already asks for notifications, so the list does not ask again. */
  askedAbove?: boolean;
  /** Stands open until the reader closes it. */
  open?: boolean;
  /** How many times sit side by side. */
  columns?: number;
};

// One time when closed; opened, every time, with a switch where it can remind.
export const OtherTimes = ({ askedAbove = false, open = false, columns = 1 }: Props) => {
  const { t } = useTranslation();
  const { day, following, now } = useShownDay();
  const hijriOffset = useAppStore((state) => state.hijriDaysOffset);
  const clock = useClockTime();
  const access = useNotificationAccess();
  const { blocked } = access;
  // Reminders and the night's rule are set for the user's own place only.
  const away = useShownPlace() !== null;
  const reminders = useNotificationStore((state) => state.otherTimingNotifications);
  const duhaTime = useNotificationStore((state) => state.duhaTime);
  const setReminder = useNotificationStore((state) => state.updateOtherTimingNotification);
  const midnightMode =
    useProviderSettingsStore((state) => state.allSettings[state.currentProviderId]?.midnightMode) ??
    MIDNIGHT_MODE.STANDARD;
  const first = useRef<ViewInstance>(null);
  useFocusWhenUnblocked(blocked, first);
  // A shot's seed lands after the screen mounts; the row opens with it.
  const shownOpen = useScreenshotSeed("prayer-times")?.otherTimesOpen === true;

  if (!day) return null;

  const lead = leadOtherTime(day, following, now, hijriOffset);

  const timeOf = (name: ListedTime) => {
    // A coming Imsak on the closed row is the one the open list shows too.
    if (name === lead.name) return clock(parseISO(lead.at), lead.timezone);
    const time = canRemind(name)
      ? otherTimingTime(name, day, duhaTime)
      : parseISO(day.otherTimings[name]);
    return time ? clock(time, day.timezone) : null;
  };

  const plainRow = (name: ListedTime, label: string, face: { shown: string; spoken: string }) => (
    <HStack
      key={name}
      accessible
      accessibilityLabel={t("a11y.join", { first: label, second: face.spoken })}
      alignItems="center"
      justifyContent="space-between"
      gap="$3"
      minHeight="$9">
      <Text size="md" typography="helper" color="$mutedSky" flexShrink={1}>
        {label}
      </Text>
      <Text size="md" fontWeight="600" numeric color="$fg">
        {face.shown}
      </Text>
    </HStack>
  );

  const row = (name: ListedTime) => {
    const face = timeOf(name);
    if (!face) return null;
    const label = t(LABEL_KEY[name]);
    if (away || blocked || !canRemind(name)) return plainRow(name, label, face);
    return (
      <SwitchGroup
        key={name}
        ref={name === firstReminder ? first : undefined}
        label={label}
        spokenLabel={t("a11y.otherTimes.reminder", { name: label })}
        summary={face.shown}
        // In words: Arabic VoiceOver rewrites clock digits.
        spokenSummary={face.spoken}
        hint={t("a11y.otherTimes.reminderHint")}
        value={reminders[name]}
        onValueChange={(on) => void setReminder(name, on)}>
        {name === OTHER_TIMING.DUHA ? <DuhaTimeChoice day={day} /> : null}
      </SwitchGroup>
    );
  };

  const leadLabel = t(OTHER_TIME_LABEL_KEY[lead.name]);
  const leadFace = clock(parseISO(lead.at), lead.timezone);
  // One time stays in sight on the closed row; the drawn pair reads as one line.
  const summary = {
    spoken: t("a11y.join", { first: leadLabel, second: leadFace.spoken }),
    content: (
      <HStack alignItems="baseline" gap="$1.5" flexShrink={1}>
        <Text size="md" typography="helper" color="$mutedSky" flexShrink={1}>
          {leadLabel}
        </Text>
        <Text size="md" fontWeight="600" numeric color="$fg">
          {leadFace.shown}
        </Text>
      </HStack>
    ),
  };

  const listed: ListedTime[] = [...MORNING_TIMES, ...todayOtherTimes(day)];
  // Focus lands on the first switch drawn; a time missing today draws no row.
  const firstReminder = listed.find((name) => canRemind(name) && timeOf(name));

  return (
    <Disclosure
      key={shownOpen ? "open" : "closed"}
      defaultOpen={shownOpen}
      openWhile={open}
      title={t("otherTimings.title")}
      quiet
      summary={summary}>
      <VStack gap="$1" paddingBottom="$2">
        {askedAbove || away ? null : (
          <NotificationAccessCallout
            access={access}
            notAsked={t("otherTimes.permission.notAsked")}
            denied={t("otherTimes.permission.denied")}
          />
        )}
        {columns > 1 ? (
          <Grid columns={columns} gap={BIG_SKY.other.gap.token} rowGap="$1">
            {listed.map((name) => {
              const drawn = row(name);
              return drawn && <Grid.Item key={name}>{drawn}</Grid.Item>;
            })}
          </Grid>
        ) : (
          <VStack>{listed.map(row)}</VStack>
        )}
        {away ? null : (
          <Text size="sm" typography="helper" color="$mutedSky" paddingTop="$2">
            {t(NIGHT_NOTE_KEY[midnightMode])}
          </Text>
        )}
      </VStack>
    </Disclosure>
  );
};
