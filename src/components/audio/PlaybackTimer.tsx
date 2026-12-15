import { useEffect, useState, type ReactNode } from "react";
import { Platform } from "react-native";
import DateTimePicker from "@react-native-community/datetimepicker";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { AlarmClock, X } from "lucide-react-native";

import { Button } from "@/components/ui/button";
import { ChoiceGroup, ChoiceRow } from "@/components/ui/choice-row";
import { HStack } from "@/components/ui/hstack";
import { Icon } from "@/components/ui/icon";
import { LIST_ROW_VARIANT } from "@/components/ui/list-row";
import { SpokenStatus } from "@/components/ui/live-region";
import { Pressable } from "@/components/ui/pressable";
import { Stepper } from "@/components/ui/stepper";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import {
  AUDIO_PLAYER_SIZE,
  MINUTE_MS,
  TIMER_ITEM,
  TIMER_KIND,
  TIMER_MINUTES,
  TIMER_OTHER,
  TIMER_PART,
  TIMER_PICK,
  type TimerItem,
  type TimerPick,
} from "@/constants/AudioPlayer";
import { PlatformType } from "@/enums/app";
import { useClockTime } from "@/hooks/useClockTime";
import {
  clockTarget,
  timerLeftMs,
  usePlaybackTimerStore,
  type PlaybackTimer,
} from "@/stores/playbackTimer";
import { onForeground } from "@/utils/appForeground";
import { formatNumberToLocale } from "@/utils/number";

/** The zone the picker and the clock target use: the JS clock's own. */
const phoneZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;

/** Whole minutes left, rounded up: the last minute reads as one. */
const MINUTES_PER_HOUR = 60;
/** Three length choices share a row; the gaps take the rest. */
const CHOICE_BASIS = "30%";

const minutesLeft = (ms: number) => Math.max(1, Math.ceil(ms / MINUTE_MS));

/** Milliseconds until the timer's words can change, or null while they hold. */
const nextChangeMs = (timer: PlaybackTimer | null, now: number): number | null => {
  if (timer?.kind === TIMER_KIND.MINUTES && timer.since !== null) {
    const left = timerLeftMs(timer, now) ?? 0;
    return left > 0 ? left % MINUTE_MS || MINUTE_MS : null;
  }
  if (timer?.kind === TIMER_KIND.CLOCK) {
    // "Tomorrow" turns to today at midnight.
    const midnight = new Date(now).setHours(24, 0, 0, 0);
    return timer.at >= midnight ? midnight - now : null;
  }
  return null;
};

/** The moment now, read again when the timer's words can change. */
const useTimerNow = (timer: PlaybackTimer | null) => {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    // Read here: the clock may have run on since the last render.
    const wait = nextChangeMs(timer, Date.now());
    if (wait === null) return;
    const id = setTimeout(() => setNow(Date.now()), wait);
    return () => clearTimeout(id);
  }, [timer, now]);
  // Timers rest while the app is away; the clock is read again on its return.
  useEffect(() => {
    const subscription = onForeground(() => setNow(Date.now()));
    return () => subscription.remove();
  }, []);
  return now;
};

/** Minutes as "45m", "1h" or "1h 30m", in the app's numerals. */
const shortMinutes = (minutes: number, t: TFunction) => {
  const h = Math.floor(minutes / MINUTES_PER_HOUR);
  const m = minutes % MINUTES_PER_HOUR;
  const n = (value: number) => formatNumberToLocale(String(value));
  if (h > 0 && m > 0) return t("quran.listen.timer.hoursMinutes", { h: n(h), m: n(m) });
  if (h > 0) return t("quran.listen.timer.hoursShort", { h: n(h) });
  return t("quran.listen.timer.minutesShort", { m: n(m) });
};

type TimerWords = {
  /** The chip's value: "12m", "End of surah", "10:30 PM", or "No timer". */
  short: string;
  /** The status line's sentence; null without a timer. */
  long: string | null;
  /** The sentence a screen reader hears for it; the clock in words. */
  spoken: string | null;
};

/** What the timer says now, short and in full. */
const useTimerWords = (item: TimerItem): TimerWords => {
  const { t } = useTranslation();
  const clock = useClockTime();
  const timer = usePlaybackTimerStore((s) => s.timer);
  const now = useTimerNow(timer);
  switch (timer?.kind) {
    case TIMER_KIND.MINUTES: {
      // A count that began after the last reading has not yet moved.
      const left = minutesLeft(Math.min(timer.leftMs, timerLeftMs(timer, now) ?? 0));
      const long = t("audioPlayer.timer.left", { count: left });
      return { short: shortMinutes(left, t), long, spoken: long };
    }
    case TIMER_KIND.ITEM_END: {
      const surah = item === TIMER_ITEM.SURAH;
      const long = t(
        surah ? "audioPlayer.timer.stopsSurahEnd" : "audioPlayer.timer.stopsAthkarEnd"
      );
      const short = t(surah ? "quran.listen.timer.endOfSurah" : "audioPlayer.timer.athkarEnd");
      return { short, long, spoken: long };
    }
    case TIMER_KIND.CLOCK: {
      const face = clock(new Date(timer.at), phoneZone());
      const tomorrow = new Date(timer.at).toDateString() !== new Date(now).toDateString();
      const key = tomorrow ? "audioPlayer.timer.stopsTomorrow" : "audioPlayer.timer.stopsAt";
      return {
        short: face.shown,
        long: t(key, { clock: face.shown }),
        spoken: t(key, { clock: face.spoken }),
      };
    }
    default:
      return { short: t("audioPlayer.timer.none"), long: null, spoken: null };
  }
};

/** Whether a timer is set, running or waiting for the audio. */
export const useTimerSet = (): boolean => usePlaybackTimerStore((s) => s.timer !== null);

/** The Timer's name for a header button: with what is left while one runs. */
export const useTimerLabel = (item: TimerItem): string => {
  const { t } = useTranslation();
  const { spoken } = useTimerWords(item);
  const name = t("quran.listen.timer.name");
  return spoken ? t("a11y.join", { first: name, second: spoken }) : name;
};

type ControlProps = { item: TimerItem; onOpen: () => void };

/** The player's Timer setting: its name and a short value; opens its page. */
export const TimerControl = ({ item, onOpen }: ControlProps) => {
  const { t } = useTranslation();
  const words = useTimerWords(item);
  const name = t("quran.listen.timer.name");
  return (
    <Pressable
      testID={TIMER_PART.CONTROL}
      onPress={onOpen}
      accessibilityRole="button"
      accessibilityLabel={t("a11y.join", { first: name, second: words.spoken ?? words.short })}
      accessibilityHint={t("a11y.audioPlayer.extraHint")}
      flex={1}
      minHeight={AUDIO_PLAYER_SIZE.EXTRA_HEIGHT}
      borderRadius="$control"
      backgroundColor="$surface"
      paddingHorizontal="$3"
      justifyContent="center">
      <Text size="xs" color="$muted" numberOfLines={1}>
        {name}
      </Text>
      <Text size="sm" fontWeight="600" color="$fg" numberOfLines={1}>
        {words.short}
      </Text>
    </Pressable>
  );
};

/** The choice that matches the running timer. */
const pickOf = (timer: PlaybackTimer | null): TimerPick => {
  switch (timer?.kind) {
    case TIMER_KIND.MINUTES:
      return TIMER_MINUTES.find((m) => m === timer.minutes) ?? TIMER_PICK.OTHER;
    case TIMER_KIND.ITEM_END:
      return TIMER_PICK.ITEM_END;
    case TIMER_KIND.CLOCK:
      return TIMER_PICK.CLOCK;
    default:
      return TIMER_PICK.OFF;
  }
};

/** A clock time an hour from now, on a five-minute mark. */
const firstClock = (timer: PlaybackTimer | null) => {
  if (timer?.kind === TIMER_KIND.CLOCK) return new Date(timer.at);
  const step = TIMER_OTHER.STEP * MINUTE_MS;
  return new Date(Math.ceil((Date.now() + MINUTES_PER_HOUR * MINUTE_MS) / step) * step);
};

/** One length at one tap: a radio drawn as a button in the grid. */
const LengthChoice = ({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) => (
  <Pressable
    testID={TIMER_PART.CHOICE}
    onPress={onPress}
    accessibilityRole="radio"
    accessibilityLabel={label}
    accessibilityState={{ selected, checked: selected }}
    flexBasis={CHOICE_BASIS}
    flexGrow={1}
    minHeight={AUDIO_PLAYER_SIZE.TIMER_CHOICE}
    borderRadius="$control"
    backgroundColor={selected ? "$accent" : "$surface"}
    paddingHorizontal="$2"
    alignItems="center"
    justifyContent="center">
    <Text size="sm" fontWeight="600" color={selected ? "$bg" : "$fg"} numberOfLines={1}>
      {label}
    </Text>
  </Pressable>
);

type PageProps = {
  item: TimerItem;
  onDone: () => void;
  /** The page's head: its way back and its title. */
  head?: ReactNode;
};

/** The timer's choices: lengths, the item's end, and a clock time. */
export const TimerPage = ({ item, onDone, head }: PageProps) => {
  const { t } = useTranslation();
  const clock = useClockTime();
  const timer = usePlaybackTimerStore((s) => s.timer);
  const [pick, setPick] = useState<TimerPick>(() => pickOf(timer));
  // Each press of the clock row opens the time dialog afresh.
  const [clockOpens, setClockOpens] = useState(0);
  const [steps, setSteps] = useState(() =>
    timer?.kind === TIMER_KIND.MINUTES && pickOf(timer) === TIMER_PICK.OTHER
      ? Math.round(timer.minutes / TIMER_OTHER.STEP)
      : TIMER_OTHER.FIRST / TIMER_OTHER.STEP
  );
  const [at, setAt] = useState(() => firstClock(timer));
  const store = usePlaybackTimerStore.getState;
  const name = t("quran.listen.timer.name");
  const minutes = (count: number) => t("audioPlayer.timer.minutes", { count });
  const now = (act: () => void) => {
    act();
    onDone();
  };
  const other = steps * TIMER_OTHER.STEP;
  const surah = item === TIMER_ITEM.SURAH;

  const lengths: [TimerPick, string][] = [
    [TIMER_PICK.OFF, t("audioPlayer.timer.none")],
    ...TIMER_MINUTES.map((m): [TimerPick, string] => [m, minutes(m)]),
    [TIMER_PICK.OTHER, t("audioPlayer.timer.other")],
  ];
  const choose = (choice: TimerPick) => {
    if (choice === TIMER_PICK.OFF) now(store().cancel);
    else if (choice === TIMER_PICK.ITEM_END) now(() => store().setItemEnd(item));
    else if (typeof choice === "number") now(() => store().setMinutes(choice, item));
    else setPick(choice);
  };
  const confirm = () =>
    now(() =>
      pick === TIMER_PICK.CLOCK
        ? store().setClock(clockTarget(at.getHours(), at.getMinutes(), Date.now()).at, item)
        : store().setMinutes(other, item)
    );

  return (
    <VStack gap="$group">
      {head}
      <Text size="sm" color="$muted">
        {t("audioPlayer.timer.help")}
      </Text>
      <HStack accessibilityRole="radiogroup" accessibilityLabel={name} flexWrap="wrap" gap="$2">
        {lengths.map(([choice, label]) => (
          <LengthChoice
            key={String(choice)}
            label={label}
            selected={pick === choice}
            onPress={() => choose(choice)}
          />
        ))}
      </HStack>
      {pick === TIMER_PICK.OTHER ? (
        <HStack justifyContent="center">
          <Stepper
            value={steps}
            onChange={setSteps}
            min={TIMER_OTHER.MIN / TIMER_OTHER.STEP}
            max={TIMER_OTHER.MAX / TIMER_OTHER.STEP}
            accessibilityLabel={t("audioPlayer.timer.length")}
            valueText={minutes(other)}>
            <Text size="lg" fontWeight="600" color="$fg">
              {minutes(other)}
            </Text>
          </Stepper>
        </HStack>
      ) : null}
      <ChoiceGroup label={name} variant={LIST_ROW_VARIANT.GROUPED}>
        <ChoiceRow
          title={t(surah ? "audioPlayer.timer.surahEnd" : "audioPlayer.timer.athkarEnd")}
          subtitle={surah ? t("audioPlayer.timer.surahEndHelp") : undefined}
          selected={pick === TIMER_PICK.ITEM_END}
          onPress={() => choose(TIMER_PICK.ITEM_END)}
        />
        <ChoiceRow
          title={t("audioPlayer.timer.atTime")}
          pill={pick === TIMER_PICK.CLOCK ? clock(at, phoneZone()).shown : undefined}
          selected={pick === TIMER_PICK.CLOCK}
          onPress={() => {
            setClockOpens((opens) => opens + 1);
            choose(TIMER_PICK.CLOCK);
          }}
        />
      </ChoiceGroup>
      {pick === TIMER_PICK.CLOCK ? (
        <ClockPicker key={clockOpens} value={at} onChange={setAt} />
      ) : null}
      {pick === TIMER_PICK.OTHER || pick === TIMER_PICK.CLOCK ? (
        <Button
          size="lg"
          intent="primary"
          onPress={confirm}
          accessibilityRole="button"
          accessibilityLabel={t("audioPlayer.timer.set")}>
          <Button.Text>{t("audioPlayer.timer.set")}</Button.Text>
        </Button>
      ) : null}
    </VStack>
  );
};

/** The clock wheel: inline on iOS; Android's opens once, as a dialog. */
const ClockPicker = ({ value, onChange }: { value: Date; onChange: (at: Date) => void }) => {
  const { t } = useTranslation();
  const [open, setOpen] = useState(true);
  const android = Platform.OS === PlatformType.ANDROID;
  if (android && !open) return null;
  return (
    <DateTimePicker
      testID={TIMER_PART.CLOCK_PICKER}
      accessibilityLabel={t("a11y.audioPlayer.timerClock")}
      value={value}
      mode="time"
      display={android ? "default" : "spinner"}
      onValueChange={(_event, date) => {
        if (android) setOpen(false);
        onChange(date);
      }}
      onDismiss={() => setOpen(false)}
    />
  );
};

type LineProps = {
  item: TimerItem;
  /** Says nothing, while another surface speaks for the player. */
  quiet?: boolean;
  /** Nothing plays: the timer waits for the next surah to start counting. */
  waiting?: boolean;
};

/** A timer's status with its cancel; said once when set and when cancelled. */
export const TimerLine = ({ item, quiet = false, waiting = false }: LineProps) => {
  const { t } = useTranslation();
  const timer = usePlaybackTimerStore((s) => s.timer);
  // A waiting line shows only on the screens of the player the timer was set on.
  const elsewhere = usePlaybackTimerStore((s) => waiting && s.owner !== item);
  const words = useTimerWords(item);
  // A timer set after this line mounts is said once; a cancel here says so.
  const [heard, setHeard] = useState<{ timer: string | null; say: string | null }>(() => ({
    timer: identity(timer),
    say: null,
  }));
  if (heard.timer !== identity(timer)) {
    setHeard({ timer: identity(timer), say: timer ? words.spoken : heard.say });
  }
  const cancel = () => {
    setHeard({ timer: null, say: t("audioPlayer.timer.cancelled") });
    usePlaybackTimerStore.getState().cancel();
  };
  const text =
    waiting && timer?.kind === TIMER_KIND.MINUTES
      ? t("audioPlayer.timer.pending", {
          length: t("audioPlayer.timer.minutes", {
            count: minutesLeft(timer.leftMs),
          }),
        })
      : words.long;

  return (
    <>
      <SpokenStatus message={quiet ? null : heard.say} />
      {timer && text && !elsewhere ? (
        <HStack
          testID={TIMER_PART.LINE}
          minHeight="$target"
          alignItems="center"
          gap="$1.5"
          paddingStart="$3"
          borderRadius="$control"
          backgroundColor="$accentSoft">
          <Icon as={AlarmClock} size="sm" color="$accent" />
          <Text flex={1} size="sm" fontWeight="600" color="$fg" numberOfLines={2}>
            {text}
          </Text>
          <Pressable
            onPress={cancel}
            accessibilityRole="button"
            accessibilityLabel={t("audioPlayer.timer.cancel")}
            accessibilityHint={t("a11y.audioPlayer.timerCancelHint")}
            width="$target"
            height="$target"
            alignItems="center"
            justifyContent="center">
            <Icon as={X} size="md" color="$muted" />
          </Pressable>
        </HStack>
      ) : null}
    </>
  );
};

/** One timer from another: its kind and its end, not its running count. */
const identity = (timer: PlaybackTimer | null): string | null => {
  switch (timer?.kind) {
    case TIMER_KIND.MINUTES:
      return `${timer.kind}:${timer.minutes}`;
    case TIMER_KIND.CLOCK:
      return `${timer.kind}:${timer.at}`;
    default:
      return timer?.kind ?? null;
  }
};
