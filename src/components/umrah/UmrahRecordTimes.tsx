import type { RefObject } from "react";
import { useTranslation } from "react-i18next";
import type { HostInstance } from "react-native";

import { Card } from "@/components/ui/card";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { UmrahCorrectionLine } from "@/components/umrah/UmrahCorrectionLine";
import { UmrahTimeLine } from "@/components/umrah/UmrahRiteTime";
import { UmrahTimeTable } from "@/components/umrah/UmrahTimeTable";
import type { UmrahRecord } from "@/types/umrah";
import { recordTable } from "@/utils/umrahTable";

/** Test ids for the parts tests reach. */
export const UMRAH_RECORD_TIMES_PART = { TOTAL_ONLY: "umrah-record-total-only" } as const;

type Props = {
  record: UmrahRecord;
  /** The correction line's view, so a saved correction can focus it. */
  lineRef?: RefObject<HostInstance | null>;
};

/** A finished Umrah's times: the table, the Makkah note, the correction. */
export const UmrahRecordTimes = ({ record, lineRef }: Props) => {
  const { t } = useTranslation();
  const table = recordTable(record);
  // A record kept with one total, from an Umrah begun before the rite times.
  if (!table) {
    return (
      <Card variant="outline" paddingVertical={0}>
        <UmrahTimeLine
          name={t("umrah.finish.total")}
          minutes={record.durationMinutes}
          span={null}
          testID={UMRAH_RECORD_TIMES_PART.TOTAL_ONLY}
          total
        />
      </Card>
    );
  }
  return (
    <VStack gap="$2">
      <UmrahTimeTable table={table} />
      <Text size="sm" typography="helper" color="$mutedSky" textAlign="center">
        {t("umrah.finish.makkahTimes")}
      </Text>
      <UmrahCorrectionLine record={record} ref={lineRef} />
    </VStack>
  );
};
