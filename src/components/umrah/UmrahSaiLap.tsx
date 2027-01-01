import { useTranslation } from "react-i18next";

import { Text } from "@/components/ui/text";
import { UMRAH_LAPS } from "@/constants/UmrahGuide";
import { useAppStore } from "@/stores/app";
import { usePreferencesStore } from "@/stores/preferences";
import { localizeDigits } from "@/utils/digits";

/** A Sa'i lap as a screen reader says it, by the lap's number. */
export const useSaiLapSpoken = () => {
  const { t } = useTranslation();
  return (lap: number) => t("a11y.umrah.count.saiLap", { ordinal: t(`a11y.umrah.ordinal.${lap}`) });
};

type Props = {
  /** The lap under way; null once all are walked. */
  lap: number | null;
  size: "sm" | "lg";
  /** The group around it speaks the lap. */
  silent?: boolean;
};

/** The Sa'i lap under way, out of all of them. */
export const UmrahSaiLap = ({ lap, size, silent = false }: Props) => {
  const { t } = useTranslation();
  const spoken = useSaiLapSpoken();
  const locale = useAppStore((state) => state.locale);
  const western = usePreferencesStore((state) => state.useWesternNumerals);
  const digits = (n: number) => localizeDigits(String(n), locale, western);

  return (
    <Text
      size={size}
      fontWeight="600"
      color="$mutedSky"
      textAlign="center"
      accessibilityLabel={lap === null || silent ? undefined : spoken(lap)}
      accessibilityElementsHidden={silent}
      importantForAccessibility={silent ? "no-hide-descendants" : undefined}>
      {lap === null
        ? t("umrah.count.allLaps")
        : t("umrah.count.lapOf", { number: digits(lap), total: digits(UMRAH_LAPS) })}
    </Text>
  );
};
