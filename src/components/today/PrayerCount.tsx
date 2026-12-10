import { useTranslation } from "react-i18next";

import { COUNT_DIRECTION, Countdown, Rolling } from "@/components/ui/countdown";
import { VStack } from "@/components/ui/vstack";
import { COUNT_AXIS } from "@/constants/Countdown";
import { I18N_NAMESPACE } from "@/localization/i18n";
import { useAppStore } from "@/stores/app";
import { usePreferencesStore } from "@/stores/preferences";
import { localizeDigits } from "@/utils/digits";
import { countReserve, countsToIftar, formatCount, type FocusCount } from "@/utils/focusCount";

/** The figure's two sizes: Today's hero, and the prayer's sheet. */
export const PRAYER_COUNT_SIZE = { HERO: "figure", SHEET: "xl" } as const;

/** Where the figure and its caption sit: centred, or at the start edge. */
export const PRAYER_COUNT_ALIGN = { CENTER: "center", START: "flex-start" } as const;

export const PRAYER_COUNT_PART = { ROOT: "prayer-count" } as const;

type PrayerCountSize = (typeof PRAYER_COUNT_SIZE)[keyof typeof PRAYER_COUNT_SIZE];

export type PrayerCountAlign = (typeof PRAYER_COUNT_ALIGN)[keyof typeof PRAYER_COUNT_ALIGN];

type Props = {
  count: FocusCount;
  /** The counted prayer's name, said only when it is not the one named above. */
  countedName: string;
  size: PrayerCountSize;
  /** A new key whirls the figure up from zero, as when the screen opens. */
  openKey: number;
  align?: PrayerCountAlign;
};

/** How long until or since a prayer's athan, with its caption. */
export const PrayerCount = ({ count, countedName, size, openKey, align }: Props) => {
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
  const hero = size === PRAYER_COUNT_SIZE.HERO;

  return (
    <VStack testID={PRAYER_COUNT_PART.ROOT} alignItems={align}>
      <Countdown
        value={digits(formatCount(count.seconds, count.precise, count.axis))}
        reserve={digits(countReserve(count))}
        counting={until ? COUNT_DIRECTION.DOWN : COUNT_DIRECTION.UP}
        openKey={openKey}
        switchKey={count.axis}
        size={size}
        fontWeight="600"
        typography="title"
        color="$fg"
      />
      <Rolling
        value={caption}
        size={hero ? "helper" : "sm"}
        typography="helper"
        fontWeight="500"
        color={hero ? "$mutedSky" : "$muted"}
      />
    </VStack>
  );
};
