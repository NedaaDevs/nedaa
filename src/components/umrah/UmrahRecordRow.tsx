import { useTranslation } from "react-i18next";
import { format } from "date-fns";

import { LIST_ROW_VARIANT, ListRow } from "@/components/ui/list-row";
import { useAppStore } from "@/stores/app";
import { usePreferencesStore } from "@/stores/preferences";
import type { UmrahRecord } from "@/types/umrah";
import { getDateLocale } from "@/utils/date";
import { localizeDigits } from "@/utils/digits";
import { durationText } from "@/utils/durationText";

/** One finished Umrah: the day it began and how long it took. */
export const UmrahRecordRow = ({ record }: { record: UmrahRecord }) => {
  const { t } = useTranslation();
  const locale = useAppStore((state) => state.locale);
  const western = usePreferencesStore((state) => state.useWesternNumerals);
  // The record keeps its Makkah day; noon keeps that day in any zone.
  const date = format(new Date(`${record.gregorianDate}T12:00:00`), "d MMMM yyyy", {
    locale: getDateLocale(locale),
  });
  return (
    <ListRow
      variant={LIST_ROW_VARIANT.GROUPED}
      title={localizeDigits(date, locale, western)}
      status={localizeDigits(durationText(record.durationMinutes, t), locale, western)}
      item
    />
  );
};
