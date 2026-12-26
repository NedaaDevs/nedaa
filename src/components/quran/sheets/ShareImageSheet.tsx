import { useRef, useState } from "react";
import {
  PixelRatio,
  ScrollView,
  StyleSheet,
  View,
  useWindowDimensions,
  type ScrollViewInstance,
  type ViewInstance,
} from "react-native";
import { BottomSheetScrollView } from "@gorhom/bottom-sheet";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { getTokenValue, Theme, XStack, YStack } from "tamagui";
import { useTranslation } from "react-i18next";
import { Image as ImageIcon, Share2, Sparkles, Type, type LucideIcon } from "lucide-react-native";

import { DIALOG_HALF, type DialogHalf } from "@/components/ui/actionsheet/presentation";
import { useFoldedSheet } from "@/components/ui/actionsheet/useFoldedSheet";
import { ErrorLine } from "@/components/ui/error-line";
import { Stepper } from "@/components/ui/stepper";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { Text } from "@/components/ui/text";
import { AppMode } from "@/enums/app";
import {
  DownloadStatus,
  MushafVersion,
  QuranThemeType,
  ShareCardStyle,
  ShareSize,
  type ShareLookType,
  type ShareSizeType,
} from "@/enums/quran";
import { QURAN_THEME_COLORS, isDarkPaper } from "@/constants/Quran";
import {
  ORNATE_BAND_DEBUG_LABEL,
  SHARE_CANVAS,
  SHARE_CONTRAST,
  SHARE_INK,
  SHARE_LOOKS,
  SHARE_LOOK_ORDER,
  SHARE_LOOK_ROW,
  SHARE_PREVIEW_EDGE,
  SHARE_PREVIEW_WAIT,
} from "@/constants/ShareCard";
import { useRTL } from "@/contexts/RTLContext";
import { useDelayedFlag } from "@/hooks/useDelayedFlag";
import { useEngineInstall } from "@/hooks/useEngineData";
import { useEngineOrnaments, useOrnamentsInstalled } from "@/hooks/useEngineOrnaments";
import { getEngineAyahsIn, getEnginePageIndex } from "@/services/quran-engine/engineAtlas";
import { canRunEngine } from "@/services/quran-engine/engineSupport";
import { useDebugModeStore } from "@/stores/debugMode";
import { useQuranStore } from "@/stores/quran";
import ReaderBottomSheet from "@/components/quran/sheets/ReaderBottomSheet";
import { ReaderSheetSize } from "@/enums/quranReader";
import AyahShareCard from "@/components/quran/AyahShareCard";
import { OrnateShareCard } from "@/components/quran/OrnateShareCard";
import { sharePaintStyle } from "@/components/quran/ShareCardFrame";
import { VerseShareCard } from "@/components/quran/VerseShareCard";
import {
  captureAndShare,
  defaultShareLook,
  fitFlowingText,
  inkOverBand,
  shareCounter,
  shareReferenceParams,
  shareRunParams,
  verseWithMarker,
} from "@/utils/shareCard";
import { MADINAH_KABIR, bandDesigns } from "@/utils/engineDress";
import { runEndMax, runPages, type AyahSpan } from "@/utils/ornateShareCard";
import { readableInk } from "@/utils/colourContrast";
import { logQuranDrawError, QuranDrawError } from "@/utils/quranLogging";
import { isArabicScript } from "@/utils/surahName";
import { formatNumberToLocale } from "@/utils/number";

interface ShareImageSheetProps {
  surah: number;
  ayah: number;
  version: MushafVersion;
  page: number;
  text: string;
  surahName: string;
  ayahRef: string;
  quranTheme: QuranThemeType;
  // Whether the verse can render as its edition Mushaf image (else text only).
  imageAvailable: boolean;
  /** The half beside an upright fold. */
  foldHalf?: DialogHalf;
  onClose: () => void;
}

/** The largest box a card's preview scales into, in points. */
const PREVIEW_MAX_W = 300;
const PREVIEW_MAX_H = 340;
/** A card drawn sooner than this shows no spinner. */
const WAIT_SHOWS_MS = 400;
const SWATCH = 44;
const SWATCH_RING = 3;

type Choice<T> = { value: T; label: string; icon?: LucideIcon };

const ShareImageSheet = ({
  surah,
  ayah,
  version,
  page,
  text,
  surahName,
  ayahRef,
  quranTheme,
  imageAvailable,
  onClose,
  foldHalf = DIALOG_HALF.LEFT,
}: ShareImageSheetProps) => {
  const { t } = useTranslation();
  const { isRTL } = useRTL();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const { margins } = useFoldedSheet(foldHalf);
  // The sheet stops at a side inset or a fold; the cards fit what is left.
  const room =
    width - (margins ? margins.marginStart + margins.marginEnd : insets.left + insets.right);
  const c = QURAN_THEME_COLORS[quranTheme];
  const ink = c.textTint ?? c.headerColor;
  // The words on a filled chip and on the share button.
  const onFill = readableInk(
    c.frameColor,
    [c.background, ink, SHARE_INK.light],
    SHARE_CONTRAST.reference
  );
  const arabicScript = isArabicScript();

  const storedStyle = useQuranStore((s) => s.shareStyle);
  const setShareStyle = useQuranStore((s) => s.setShareStyle);
  const includeLogo = useQuranStore((s) => s.shareIncludeLogo);
  const setIncludeLogo = useQuranStore((s) => s.setShareIncludeLogo);

  const [runEnd, setRunEnd] = useState(ayah);
  const { status } = useEngineInstall().state;
  const engineReady = canRunEngine() && status === DownloadStatus.COMPLETE;
  const pageIndex = engineReady ? getEnginePageIndex() : null;
  const lastRunEnd = runEndMax(surah, ayah, engineReady ? getEngineAyahsIn() : null);
  const pagesOfRun = pageIndex && runPages(pageIndex, surah, ayah, runEnd);
  const bandPage = pageIndex?.pageOf(surah, 1) ?? null;
  // The ornaments come in a file of their own, which can land after the pages.
  const hasOrnaments = useOrnamentsInstalled();
  const ornatePages =
    hasOrnaments && pagesOfRun && bandPage !== null ? { band: bandPage, run: pagesOfRun } : null;

  const styleChoices: Choice<ShareCardStyle>[] = [
    ...(imageAvailable
      ? [{ value: ShareCardStyle.IMAGE, label: t("quran.share.styleImage"), icon: ImageIcon }]
      : []),
    { value: ShareCardStyle.TEXT, label: t("quran.share.styleText"), icon: Type },
    ...(ornatePages
      ? [{ value: ShareCardStyle.ORNATE, label: t("quran.share.styleOrnate"), icon: Sparkles }]
      : []),
  ];
  // The text card stands in for a stored style this ayah cannot take.
  const style = styleChoices.some(({ value }) => value === storedStyle)
    ? storedStyle
    : ShareCardStyle.TEXT;
  const ornate = style === ShareCardStyle.ORNATE ? ornatePages : null;
  // The cards with a background, a size and more than one part.
  const onCanvas = style !== ShareCardStyle.IMAGE;
  const isRun = ornate !== null && runEnd > ayah;

  const ornaments = useEngineOrnaments(ornate !== null);
  const debug = useDebugModeStore((s) => s.isEnabled);
  const [chosenDesign, setChosenDesign] = useState(MADINAH_KABIR);
  const design = debug ? chosenDesign : MADINAH_KABIR;

  const [look, setLook] = useState<ShareLookType>(() => defaultShareLook(quranTheme));
  const [size, setSize] = useState<ShareSizeType>(ShareSize.SQUARE);
  const [cardIndex, setCardIndex] = useState(0);

  const cardRef = useRef<ViewInstance>(null);
  const looksRef = useRef<ScrollViewInstance>(null);
  const [busy, setBusy] = useState(false);

  // The ayahs on each of the ornate run's cards: null while it draws, none when it could not.
  const [drawnCards, setDrawnCards] = useState<AyahSpan[] | null>(null);

  // A canvas card is laid out at its image size in points, so the capture
  // comes out at the image's pixels; the preview shows it scaled down.
  const canvas = SHARE_CANVAS[size];
  const canvasPt = {
    width: canvas.w / PixelRatio.get(),
    height: canvas.h / PixelRatio.get(),
  };
  const previewScale = Math.min(
    PREVIEW_MAX_W / canvasPt.width,
    PREVIEW_MAX_H / canvasPt.height,
    (room - 32) / canvasPt.width
  );
  const fit = fitFlowingText(verseWithMarker(text, ayah), canvas.box);
  const drawing = ornate !== null && drawnCards === null;
  const drawFailed = ornate !== null && drawnCards?.length === 0;
  const cardCount = ornate ? drawnCards?.length || 1 : fit.cards.length;
  const shownIndex = cardIndex % cardCount;
  const card = fit.cards[shownIndex];
  const blocked = busy || drawing || drawFailed;
  const slow = useDelayedFlag(drawing, WAIT_SHOWS_MS);

  const startOver = () => {
    setCardIndex(0);
    setDrawnCards(null);
  };
  // A choice already made keeps its card, which would not draw again.
  const changeSize = (next: ShareSizeType) => {
    if (next === size) return;
    setSize(next);
    startOver();
  };
  const changeStyle = (next: ShareCardStyle) => {
    if (next === style) return;
    setShareStyle(next);
    startOver();
  };
  const changeRunEnd = (next: number) => {
    setRunEnd(next);
    startOver();
  };

  // An image is shared on its own, so it names only the ayahs it shows.
  const span = (ornate && drawnCards?.[shownIndex]) || { from: ayah, to: isRun ? runEnd : ayah };
  const reference =
    span.to > span.from
      ? t("quran.share.referenceRun", shareRunParams({ surahName, surah, ...span, arabicScript }))
      : t(
          "quran.share.reference",
          shareReferenceParams({ surahName, surah, ayah: span.from, arabicScript })
        );

  const onShare = async () => {
    if (blocked) return;
    setBusy(true);
    const ayahs = span.to > span.from ? `${span.from}-${span.to}` : `${span.from}`;
    const part = onCanvas && cardCount > 1 ? `-${shownIndex + 1}` : "";
    const shared = await captureAndShare({
      ref: cardRef,
      fileName: `nedaa-${surah}-${ayahs}${part}`,
      dialogTitle: isRun ? reference : `${surahName} ${ayahRef}`,
    });
    if (shared && onCanvas) setCardIndex(shownIndex + 1);
    setBusy(false);
  };

  const sizeChoices: Choice<ShareSizeType>[] = [
    { value: ShareSize.SQUARE, label: t("quran.share.sizeSquare") },
    { value: ShareSize.STORY, label: t("quran.share.sizeStory") },
    { value: ShareSize.WIDE, label: t("quran.share.sizeWide") },
  ];
  // One look for the paper chips: outline, filled when chosen.
  const choiceRow = <T extends string>(
    choices: Choice<T>[],
    value: T,
    onChoose: (next: T) => void
  ) => (
    <XStack gap="$2" flexWrap="wrap" justifyContent="center">
      {choices.map(({ value: option, label, icon: Icon }) => {
        const on = option === value;
        const fg = on ? onFill : ink;
        return (
          <XStack
            key={option}
            onPress={() => onChoose(option)}
            pressStyle={{ opacity: 0.85 }}
            accessible
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            accessibilityLabel={label}
            alignItems="center"
            gap={7}
            paddingHorizontal={16}
            borderRadius={22}
            minHeight={44}
            borderWidth={1}
            borderColor={c.frameColor}
            backgroundColor={on ? c.frameColor : "transparent"}>
            {Icon ? <Icon size={16} color={fg} /> : null}
            <Text fontSize={13.5} fontWeight="600" color={fg}>
              {label}
            </Text>
          </XStack>
        );
      })}
    </XStack>
  );

  const sectionLabel = (label: string, trailing?: string) => (
    <XStack alignSelf="stretch" justifyContent="space-between" alignItems="baseline">
      <Text fontSize={14} fontWeight="600" color={ink}>
        {label}
      </Text>
      {trailing ? (
        <Text fontSize={13} color={ink}>
          {trailing}
        </Text>
      ) : null}
    </XStack>
  );

  const shareLabel =
    onCanvas && cardCount > 1
      ? t("quran.share.shareImageOf", {
          n: formatNumberToLocale(String(shownIndex + 1)),
          total: formatNumberToLocale(String(cardCount)),
        })
      : t("quran.share.button");

  const cardFrame = {
    look,
    size,
    brand: includeLogo,
    reference,
    tagline: t("quran.share.tagline"),
    counter: cardCount > 1 ? shareCounter(shownIndex, cardCount, arabicScript) : null,
    arabicScript,
    width: canvasPt.width,
  };
  const runEndText = t("quran.ayahSheet.title", {
    surah: surahName,
    ayah: formatNumberToLocale(String(runEnd)),
  });

  return (
    <ReaderBottomSheet
      onClose={onClose}
      quranTheme={quranTheme}
      name="share-image"
      size={ReaderSheetSize.TALL}
      capped
      foldHalf={foldHalf}>
      <BottomSheetScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingBottom: 8 }}
        showsVerticalScrollIndicator={false}>
        <YStack gap="$4" alignItems="center">
          <Text fontSize={15} fontWeight="700" color={c.headerColor}>
            {t("quran.share.title")}
          </Text>

          {/* Live preview = the capture target (RN View: view-shot needs
              collapsable=false on Android) */}
          {onCanvas ? (
            <View
              accessible
              accessibilityRole="image"
              accessibilityLabel={
                isRun ? reference : t("a11y.join", { first: reference, second: text })
              }
              style={{
                width: canvasPt.width * previewScale,
                height: canvasPt.height * previewScale,
                overflow: "hidden",
              }}>
              <View
                style={{
                  position: "absolute",
                  left: (canvasPt.width * previewScale - canvasPt.width) / 2,
                  top: (canvasPt.height * previewScale - canvasPt.height) / 2,
                  transform: [{ scale: previewScale }],
                }}>
                <View ref={cardRef} collapsable={false}>
                  {ornate ? (
                    <OrnateShareCard
                      key={`${size}|${runEnd}`}
                      {...cardFrame}
                      run={{ surah, from: ayah, to: runEnd }}
                      pages={ornate}
                      ornaments={ornaments}
                      design={design}
                      cardIndex={shownIndex}
                      onDrawn={setDrawnCards}
                      onFailed={() => {
                        setDrawnCards([]);
                        logQuranDrawError(QuranDrawError.ENGINE, ornate.run[0], { surah, ayah });
                      }}
                    />
                  ) : (
                    <VerseShareCard
                      {...cardFrame}
                      text={card.text}
                      fontSize={fit.fontSize}
                      lines={card.lines}
                    />
                  )}
                </View>
              </View>
              {/* A card in the sheet's own colour still shows where it ends. */}
              <View
                testID={SHARE_PREVIEW_EDGE}
                pointerEvents="none"
                style={{
                  ...StyleSheet.absoluteFill,
                  borderWidth: 1,
                  borderColor: c.frameColor,
                }}
              />
              {slow ? (
                <View
                  testID={SHARE_PREVIEW_WAIT}
                  pointerEvents="none"
                  style={{
                    ...StyleSheet.absoluteFill,
                    alignItems: "center",
                    justifyContent: "center",
                  }}>
                  <Spinner
                    color={
                      inkOverBand(look, canvas, {
                        top: canvas.box.y,
                        bottom: canvas.box.y + canvas.box.h,
                      }).verse
                    }
                  />
                </View>
              ) : null}
            </View>
          ) : (
            <View ref={cardRef} collapsable={false} style={{ backgroundColor: c.background }}>
              <AyahShareCard
                version={version}
                page={page}
                surah={surah}
                ayah={ayah}
                quranTheme={quranTheme}
                includeLogo={includeLogo}
                text={text}
                surahName={surahName}
                ayahRef={ayahRef}
                width={Math.min(room - 64, 360)}
              />
            </View>
          )}

          {styleChoices.length > 1 ? choiceRow(styleChoices, style, changeStyle) : null}

          <Theme name={isDarkPaper(quranTheme) ? AppMode.DARK : AppMode.LIGHT}>
            {drawFailed ? <ErrorLine message={t("quran.share.drawFailed")} announce /> : null}
            {ornate && lastRunEnd > ayah ? (
              <YStack alignSelf="stretch" gap="$2">
                {sectionLabel(t("quran.share.upTo"))}
                <Stepper
                  value={runEnd}
                  onChange={changeRunEnd}
                  min={ayah}
                  max={lastRunEnd}
                  accessibilityLabel={t("quran.share.upTo")}
                  valueText={runEndText}>
                  <Text fontSize={15} color={ink} textAlign="center" numberOfLines={2}>
                    {runEndText}
                  </Text>
                </Stepper>
              </YStack>
            ) : null}
          </Theme>

          {debug && ornate && ornaments ? (
            <YStack alignSelf="stretch" gap="$2">
              {sectionLabel(ORNATE_BAND_DEBUG_LABEL)}
              {choiceRow(
                bandDesigns(ornaments).map(({ style: value, name }) => ({ value, label: name })),
                design,
                setChosenDesign
              )}
            </YStack>
          ) : null}

          {onCanvas ? (
            <YStack alignSelf="stretch" gap="$2">
              {sectionLabel(t("quran.share.background"), t(`quran.share.look.${look}`))}
              {/* iOS reuses closed scroll views, and a reused one opens a right-to-left
                  row at its far end. Scroll offsets count from the left in either
                  direction, so the reading start is the end. */}
              <ScrollView
                ref={looksRef}
                testID={SHARE_LOOK_ROW}
                horizontal
                showsHorizontalScrollIndicator={false}
                onContentSizeChange={() => {
                  if (isRTL) looksRef.current?.scrollToEnd({ animated: false });
                }}>
                <XStack gap="$2" paddingVertical={SWATCH_RING}>
                  {SHARE_LOOK_ORDER.map((option) => {
                    const on = option === look;
                    return (
                      <XStack
                        key={option}
                        onPress={() => setLook(option)}
                        pressStyle={{ opacity: 0.85 }}
                        accessible
                        accessibilityRole="radio"
                        accessibilityState={{ checked: on }}
                        accessibilityLabel={t("a11y.share.background", {
                          name: t(`quran.share.look.${option}`),
                        })}
                        minWidth="$target"
                        minHeight="$target"
                        padding={SWATCH_RING}
                        borderRadius="$pill"
                        borderWidth={2}
                        borderColor={on ? c.frameColor : "transparent"}>
                        <XStack
                          width={SWATCH}
                          height={SWATCH}
                          borderRadius="$pill"
                          borderWidth={1}
                          borderColor={c.frameColor}
                          overflow="hidden"
                          style={sharePaintStyle(SHARE_LOOKS[option].paint)}
                        />
                      </XStack>
                    );
                  })}
                </XStack>
              </ScrollView>
            </YStack>
          ) : null}

          {onCanvas ? (
            <YStack alignSelf="stretch" gap="$2">
              {sectionLabel(t("quran.share.size"))}
              {choiceRow(sizeChoices, size, changeSize)}
            </YStack>
          ) : null}

          {/* The row is the control; the switch only draws its state. */}
          <YStack alignSelf="stretch" gap="$1">
            <XStack
              onPress={() => setIncludeLogo(!includeLogo)}
              pressStyle={{ opacity: 0.85 }}
              accessible
              accessibilityRole="switch"
              accessibilityLabel={t("a11y.share.includeLogo")}
              accessibilityState={{ checked: includeLogo }}
              alignItems="center"
              justifyContent="space-between"
              gap="$3"
              minHeight={44}>
              <Text flexShrink={1} fontSize={14} fontWeight="600" color={ink}>
                {t("quran.share.includeLogo")}
              </Text>
              <View
                pointerEvents="none"
                accessibilityElementsHidden
                importantForAccessibility="no-hide-descendants">
                <Switch value={includeLogo} />
              </View>
            </XStack>
            <Text fontSize={13} color={ink}>
              {t("quran.share.markHint")}
            </Text>
          </YStack>

          {onCanvas && cardCount > 1 ? (
            <Text fontSize={13} color={ink} textAlign="center">
              {t(isRun ? "quran.share.splitRun" : "quran.share.splitText", { count: cardCount })}
            </Text>
          ) : null}
        </YStack>
      </BottomSheetScrollView>
      {/* Below the scroll, so Share shows whole at any height. */}
      <View
        style={{
          paddingTop: getTokenValue("$3", "space"),
          paddingBottom:
            Math.max(insets.bottom, getTokenValue("$4", "space")) + getTokenValue("$2", "space"),
        }}>
        <XStack
          onPress={blocked ? undefined : onShare}
          pressStyle={{ opacity: 0.85 }}
          accessible
          accessibilityRole="button"
          accessibilityLabel={shareLabel}
          accessibilityState={{ disabled: blocked, busy: busy || drawing }}
          alignSelf="stretch"
          alignItems="center"
          justifyContent="center"
          gap="$2"
          minHeight={50}
          borderRadius={14}
          opacity={blocked ? 0.6 : 1}
          backgroundColor={c.frameColor}>
          <Share2 size={18} color={onFill} />
          <Text fontSize={15} fontWeight="700" color={onFill}>
            {busy ? t("quran.share.sharing") : shareLabel}
          </Text>
        </XStack>
      </View>
    </ReaderBottomSheet>
  );
};

export default ShareImageSheet;
