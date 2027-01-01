import { View } from "react-native";
import { useTranslation } from "react-i18next";
import { ArrowDownUp } from "lucide-react-native";

import { COUNT_DIRECTION, Countdown, Rolling } from "@/components/ui/countdown";
import { Icon } from "@/components/ui/icon";
import { Pressable } from "@/components/ui/pressable";
import { VStack } from "@/components/ui/vstack";
import { COUNT_AXIS, FOCUS_LOOK, FOCUS_SIZE, type FocusSize } from "@/constants/Countdown";
import { I18N_NAMESPACE } from "@/localization/i18n";
import { useAppStore } from "@/stores/app";
import { usePreferencesStore } from "@/stores/preferences";
import { localizeDigits } from "@/utils/digits";
import {
  countReserve,
  countsToIftar,
  formatCount,
  spokenCountKey,
  type FocusCount,
} from "@/utils/focusCount";
import { spokenDuration } from "@/utils/spokenDuration";

/** Where the count is drawn: Today's hero, or the prayer's sheet. */
export const PRAYER_COUNT_SIZE = { HERO: FOCUS_SIZE.BASE, SHEET: "sheet" } as const;

const SHEET_LOOK = { figure: "xl", caption: "sm" } as const;

/** Where the figure and its caption sit: centred, or at the start edge. */
export const PRAYER_COUNT_ALIGN = { CENTER: "center", START: "flex-start" } as const;

export const PRAYER_COUNT_PART = { ROOT: "prayer-count", FLIP: "prayer-count-flip" } as const;

/** The sheet's, or the hero's at any focus size. */
type PrayerCountSize = FocusSize | typeof PRAYER_COUNT_SIZE.SHEET;

export type PrayerCountAlign = (typeof PRAYER_COUNT_ALIGN)[keyof typeof PRAYER_COUNT_ALIGN];

type Props = {
  count: FocusCount;
  /** The counted prayer's name, said only when it is not the one named above. */
  countedName: string;
  size: PrayerCountSize;
  /** A new key whirls the figure up from zero, as when the screen opens. */
  openKey: number;
  align?: PrayerCountAlign;
  /** Turns the count between time left and time since the athan. */
  onFlip: () => void;
};

/**
 * How long until or since a prayer's athan. The caption under the figure is the
 * one button that flips it, and speaks the whole count.
 */
export const PrayerCount = ({ count, countedName, size, openKey, align, onFlip }: Props) => {
  const { t, i18n } = useTranslation();
  const locale = useAppStore((state) => state.locale);
  const western = usePreferencesStore((state) => state.useWesternNumerals);
  const hijriOffset = useAppStore((state) => state.hijriDaysOffset);
  const digits = (text: string) => localizeDigits(text, locale, western);
  const until = count.axis === COUNT_AXIS.UNTIL;
  // The prayer is named above; a figure flipped onto another prayer names it.
  const own = count.counted.id === count.named.id;
  const athanKey = countsToIftar(count, hijriOffset)
    ? "today.focus.untilIftar"
    : until
      ? "today.focus.untilAthan"
      : "today.focus.sinceAthan";
  const prayerKey = until ? "today.focus.until" : "today.focus.since";
  // A locale without the short caption names the prayer in its own words.
  const athanCaption = i18n.getResource(i18n.language, I18N_NAMESPACE, athanKey) !== undefined;
  const caption = own && athanCaption ? t(athanKey) : t(prayerKey, { prayer: countedName });
  const hero = size !== PRAYER_COUNT_SIZE.SHEET;
  const look = hero ? FOCUS_LOOK[size] : SHEET_LOOK;
  const quiet = hero ? "$mutedSky" : "$muted";

  return (
    <VStack testID={PRAYER_COUNT_PART.ROOT} alignItems={align}>
      {/* The button below says the count; the figure stays silent. */}
      <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Countdown
          value={digits(formatCount(count.seconds, count.precise, count.axis))}
          reserve={digits(countReserve(count))}
          counting={until ? COUNT_DIRECTION.DOWN : COUNT_DIRECTION.UP}
          openKey={openKey}
          switchKey={count.axis}
          centred={align === PRAYER_COUNT_ALIGN.CENTER}
          size={look.figure}
          fontWeight="600"
          typography="title"
          color="$fg"
        />
      </View>
      <Pressable
        testID={PRAYER_COUNT_PART.FLIP}
        accessibilityRole="button"
        accessibilityLabel={t(spokenCountKey(count, hijriOffset), {
          prayer: countedName,
          duration: spokenDuration(count, t),
        })}
        accessibilityHint={t("a11y.today.flipHint")}
        onPress={onFlip}
        flexDirection="row"
        alignItems="center"
        gap="$2"
        minHeight="$target"
        paddingHorizontal="$3"
        // The edge is the only sign of a button, so it takes the caption's
        // ink: 3:1 or more on every sky and on the sheet.
        borderWidth={1}
        borderColor={quiet}
        borderRadius="$control">
        <Icon as={ArrowDownUp} size="sm" color={quiet} />
        <Rolling
          value={caption}
          size={look.caption}
          typography="helper"
          fontWeight="500"
          color={quiet}
        />
      </Pressable>
    </VStack>
  );
};
