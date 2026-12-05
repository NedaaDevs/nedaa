import { useEffect, useRef, useState, type RefObject } from "react";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { useRouter } from "expo-router";
import { ScrollView, type HostInstance } from "react-native";
import { Smartphone, TriangleAlert } from "lucide-react-native";

import DhikrWord from "@/components/alarm/challenges/DhikrWord";
import { Background } from "@/components/ui/background";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { centredOnExpanded, EXPANDED_WIDTH } from "@/components/ui/expanded";
import { HStack } from "@/components/ui/hstack";
import { Icon } from "@/components/ui/icon";
import { ICON_TILE_TONE } from "@/components/ui/icon-tile";
import { SpokenStatus } from "@/components/ui/live-region";
import { NOTICE_LINE, NoticeCard, noticeLabel } from "@/components/ui/notice-card";
import { ScreenContent } from "@/components/ui/screen-content";
import { ScreenHeader } from "@/components/ui/screen-header";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { UmrahCorrectionLine } from "@/components/umrah/UmrahCorrectionLine";
import { UmrahCorrectionSheet } from "@/components/umrah/UmrahCorrectionSheet";
import { UmrahTimeLine } from "@/components/umrah/UmrahRiteTime";
import { UmrahStepBar } from "@/components/umrah/UmrahStepBar";
import { UmrahTimeTable } from "@/components/umrah/UmrahTimeTable";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { AppLocale } from "@/enums/app";
import { UMRAH_SAVE_STATE, type UmrahSaveState } from "@/enums/umrah";
import { useUmrahRecordDates } from "@/hooks/useUmrahRecordDates";
import { useAppStore } from "@/stores/app";
import { useUmrahGuideStore } from "@/stores/umrahGuide";
import type { RiteVisit, UmrahRecord } from "@/types/umrah";
import { isCorrectable } from "@/utils/umrahCorrection";
import { recordTable } from "@/utils/umrahTable";

/** Test ids for the parts tests reach. */
export const UMRAH_FINISH_PART = {
  STATUS: "umrah-finish-status",
  FAILED: "umrah-finish-failed",
  RETRY: "umrah-finish-retry",
  CORRECT: "umrah-finish-correct",
  DONE: "umrah-finish-done",
  TOTAL_ONLY: "umrah-finish-total-only",
} as const;

/** The vowelled acceptance's size; its line box clears the tashkeel. */
const ACCEPTANCE_TYPE = { fontSize: 32, lineHeight: 68 };

/** Finishes the Umrah under way, or names the one a remount finds saved. */
const useFinishedRecord = () => {
  const completeUmrah = useUmrahGuideStore((state) => state.completeUmrah);
  const [id, setId] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<UmrahSaveState>(UMRAH_SAVE_STATE.SAVING);
  const [retrying, setRetrying] = useState(false);
  const record = useUmrahGuideStore((state) =>
    id === null ? null : (state.history.find((each) => each.id === id) ?? null)
  );
  const waiting = useUmrahGuideStore(
    (state) => id !== null && state.pendingRecords.some((each) => each.id === id)
  );

  useEffect(() => {
    const finish = async () => {
      const store = useUmrahGuideStore.getState();
      if (!store.activeProgress) {
        // A remount after the Umrah was saved shows the latest record.
        const latest = store.history[0];
        if (!latest) return;
        const waiting = store.pendingRecords.some((each) => each.id === latest.id);
        setId(latest.id);
        setSaveState(waiting ? UMRAH_SAVE_STATE.FAILED : UMRAH_SAVE_STATE.SAVED);
        return;
      }
      const finishing = completeUmrah();
      // The record is kept before its write, so the table shows while saving.
      setId(useUmrahGuideStore.getState().history[0]?.id ?? null);
      const { record: finished, saved } = await finishing;
      setId(finished.id);
      setSaveState(saved ? UMRAH_SAVE_STATE.SAVED : UMRAH_SAVE_STATE.FAILED);
    };
    finish();
  }, [completeUmrah]);

  // The failed layout stays while it retries, so focus keeps Try again.
  const retry = async () => {
    setRetrying(true);
    await useUmrahGuideStore.getState().savePendingRecords();
    // Another record still waiting does not keep this one on "failed".
    const waiting = useUmrahGuideStore.getState().pendingRecords.some((each) => each.id === id);
    setSaveState(waiting ? UMRAH_SAVE_STATE.FAILED : UMRAH_SAVE_STATE.SAVED);
    setRetrying(false);
  };

  // A record that left the waiting list is saved, whoever wrote it.
  const settled =
    saveState === UMRAH_SAVE_STATE.FAILED && !waiting ? UMRAH_SAVE_STATE.SAVED : saveState;
  return { record, saveState: settled, retrying, retry };
};

/** The Umrah's close: acceptance, its day, its times, and where it is kept. */
const UmrahFinishScreen = () => {
  const { t } = useTranslation();
  const router = useRouter();
  const { record, saveState, retrying, retry } = useFinishedRecord();
  const correctRecord = useUmrahGuideStore((state) => state.correctRecord);
  const [correctingSince, setCorrectingSince] = useState<Date | null>(null);
  const [sheetRecord, setSheetRecord] = useState<UmrahRecord | null>(null);
  const [justCorrected, setJustCorrected] = useState(false);
  const opener = useRef<HostInstance | null>(null);
  // A saved correction hands focus to its line, which reads the change.
  const correctionLine = useRef<HostInstance | null>(null);
  const failed = saveState === UMRAH_SAVE_STATE.FAILED;
  const done = () => router.replace(BACK_DESTINATION.TOOLS.href);
  // Offered once saved; a failed save keeps the screen on Try again.
  const correctable = record !== null && isCorrectable(record) && !failed;

  const openCorrection = () => {
    if (!record) return;
    setSheetRecord(record);
    setCorrectingSince(new Date());
  };
  const saveCorrection = async (visits: RiteVisit[]) => {
    if (!record) return false;
    const saved = await correctRecord(record.id, visits);
    if (saved) {
      setCorrectingSince(null);
      setJustCorrected(true);
    }
    return saved;
  };

  return (
    <Background>
      <ScreenHeader
        variant="bar"
        title={t("umrah.finish.title")}
        back={{ to: BACK_DESTINATION.UMRAH }}
      />
      <ScrollView>
        <ScreenContent gap="$group" paddingTop="$2" paddingBottom="$section">
          {record ? <Top record={record} /> : null}
          {record ? <Status saveState={saveState} /> : null}
          {record ? <Times record={record} lineRef={correctionLine} /> : null}
        </ScreenContent>
      </ScrollView>
      {/* Silent while it retries, so a second failure is said again. */}
      <SpokenStatus message={retrying ? null : spokenStatus(saveState, t)} />

      <UmrahStepBar>
        <VStack gap="$2.5" {...centredOnExpanded(EXPANDED_WIDTH.COLUMN)}>
          {failed ? (
            <>
              <Button
                size="lg"
                intent="primary"
                testID={UMRAH_FINISH_PART.RETRY}
                disabled={retrying}
                onPress={retry}
                accessibilityRole="button"
                accessibilityLabel={t("umrah.finish.tryAgain")}
                accessibilityState={{ disabled: retrying, busy: retrying }}>
                <Button.Text>{t("umrah.finish.tryAgain")}</Button.Text>
              </Button>
              <DoneButton lead={false} onPress={done} />
            </>
          ) : (
            <HStack gap="$2" alignItems="center">
              {correctable ? (
                <Button
                  ref={opener}
                  size="lg"
                  intent="link"
                  testID={UMRAH_FINISH_PART.CORRECT}
                  disabled={saveState === UMRAH_SAVE_STATE.SAVING}
                  onPress={openCorrection}
                  accessibilityRole="button"
                  accessibilityLabel={t("umrah.correction.title")}
                  accessibilityHint={t("umrah.correction.once")}
                  accessibilityState={{ disabled: saveState === UMRAH_SAVE_STATE.SAVING }}>
                  <Button.Text>{t("umrah.correction.title")}</Button.Text>
                </Button>
              ) : null}
              <DoneButton lead onPress={done} flex={1} />
            </HStack>
          )}
        </VStack>
      </UmrahStepBar>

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
    </Background>
  );
};

/** What the screen says as the save settles; the failure as its card reads. */
const spokenStatus = (saveState: UmrahSaveState, t: TFunction): string | null => {
  if (saveState === UMRAH_SAVE_STATE.FAILED) return noticeLabel(t, failedCopy(t));
  if (saveState === UMRAH_SAVE_STATE.SAVED) return t("umrah.finish.saved");
  return null;
};

/** The failed save's card copy, drawn and spoken alike. */
const failedCopy = (t: TFunction) => ({
  title: t("umrah.finish.saveFailedTitle"),
  lines: [{ text: t("umrah.finish.saveFailedBody"), kind: NOTICE_LINE.BODY }],
});

type DoneProps = { lead: boolean; onPress: () => void; flex?: number };

const DoneButton = ({ lead, onPress, flex }: DoneProps) => {
  const { t } = useTranslation();
  return (
    <Button
      size="lg"
      intent={lead ? "primary" : "link"}
      flex={flex}
      testID={UMRAH_FINISH_PART.DONE}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={t("umrah.complete.done")}>
      <Button.Text>{t("umrah.complete.done")}</Button.Text>
    </Button>
  );
};

/** The acceptance, "Umrah complete", then the Hijri and Gregorian days. */
const Top = ({ record }: { record: UmrahRecord }) => {
  const { t } = useTranslation();
  const locale = useAppStore((state) => state.locale);
  const dates = useUmrahRecordDates()(record);
  return (
    <VStack alignItems="center" paddingVertical="$2">
      <DhikrWord type={ACCEPTANCE_TYPE} textAlign="center" fontWeight="400">
        {t("umrah.complete.arabicAcceptance")}
      </DhikrWord>
      {/* The Arabic already says it to an Arabic reader. */}
      {locale === AppLocale.AR ? null : (
        <Text size="label" typography="body" color="$muted" textAlign="center">
          {t("umrah.finish.acceptMeaning")}
        </Text>
      )}
      <Text
        size="headline"
        bold
        typography="title"
        color="$fg"
        textAlign="center"
        accessibilityRole="header">
        {t("umrah.finish.complete")}
      </Text>
      {dates.hijri ? (
        <Text
          size="label"
          bold
          color="$fg"
          textAlign="center"
          accessibilityLabel={dates.hijri.spoken}>
          {dates.hijri.shown}
        </Text>
      ) : null}
      <Text size="label" color="$muted" textAlign="center">
        {dates.gregorian}
      </Text>
    </VStack>
  );
};

/** Where the record is kept, right under the dates, so a failure is seen. */
const Status = ({ saveState }: { saveState: UmrahSaveState }) => {
  const { t } = useTranslation();
  if (saveState === UMRAH_SAVE_STATE.FAILED) {
    return (
      <NoticeCard
        testID={UMRAH_FINISH_PART.FAILED}
        icon={TriangleAlert}
        tone={ICON_TILE_TONE.WARN}
        {...failedCopy(t)}
      />
    );
  }
  const saving = saveState === UMRAH_SAVE_STATE.SAVING;
  const words = t(saving ? "umrah.finish.saving" : "umrah.finish.saved");
  return (
    <HStack
      testID={UMRAH_FINISH_PART.STATUS}
      accessible
      accessibilityLabel={words}
      minHeight="$8"
      alignItems="center"
      justifyContent="center"
      gap="$2">
      {saving ? null : <Icon as={Smartphone} size="sm" color="$muted" />}
      <Text size="label" bold color="$muted">
        {words}
      </Text>
    </HStack>
  );
};

/** The time table, the Makkah-time note, and what a correction moved. */
type TimesProps = { record: UmrahRecord; lineRef: RefObject<HostInstance | null> };

const Times = ({ record, lineRef }: TimesProps) => {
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
          testID={UMRAH_FINISH_PART.TOTAL_ONLY}
          total
        />
      </Card>
    );
  }
  return (
    <VStack gap="$2">
      <UmrahTimeTable table={table} />
      <Text size="sm" typography="helper" color="$muted" textAlign="center">
        {t("umrah.finish.makkahTimes")}
      </Text>
      <UmrahCorrectionLine record={record} ref={lineRef} />
    </VStack>
  );
};

export default UmrahFinishScreen;
