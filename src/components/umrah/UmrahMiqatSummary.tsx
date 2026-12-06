import { useTranslation } from "react-i18next";

import { Text } from "@/components/ui/text";
import { AppLocale } from "@/enums/app";
import { useAppStore } from "@/stores/app";
import { usePreferencesStore } from "@/stores/preferences";
import type { MiqatPoint } from "@/types/umrah";
import { localizeDigits } from "@/utils/digits";
import { miqatName } from "@/utils/umrahMiqat";

type Props = {
  miqat: MiqatPoint;
  /** Centred in the finder's result; at the start edge on a step. */
  centered?: boolean;
};

/** A miqat's name, then its other name and its distance from Makkah. */
export const UmrahMiqatSummary = ({ miqat, centered = false }: Props) => {
  const { t } = useTranslation();
  const locale = useAppStore((state) => state.locale);
  const western = usePreferencesStore((state) => state.useWesternNumerals);
  const arabic = locale === AppLocale.AR;
  const alternate = arabic ? miqat.alternateNameAr : miqat.alternateNameEn;
  const distance = t("umrah.prepare.miqat.distanceKm", {
    distance: localizeDigits(String(miqat.distanceFromMakkahKm), locale, western),
  });
  const textAlign = centered ? "center" : undefined;

  return (
    <>
      <Text size="xl" bold typography="title" color="$fg" textAlign={textAlign} selectable>
        {miqatName(miqat, locale)}
      </Text>
      <Text size="sm" typography="body" color="$muted" textAlign={textAlign}>
        {alternate ? t("a11y.join", { first: alternate, second: distance }) : distance}
      </Text>
    </>
  );
};
