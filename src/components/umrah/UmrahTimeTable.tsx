import { useTranslation } from "react-i18next";

import { Card } from "@/components/ui/card";
import { VStack } from "@/components/ui/vstack";
import { UmrahTimeLine, useRiteName } from "@/components/umrah/UmrahRiteTime";
import { UMRAH_TABLE_ROW } from "@/enums/umrah";
import type { RecordTable, TableRow } from "@/utils/umrahTable";

/** Test ids for the parts tests reach. */
export const UMRAH_TIME_TABLE_PART = {
  TABLE: "umrah-time-table",
  ROW: "umrah-time-table-row",
  REST: "umrah-time-table-rest",
  TOTAL: "umrah-time-table-total",
  TAG: "umrah-time-table-corrected",
} as const;

/** A finished Umrah's rites, the rests between them, and its total. */
export const UmrahTimeTable = ({ table }: { table: RecordTable }) => {
  const { t } = useTranslation();
  const riteName = useRiteName();

  const row = (line: TableRow) =>
    line.kind === UMRAH_TABLE_ROW.REST ? (
      <UmrahTimeLine
        name={t("umrah.finish.rest", {
          after: riteName(line.after),
          before: riteName(line.before),
        })}
        minutes={line.minutes}
        span={null}
        testID={UMRAH_TIME_TABLE_PART.REST}
        quiet
      />
    ) : (
      <UmrahTimeLine
        name={riteName(line.rite)}
        tag={line.corrected ? t("umrah.correction.tag") : null}
        tagTestID={UMRAH_TIME_TABLE_PART.TAG}
        minutes={line.time.minutes}
        span={line.time.ranged ? line.time : null}
        testID={UMRAH_TIME_TABLE_PART.ROW}
      />
    );

  return (
    // Read row by row: React Native has no table for a screen reader.
    <Card variant="outline" paddingVertical={0} testID={UMRAH_TIME_TABLE_PART.TABLE}>
      {table.rows.map((line, index) => (
        <VStack key={`${line.kind}:${line.kind === UMRAH_TABLE_ROW.RITE ? line.rite : line.after}`}>
          {index > 0 ? <Card.Divider /> : null}
          {row(line)}
        </VStack>
      ))}
      <UmrahTimeLine
        name={t("umrah.finish.total")}
        minutes={table.total.minutes}
        span={table.total.span}
        testID={UMRAH_TIME_TABLE_PART.TOTAL}
        total
      />
    </Card>
  );
};
