import { useEffect, useRef, useState } from "react";
import type { ViewInstance } from "react-native";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Check, Settings } from "lucide-react-native";

import { AddBatchSheet } from "@/components/Qada/AddBatchSheet";
import { MessageToast } from "@/components/feedback/MessageToast";
import { Button } from "@/components/ui/button";
import { HStack } from "@/components/ui/hstack";
import { Icon } from "@/components/ui/icon";
import { ListGroup } from "@/components/ui/list-group";
import { LIST_ROW_VARIANT, ListRow } from "@/components/ui/list-row";
import { SpokenStatus } from "@/components/ui/live-region";
import { ScreenContent } from "@/components/ui/screen-content";
import { ScreenHeader } from "@/components/ui/screen-header";
import { ScreenSky, SkyOccluder, SkyScrollView } from "@/components/ui/sky-background";
import { StatePanel } from "@/components/ui/state-panel";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { HAPTIC_FEEDBACK } from "@/constants/Haptics";
import { QADA_ENTRY_STATUS, QADA_SCREEN_PART } from "@/constants/Qada";
import { useBatchText } from "@/hooks/useBatchText";
import { useHaptic } from "@/hooks/useHaptic";
import { useQadaCompletions } from "@/hooks/useQadaCompletions";
import { useQadaDayText } from "@/hooks/useQadaDayText";
import { useCountText } from "@/hooks/useRatioText";
import { useRecordDay } from "@/hooks/useRecordDay";
import { useTabBarInset } from "@/hooks/useTabBarInset";
import { useScreenshotSeed } from "@/screenshot-mode/useScreenshotSeed";
import { useQadaStore } from "@/stores/qada";
import { focusOn } from "@/utils/accessibilityFocus";

/** The remaining days, drawn larger than any type size. */
const HERO_FIGURE = 96;
/** The smallest the figure shrinks to so a long count fits the width. */
const HERO_FIGURE_MIN_SCALE = 0.5;

/** The days left, the record button, and the way to what is owed and made up. */
const Qada = () => {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const tabBarInset = useTabBarInset();
  const router = useRouter();
  const countText = useCountText();
  const batchText = useBatchText();
  const remaining = useQadaStore((s) => s.totalMissed);
  const completed = useQadaStore((s) => s.totalCompleted);
  const total = useQadaStore((s) => s.totalOriginal);
  const history = useQadaStore((s) => s.history);
  const pendingEntries = useQadaStore((s) => s.pendingEntries);
  const loaded = useQadaStore((s) => s.loaded);
  // An error after the batches loaded belongs to a later write, not to the read.
  const loadFailed = useQadaStore((s) => !s.loaded && s.hasError);
  const loadData = useQadaStore((s) => s.loadData);
  const seedScreenshotState = useQadaStore((s) => s.seedScreenshotState);
  const { last, returned, record, undo } = useRecordDay(() =>
    MessageToast.showError(t("qada.saveFailed"))
  );
  // Only the newest recorded day is shown.
  const completions = useQadaCompletions(1);
  const dayText = useQadaDayText();
  const recordButton = useRef<ViewInstance>(null);
  const [adding, setAdding] = useState(false);
  const selection = useHaptic(HAPTIC_FEEDBACK.SELECTION);
  const light = useHaptic(HAPTIC_FEEDBACK.LIGHT);

  // The store is empty in screenshot mode, so the seed draws a populated home.
  const screenshotSeed = useScreenshotSeed("qada");
  useEffect(() => {
    if (screenshotSeed) return seedScreenshotState(screenshotSeed);
    // Launch setup reads the batches after its network work, or not at all if it fails.
    const store = useQadaStore.getState();
    if (!store.loaded) void store.loadData();
  }, [screenshotSeed, seedScreenshotState]);

  const hasBatches =
    pendingEntries.length > 0 || history.some(({ status }) => status !== QADA_ENTRY_STATUS.DELETED);
  const done = hasBatches && remaining === 0;
  const addLabel = t("qada.home.empty.add");
  const recordedText = last ? batchText(last.batch) : null;
  const newestDay = completions.rows?.[0];
  const lastMadeUp = newestDay ? dayText(newestDay.created_at) : null;

  // Undo unmounts under the reader's focus; focus goes to the record button.
  useEffect(() => {
    if (returned) focusOn(recordButton.current);
  }, [returned]);

  const onRecord = async () => {
    await selection();
    await record();
  };
  const onUndo = async () => {
    await light();
    await undo();
  };
  const openBatches = () => router.push(BACK_DESTINATION.QADA_BATCHES.href);
  const downTitle = t("qada.home.owedAndMadeUp");

  const downRow = hasBatches ? (
    <ListGroup>
      <ListRow
        variant={LIST_ROW_VARIANT.GROUPED}
        title={downTitle}
        hint={t("a11y.opens", { name: downTitle })}
        onPress={openBatches}
      />
    </ListGroup>
  ) : null;

  // The undo line keeps its room under the record button, so the row never moves under a thumb.
  const undoLine = (
    <SkyOccluder>
      <HStack minHeight="$target" alignItems="center" gap="$2">
        {recordedText ? (
          <>
            <Icon as={Check} size="sm" color="$accentText" />
            <Text size="label" fontWeight="500" color="$fg" numberOfLines={1} flex={1}>
              {recordedText.name}
            </Text>
            <Text size="label" fontWeight="500" color="$muted" numeric>
              {recordedText.left}
            </Text>
            <Button
              intent="link"
              accessibilityLabel={t("athkar.session.undo")}
              accessibilityHint={t("a11y.qada.returnDaysHint", { count: 1 })}
              onPress={onUndo}>
              <Button.Text>{t("athkar.session.undo")}</Button.Text>
            </Button>
          </>
        ) : null}
      </HStack>
    </SkyOccluder>
  );

  return (
    // The sky runs under both bars; the content scrolls clear of the tab bar.
    <ScreenSky>
      <SkyScrollView
        contentContainerStyle={{ flexGrow: 1, paddingTop: insets.top, paddingBottom: tabBarInset }}>
        <SkyOccluder column>
          <ScreenHeader
            title={t("qada.home.title")}
            back={{ to: BACK_DESTINATION.TOOLS }}
            actions={[
              {
                icon: Settings,
                label: t("a11y.qada.settings"),
                hint: t("a11y.qada.settingsHint"),
                onPress: () => router.push(BACK_DESTINATION.SETTINGS_QADA.href),
              },
            ]}
          />
        </SkyOccluder>

        {/* One column from the top: nothing grows, so the free sky falls below it. */}
        <ScreenContent
          testID={QADA_SCREEN_PART.COLUMN}
          paddingTop="$4"
          paddingBottom="$5"
          gap="$section">
          <SkyOccluder>
            {/* The batches are not persisted; before they load, no state is known. */}
            {loadFailed ? (
              <StatePanel
                title={t("qada.home.loadFailed.title")}
                body={t("qada.home.loadFailed.body")}
                action={{ label: t("common.retry"), onPress: () => void loadData() }}
              />
            ) : !loaded ? null : !hasBatches ? (
              <VStack gap="$2">
                <Text
                  size="heading"
                  fontWeight="600"
                  typography="display"
                  color="$fg"
                  accessibilityRole="header">
                  {t("qada.home.empty.title")}
                </Text>
                <Text size="md" color="$mutedSky">
                  {t("qada.home.empty.body")}
                </Text>
              </VStack>
            ) : (
              <VStack gap="$stack">
                {done ? (
                  <VStack gap="$2">
                    <Text
                      size="heading"
                      fontWeight="600"
                      typography="display"
                      color="$fg"
                      accessibilityRole="header">
                      {t("qada.home.done.title")}
                    </Text>
                    <Text size="md" color="$mutedSky">
                      {t("qada.home.done.body")}
                    </Text>
                  </VStack>
                ) : (
                  // The figure and its caption are one stop for a screen reader.
                  <VStack
                    accessible
                    accessibilityLabel={t("a11y.qada.daysLeft", { count: remaining })}>
                    <Text
                      fontSize={HERO_FIGURE}
                      fontWeight="600"
                      typography="display"
                      color="$fg"
                      numeric
                      numberOfLines={1}
                      adjustsFontSizeToFit
                      minimumFontScale={HERO_FIGURE_MIN_SCALE}>
                      {countText(remaining)}
                    </Text>
                    <Text size="headline" fontWeight="500" color="$fg">
                      {t("qada.home.daysLeft", { count: remaining })}
                    </Text>
                  </VStack>
                )}
                {completed > 0 || lastMadeUp ? (
                  <VStack gap="$1">
                    {completed > 0 ? (
                      <Text size="label" fontWeight="500" color="$mutedSky" numeric>
                        {t("qada.home.madeUpOf", { count: total, done: completed })}
                      </Text>
                    ) : null}
                    {lastMadeUp ? (
                      <Text size="label" fontWeight="500" color="$mutedSky" numeric>
                        {lastMadeUp.today
                          ? t("qada.home.lastMadeUpToday")
                          : t("qada.home.lastMadeUp", { date: lastMadeUp.text })}
                      </Text>
                    ) : null}
                  </VStack>
                ) : null}
              </VStack>
            )}
          </SkyOccluder>

          {!loaded ? null : hasBatches && !done ? (
            <VStack>
              <Button
                ref={recordButton}
                size="lg"
                borderRadius="$pill"
                accessibilityLabel={t("qada.home.recordFast")}
                onPress={onRecord}>
                <Button.Text>{t("qada.home.recordFast")}</Button.Text>
              </Button>
              {undoLine}
              {downRow}
            </VStack>
          ) : (
            <VStack gap="$section">
              {/* The last owed day still undoes from the done state. */}
              {recordedText ? undoLine : null}
              {downRow}
              <Button
                size="lg"
                intent={done ? "outline" : "primary"}
                borderRadius="$pill"
                accessibilityLabel={addLabel}
                onPress={() => setAdding(true)}>
                <Button.Text>{addLabel}</Button.Text>
              </Button>
            </VStack>
          )}
          {/* Mounted across states, so the last day's record and its undo are both said. */}
          <SpokenStatus
            message={
              recordedText
                ? t("a11y.qada.recordedFrom", { name: recordedText.name })
                : returned
                  ? t("a11y.qada.daysReturned", { count: 1 })
                  : null
            }
          />
        </ScreenContent>
      </SkyScrollView>

      <AddBatchSheet open={adding} onClose={() => setAdding(false)} />
    </ScreenSky>
  );
};

export default Qada;
