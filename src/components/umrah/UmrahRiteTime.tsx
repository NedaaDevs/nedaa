import { useTranslation } from "react-i18next";

import { Box } from "@/components/ui/box";
import { HStack } from "@/components/ui/hstack";
import { Text, type TextProps } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { UMRAH_STAGES, UMRAH_TIME_ZONE } from "@/constants/UmrahGuide";
import type { StageId } from "@/enums/umrah";
import { useClockTime } from "@/hooks/useClockTime";
import { useAppStore } from "@/stores/app";
import { usePreferencesStore } from "@/stores/preferences";
import { localizeDigits } from "@/utils/digits";
import { DURATION_JOIN, durationText } from "@/utils/durationText";
import type { RiteTime, TimeSpan } from "@/utils/umrahTime";

/** A rite's name as the guide shows it; empty when there is none. */
export const useRiteName = () => {
  const { t } = useTranslation();
  return (rite: StageId | null | undefined) => {
    const stage = UMRAH_STAGES.find((each) => each.id === rite);
    return stage ? t(stage.titleKey) : "";
  };
};

/** Whole minutes as words, drawn with the reader's figures and spoken. */
export const useDuration = () => {
  const { t } = useTranslation();
  const locale = useAppStore((state) => state.locale);
  const western = usePreferencesStore((state) => state.useWesternNumerals);
  return (minutes: number) => ({
    shown: localizeDigits(durationText(minutes, t, DURATION_JOIN.SHOWN), locale, western),
    spoken: durationText(minutes, t, DURATION_JOIN.SPOKEN),
  });
};

/** A rite's time as a sentence, drawn and spoken: "Tawaf took 55 minutes". */
export const useRiteTook = () => {
  const { t } = useTranslation();
  const duration = useDuration();
  return (rite: string, minutes: number) => {
    const words = duration(minutes);
    return {
      shown: t("umrah.riteDone.took", { rite, duration: words.shown }),
      spoken: t("umrah.riteDone.took", { rite, duration: words.spoken }),
    };
  };
};

/** A start and an end in Makkah time, drawn and spoken. */
export const useTimeRange = () => {
  const { t } = useTranslation();
  const clock = useClockTime();
  return (span: Pick<TimeSpan, "start" | "end">) => {
    const start = clock(span.start, UMRAH_TIME_ZONE);
    const end = clock(span.end, UMRAH_TIME_ZONE);
    return {
      shown: t("umrah.timeRange", { start: start.shown, end: end.shown }),
      spoken: t("a11y.umrah.timeRange", { start: start.spoken, end: end.spoken }),
    };
  };
};

type Props = {
  /** The rite's name, as the guide shows it. */
  rite: string;
  span: RiteTime;
  /** Under a centred title; else at the start edge. */
  centered?: boolean;
  /** Drawn on the sky, not on a sheet or card. */
  onSky?: boolean;
};

/** How long a rite took and, when ranged, when it ran; read as one line. */
export const UmrahRiteTime = ({ rite, span, centered = false, onSky = false }: Props) => {
  const { t } = useTranslation();
  const took = useRiteTook()(rite, span.minutes);
  const range = useTimeRange()(span);
  // Centred lines that wrap stay centred under a centred title.
  const textAlign = centered ? "center" : undefined;
  const muted = onSky ? "$mutedSky" : "$muted";
  return (
    <VStack
      accessible
      accessibilityLabel={
        span.ranged
          ? t("a11y.sentences", { first: took.spoken, second: range.spoken })
          : took.spoken
      }
      alignItems={centered ? "center" : "flex-start"}
      gap="$0.5">
      <Text size="label" bold typography="helper" color={muted} textAlign={textAlign}>
        {took.shown}
      </Text>
      {span.ranged ? (
        <Text size="label" typography="helper" color={muted} textAlign={textAlign}>
          {range.shown}
        </Text>
      ) : null}
    </VStack>
  );
};

type TimeLineProps = {
  name: string;
  /** Beside the name, such as "Corrected". */
  tag?: string | null;
  minutes: number;
  /** When it ran; none for a rest or a resumed Umrah's total. */
  span: Pick<TimeSpan, "start" | "end"> | null;
  testID: string;
  tagTestID?: string;
  quiet?: boolean;
  total?: boolean;
};

/** A time table's line: a name and its range, the duration at the end. */
export const UmrahTimeLine = (props: TimeLineProps) => {
  const { name, tag, minutes, span, testID, tagTestID, quiet, total } = props;
  const { t } = useTranslation();
  const timeRange = useTimeRange();
  const took = useDuration()(minutes);
  const range = span ? timeRange(span) : null;
  const spoken = [name, ...(tag ? [tag] : []), took.spoken, ...(range ? [range.spoken] : [])];
  const size = total ? "lg" : "label";
  const color = quiet ? "$muted" : "$fg";
  return (
    <HStack
      testID={testID}
      accessible
      accessibilityLabel={spoken.reduce((first, second) => t("a11y.join", { first, second }))}
      alignItems="flex-start"
      gap="$3"
      paddingVertical={total ? "$2.5" : "$2"}
      paddingStart={quiet ? "$4" : 0}
      borderTopWidth={total ? 2 : 0}
      borderColor="$fg">
      <VStack flex={1} gap="$0.5">
        <HStack alignItems="center" gap="$1.5" flexWrap="wrap">
          <Text size={size} bold={!quiet} color={color}>
            {name}
          </Text>
          {tag ? (
            <Box
              testID={tagTestID}
              paddingHorizontal="$2"
              borderRadius="$pill"
              borderWidth={1.5}
              borderColor="$fg">
              <Text size="sm" bold color="$fg">
                {tag}
              </Text>
            </Box>
          ) : null}
        </HStack>
        {range ? (
          <Text size="sm" typography="helper" color="$mutedSky">
            {range.shown}
          </Text>
        ) : null}
      </VStack>
      <Text size={size} bold={!quiet} color={color}>
        {took.shown}
      </Text>
    </HStack>
  );
};

type RestBeganProps = { at: Date } & Pick<TextProps, "textAlign" | "color">;

/** When the rest began, in Makkah time, drawn and spoken. */
export const useRestBegan = () => {
  const { t } = useTranslation();
  const clock = useClockTime();
  return (at: Date) => {
    const time = clock(at, UMRAH_TIME_ZONE);
    return {
      shown: t("umrah.rest.began", { time: time.shown }),
      spoken: t("umrah.rest.began", { time: time.spoken }),
    };
  };
};

/** The rest's start line; one look on every surface. */
export const UmrahRestBegan = ({ at, textAlign, color = "$muted" }: RestBeganProps) => {
  const began = useRestBegan()(at);
  return (
    <Text
      size="label"
      bold
      typography="helper"
      color={color}
      textAlign={textAlign}
      accessibilityLabel={began.spoken}>
      {began.shown}
    </Text>
  );
};
