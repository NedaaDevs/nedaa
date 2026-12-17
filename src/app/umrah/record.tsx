import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { useLocalSearchParams, useRouter } from "expo-router";
import { type HostInstance } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Box } from "@/components/ui/box";
import { Button } from "@/components/ui/button";
import { ScreenContent } from "@/components/ui/screen-content";
import { ScreenHeader } from "@/components/ui/screen-header";
import { ScreenSky, SkyOccluder, SkyScrollView } from "@/components/ui/sky-background";
import { StatePanel } from "@/components/ui/state-panel";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { UmrahNoteLine } from "@/components/umrah/UmrahCorrectionLine";
import { UmrahCorrectionSheet } from "@/components/umrah/UmrahCorrectionSheet";
import { UmrahRecordTimes } from "@/components/umrah/UmrahRecordTimes";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { BelowFixedBar } from "@/contexts/UnderStatusBarContext";
import { useUmrahRecordDates } from "@/hooks/useUmrahRecordDates";
import { useUmrahGuideStore } from "@/stores/umrahGuide";
import type { RiteVisit, UmrahRecord } from "@/types/umrah";
import { isCorrectable } from "@/utils/umrahCorrection";

/** Test ids for the parts tests reach. */
export const UMRAH_RECORD_PART = {
  CORRECT: "umrah-record-correct",
  OLD: "umrah-record-old",
} as const;

/** One past Umrah: its days, the time of each rite, and its one correction. */
const UmrahRecordScreen = () => {
  const { t } = useTranslation();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const record = useUmrahGuideStore(
    (state) => state.history.find((each) => each.id === id) ?? null
  );
  const waiting = useUmrahGuideStore((state) =>
    state.pendingRecords.some((each) => each.id === id)
  );
  const correctRecord = useUmrahGuideStore((state) => state.correctRecord);
  const markRecordSeen = useUmrahGuideStore((state) => state.markRecordSeen);
  const loadHistory = useUmrahGuideStore((state) => state.loadHistory);
  // A failed read may hide a kept record, so only a read that landed says missing.
  const failed = useUmrahGuideStore((state) => state.historyFailed) && record === null;
  const missing = useUmrahGuideStore((state) => state.historyRead) && !failed && record === null;
  const insets = useSafeAreaInsets();
  const unseen = record !== null && !record.seen;
  const [correctingSince, setCorrectingSince] = useState<Date | null>(null);
  const [sheetRecord, setSheetRecord] = useState<UmrahRecord | null>(null);
  const [justCorrected, setJustCorrected] = useState(false);
  // The sheet belongs to the record it opened on; a new route id closes it.
  const [sheetRoute, setSheetRoute] = useState(id);
  if (sheetRoute !== id) {
    setSheetRoute(id);
    setCorrectingSince(null);
    setSheetRecord(null);
    setJustCorrected(false);
  }
  const opener = useRef<HostInstance | null>(null);
  // A saved correction hands focus to its line, which reads the change.
  const correctionLine = useRef<HostInstance | null>(null);
  // A record still waiting for its write can't be corrected on disk yet.
  const correctable = record !== null && isCorrectable(record) && !waiting;

  // Also a record that arrives after the screen opens.
  useEffect(() => {
    if (unseen) markRecordSeen(id);
  }, [id, unseen, markRecordSeen]);

  const openCorrection = () => {
    if (!record) return;
    setSheetRecord(record);
    setCorrectingSince(new Date());
  };
  const saveCorrection = async (visits: RiteVisit[]) => {
    if (!sheetRecord) return false;
    const saved = await correctRecord(sheetRecord.id, visits);
    if (saved) {
      setCorrectingSince(null);
      setJustCorrected(true);
    }
    return saved;
  };

  return (
    <ScreenSky>
      <Box paddingTop={insets.top}>
        <SkyOccluder>
          <ScreenHeader
            variant="bar"
            title={t("umrah.record.title")}
            back={{ fallback: BACK_DESTINATION.UMRAH_HISTORY }}
          />
        </SkyOccluder>
      </Box>
      <BelowFixedBar>
        <SkyScrollView contentContainerStyle={{ paddingBottom: insets.bottom }}>
          <SkyOccluder column>
            {record ? (
              <ScreenContent gap="$group" paddingTop="$2" paddingBottom="$section">
                <Days record={record} />
                <UmrahRecordTimes record={record} lineRef={correctionLine} />
                {record.visits === null ? (
                  <UmrahNoteLine
                    testID={UMRAH_RECORD_PART.OLD}
                    shown={t("umrah.record.oldRecord")}
                  />
                ) : null}
                {correctable ? (
                  <Button
                    ref={opener}
                    size="lg"
                    intent="link"
                    alignSelf="center"
                    testID={UMRAH_RECORD_PART.CORRECT}
                    onPress={openCorrection}
                    accessibilityRole="button"
                    accessibilityLabel={t("umrah.correction.title")}
                    accessibilityHint={t("umrah.correction.once")}>
                    <Button.Text>{t("umrah.correction.title")}</Button.Text>
                  </Button>
                ) : null}
              </ScreenContent>
            ) : failed ? (
              <ScreenContent paddingTop="$2" paddingBottom="$section">
                <StatePanel
                  title={t("umrah.history.loadFailedTitle")}
                  body={t("umrah.history.loadFailedBody")}
                  action={{ label: t("umrah.finish.tryAgain"), onPress: loadHistory }}
                />
              </ScreenContent>
            ) : missing ? (
              <ScreenContent paddingTop="$2" paddingBottom="$section">
                <StatePanel
                  title={t("umrah.record.missingTitle")}
                  body={t("umrah.record.missingBody")}
                  action={{
                    label: t("umrah.record.openList"),
                    onPress: () => router.dismissTo(BACK_DESTINATION.UMRAH_HISTORY.href),
                  }}
                />
              </ScreenContent>
            ) : null}
          </SkyOccluder>
        </SkyScrollView>
      </BelowFixedBar>

      {sheetRecord ? (
        <UmrahCorrectionSheet
          isOpen={correctingSince !== null}
          record={sheetRecord}
          now={correctingSince ?? new Date()}
          onClose={() => setCorrectingSince(null)}
          onSave={saveCorrection}
          finalFocusRef={justCorrected ? correctionLine : opener}
        />
      ) : null}
    </ScreenSky>
  );
};

/** The Hijri day in bold, the Gregorian day under it. */
const Days = ({ record }: { record: UmrahRecord }) => {
  const dates = useUmrahRecordDates()(record);
  return (
    <VStack gap="$1">
      {dates.hijri ? (
        <Text
          size="lg"
          bold
          color="$fg"
          accessibilityRole="header"
          accessibilityLabel={dates.hijri.spoken}>
          {dates.hijri.shown}
        </Text>
      ) : null}
      <Text size="label" color="$mutedSky">
        {dates.gregorian}
      </Text>
    </VStack>
  );
};

export default UmrahRecordScreen;
