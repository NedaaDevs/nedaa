import { useTranslation } from "react-i18next";

import { LIST_ROW_VARIANT, ListRow } from "@/components/ui/list-row";
import { useDuration } from "@/components/umrah/UmrahRiteTime";
import { useUmrahRecordDates } from "@/hooks/useUmrahRecordDates";
import type { UmrahRecord } from "@/types/umrah";

/** Test id for each row of the list. */
export const UMRAH_RECORD_ROW = "umrah-record-row";

type Props = {
  record: UmrahRecord;
  onPress: () => void;
  /** The record shows beside the list now. */
  selected?: boolean;
};

/** One finished Umrah: its Hijri and Gregorian day, its total and its mark. */
export const UmrahRecordRow = ({ record, onPress, selected }: Props) => {
  const { t } = useTranslation();
  const { hijri, gregorian } = useUmrahRecordDates()(record);
  const total = useDuration()(record.durationMinutes);
  // New until opened; an old record says it has only a total.
  const tag = !record.seen
    ? t("umrah.history.new")
    : record.visits === null
      ? t("umrah.history.totalOnly")
      : undefined;
  return (
    <ListRow
      variant={LIST_ROW_VARIANT.GROUPED}
      testID={UMRAH_RECORD_ROW}
      title={hijri?.shown ?? gregorian}
      spokenTitle={hijri?.spoken}
      status={hijri ? gregorian : undefined}
      value={total.shown}
      spokenValue={total.spoken}
      tag={tag}
      hint={t("a11y.umrah.history.rowHint")}
      onPress={onPress}
      selected={selected}
    />
  );
};
