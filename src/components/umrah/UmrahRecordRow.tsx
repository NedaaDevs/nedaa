import { useTranslation } from "react-i18next";

import { LIST_ROW_VARIANT, ListRow } from "@/components/ui/list-row";
import { useUmrahRecordDates } from "@/hooks/useUmrahRecordDates";
import { useAppStore } from "@/stores/app";
import { usePreferencesStore } from "@/stores/preferences";
import type { UmrahRecord } from "@/types/umrah";
import { localizeDigits } from "@/utils/digits";
import { durationText } from "@/utils/durationText";

/** One finished Umrah: the day it began and how long it took. */
export const UmrahRecordRow = ({ record }: { record: UmrahRecord }) => {
  const { t } = useTranslation();
  const locale = useAppStore((state) => state.locale);
  const western = usePreferencesStore((state) => state.useWesternNumerals);
  const { gregorian } = useUmrahRecordDates()(record);
  return (
    <ListRow
      variant={LIST_ROW_VARIANT.GROUPED}
      title={gregorian}
      status={localizeDigits(durationText(record.durationMinutes, t), locale, western)}
      item
    />
  );
};
