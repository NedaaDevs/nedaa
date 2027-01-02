import { useEffect, useEffectEvent, useRef, type ReactElement } from "react";
import type { HostInstance, ViewInstance } from "react-native";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { Check, Settings } from "lucide-react-native";

import { QadaLedger, useBatchSheets } from "@/components/Qada/QadaLedger";
import { MessageToast } from "@/components/feedback/MessageToast";
import { useAppCovered } from "@/components/ui/actionsheet/cover";
import { Button } from "@/components/ui/button";
import { centredAt, EXPANDED_WIDTH } from "@/components/ui/expanded";
import { HStack } from "@/components/ui/hstack";
import { Icon } from "@/components/ui/icon";
import { ListGroup } from "@/components/ui/list-group";
import { LIST_ROW_VARIANT, ListRow } from "@/components/ui/list-row";
import { SpokenStatus } from "@/components/ui/live-region";
import { NARROW, PanePair } from "@/components/ui/pane-pair";
import { ScreenContent } from "@/components/ui/screen-content";
import { ScreenHeader } from "@/components/ui/screen-header";
import { ScreenSky, SkyOccluder, SkyScrollView } from "@/components/ui/sky-background";
import { StatePanel } from "@/components/ui/state-panel";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { HAPTIC_FEEDBACK } from "@/constants/Haptics";
import { QADA_ENTRY_STATUS, QADA_SCREEN_PART } from "@/constants/Qada";
import { QADA_LARGE } from "@/constants/QadaLarge";
import { useBatchText } from "@/hooks/useBatchText";
import { useHaptic } from "@/hooks/useHaptic";
import { useQadaCompletions } from "@/hooks/useQadaCompletions";
import { useQadaDayText } from "@/hooks/useQadaDayText";
import { useQadaLarge, useQadaLedgerFits } from "@/hooks/useQadaLarge";
import { useCountText } from "@/hooks/useRatioText";
import { useRecordDay } from "@/hooks/useRecordDay";
import { useTabBarInset } from "@/hooks/useTabBarInset";
import { TextScaleContext } from "@/hooks/useTextScale";
import { useScreenshotSeed } from "@/screenshot-mode/useScreenshotSeed";
import { useQadaStore } from "@/stores/qada";
import { focusOn } from "@/utils/accessibilityFocus";

/** The remaining days, drawn larger than any type size. */
const HERO_FIGURE = 96;
/** The smallest the figure shrinks to so a long count fits the width. */
const HERO_FIGURE_MIN_SCALE = 0.5;

/** The days left and the record button; what is owed and made up beside them, under, or a row away. */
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
  // The counter's status: the figure, or the empty or done heading in its place.
  const status = useRef<HostInstance>(null);
  // Where focus goes once the actions sheet closes: the counter, after the last
  // batch is deleted from the ledger here; nowhere set otherwise.
  const afterActions = useRef<HostInstance>(null);
  // Outside the pair, so a sheet opened in the ledger outlives its pane.
  const { act, add, sheets } = useBatchSheets(afterActions);
  const covered = useAppCovered();
  const selection = useHaptic(HAPTIC_FEEDBACK.SELECTION);
  const light = useHaptic(HAPTIC_FEEDBACK.LIGHT);
  const ledgerFits = useQadaLedgerFits();
  const daysLeft = countText(remaining);
  const large = useQadaLarge(daysLeft.length);
  const stack = large?.stack;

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
  const canRecord = hasBatches && !done;
  // On screen with the counter, the ledger's own rows open and add.
  const ledgerShown = hasBatches && ledgerFits;
  const held = ledgerFits && !loaded && !loadFailed;
  const addLabel = t("qada.home.empty.add");
  const recordedText = last ? batchText(last.batch) : null;
  const newestDay = completions.rows?.[0];
  const lastMadeUp = newestDay ? dayText(newestDay.created_at) : null;

  // Undo unmounts under the reader's focus; focus goes to the record button.
  useEffect(() => {
    if (returned) focusOn(recordButton.current);
  }, [returned]);

  // Emptying the ledger takes it away under the reader; focus goes to the
  // counter once no sheet covers it. A resize leaves focus where it is.
  const hadBatches = useRef(hasBatches);
  const batchesChanged = useEffectEvent(() => {
    const emptied = hadBatches.current && !hasBatches && ledgerFits;
    hadBatches.current = hasBatches;
    afterActions.current = emptied ? status.current : null;
    if (emptied && !covered) focusOn(status.current);
  });
  useEffect(() => batchesChanged(), [hasBatches]);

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

  const downRow =
    hasBatches && !ledgerShown ? (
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
              minWidth="$target"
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

  const recordAction = (
    <Button
      ref={recordButton}
      size="lg"
      minHeight={large?.button}
      borderRadius="$pill"
      accessibilityLabel={t("qada.home.recordFast")}
      onPress={onRecord}>
      <Button.Text>{t("qada.home.recordFast")}</Button.Text>
    </Button>
  );

  const recordBlock = (
    <VStack>
      {recordAction}
      {undoLine}
      {downRow}
    </VStack>
  );

  const addBlock = (
    <VStack gap="$section">
      {/* The last owed day still undoes from the done state. */}
      {recordedText ? undoLine : null}
      {downRow}
      {/* The ledger's own row adds, so one add shows. */}
      {ledgerShown ? null : (
        <Button
          size="lg"
          minHeight={large?.button}
          intent={done ? "outline" : "primary"}
          borderRadius="$pill"
          accessibilityLabel={addLabel}
          onPress={add}>
          <Button.Text>{addLabel}</Button.Text>
        </Button>
      )}
    </VStack>
  );

  const recordedSpoken = recordedText
    ? t("a11y.qada.recordedFrom", { name: recordedText.name })
    : null;
  const returnedSpoken = returned ? t("a11y.qada.daysReturned", { count: 1 }) : null;
  const spoken = recordedSpoken ?? returnedSpoken;

  // The line keeps its full height, as Arabic digits stand high in it; the margins take its empty part.
  const clear = large ? -large.figure * QADA_LARGE.clear : 0;
  const figure = large
    ? {
        // Text multiplies by the scale.
        fontSize: large.figure / large.text,
        marginTop: clear,
        ...(remaining <= QADA_LARGE.plain && { marginBottom: clear }),
      }
    : { fontSize: HERO_FIGURE };
  const standing = (
    <SkyOccluder style={stack && { width: stack.counter }}>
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
            ref={status}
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
                ref={status}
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
              ref={status}
              accessible
              accessibilityLabel={t("a11y.qada.daysLeft", { count: remaining })}>
              <Text
                {...figure}
                fontWeight="600"
                typography="display"
                color="$fg"
                numeric
                numberOfLines={1}
                adjustsFontSizeToFit={!large}
                minimumFontScale={HERO_FIGURE_MIN_SCALE}>
                {daysLeft}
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
  );

  const owedAndMadeUp = <QadaLedger onAct={act} onAdd={add} />;
  const column = stack?.column ?? EXPANDED_WIDTH.COLUMN;

  const counter = (
    <SkyScrollView
      contentContainerStyle={{ flexGrow: 1, paddingTop: insets.top, paddingBottom: tabBarInset }}>
      <SkyOccluder style={centredAt(column)}>
        <ScreenHeader
          column={false}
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
        maxWidth={column}
        paddingTop="$4"
        paddingBottom="$5"
        gap="$section">
        {stack ? (
          <VStack>
            <HStack alignItems="flex-end" style={{ gap: QADA_LARGE.gap }}>
              {standing}
              {loaded ? (
                <VStack width={stack.action}>{canRecord ? recordAction : addBlock}</VStack>
              ) : null}
            </HStack>
            {/* Under the row, so the button ends level with the counter's last line. */}
            {loaded && canRecord ? (
              <VStack width={stack.action} alignSelf="flex-end">
                {undoLine}
              </VStack>
            ) : null}
          </VStack>
        ) : (
          <>
            {standing}
            {loaded ? (canRecord ? recordBlock : addBlock) : null}
          </>
        )}
        {/* Mounted across states, so the last day's record and its undo are both said. */}
        <SpokenStatus message={spoken} />
        {stack && hasBatches ? (
          <SkyOccluder>
            <VStack testID={QADA_SCREEN_PART.LEDGER} gap="$group">
              <Text
                size="heading"
                fontWeight="600"
                typography="display"
                color="$fg"
                accessibilityRole="header">
                {downTitle}
              </Text>
              {owedAndMadeUp}
            </VStack>
          </SkyOccluder>
        ) : null}
      </ScreenContent>
    </SkyScrollView>
  );

  // Its own header and scroll, so each pane reads on its own.
  const ledger = (
    <SkyScrollView
      contentContainerStyle={{ flexGrow: 1, paddingTop: insets.top, paddingBottom: tabBarInset }}>
      <SkyOccluder column>
        <ScreenHeader title={downTitle} />
      </SkyOccluder>
      <SkyOccluder column>
        <ScreenContent paddingTop="$2" paddingBottom="$8" gap="$section">
          {owedAndMadeUp}
        </ScreenContent>
      </SkyOccluder>
    </SkyScrollView>
  );

  // Inside each pane: above the pair, this scale would change how many panes fit.
  const scaled = (pane: ReactElement) => (
    <TextScaleContext value={large?.text ?? null}>{pane}</TextScaleContext>
  );

  return (
    // The sky runs under both bars; the content scrolls clear of the tab bar.
    <ScreenSky>
      {/* With room for the ledger, the page waits for the batches, so the counter does not move. */}
      {held ? null : (
        <PanePair
          start={scaled(counter)}
          end={hasBatches ? scaled(ledger) : null}
          narrow={NARROW.START}
          single={Boolean(stack)}
        />
      )}

      {sheets}
    </ScreenSky>
  );
};

export default Qada;
