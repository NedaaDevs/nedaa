import { useRef, useState } from "react";
import { PixelRatio, ScrollView, View, useWindowDimensions, type ViewInstance } from "react-native";
import { BottomSheetScrollView } from "@gorhom/bottom-sheet";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { XStack, YStack } from "tamagui";
import { useTranslation } from "react-i18next";
import { Image as ImageIcon, Type, Share2, type LucideIcon } from "lucide-react-native";

import { Text } from "@/components/ui/text";
import {
  MushafVersion,
  QuranThemeType,
  ShareCardStyle,
  ShareMark,
  ShareSize,
  type ShareLookType,
  type ShareMarkType,
  type ShareSizeType,
} from "@/enums/quran";
import { QURAN_THEME_COLORS } from "@/constants/Quran";
import { SHARE_CANVAS, SHARE_LOOKS, SHARE_LOOK_ORDER } from "@/constants/ShareCard";
import { useQuranStore } from "@/stores/quran";
import ReaderBottomSheet from "@/components/quran/sheets/ReaderBottomSheet";
import { ReaderSheetSize } from "@/enums/quranReader";
import AyahShareCard from "@/components/quran/AyahShareCard";
import { VerseShareCard, sharePaintStyle } from "@/components/quran/VerseShareCard";
import {
  captureAndShare,
  defaultShareLook,
  fitFlowingText,
  shareCounter,
  shareReferenceParams,
  verseWithMarker,
} from "@/utils/shareCard";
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
  onClose: () => void;
}

/** The largest box the text card's preview scales into, in points. */
const PREVIEW_MAX_W = 300;
const PREVIEW_MAX_H = 340;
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
}: ShareImageSheetProps) => {
  const { t } = useTranslation();
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  // The sheet stops at a side inset, such as a camera column; the cards fit what is left.
  const room = width - insets.left - insets.right;
  const c = QURAN_THEME_COLORS[quranTheme];
  const ink = c.textTint ?? c.headerColor;
  const arabicScript = isArabicScript();

  const storedStyle = useQuranStore((s) => s.shareStyle);
  const setShareStyle = useQuranStore((s) => s.setShareStyle);
  const includeLogo = useQuranStore((s) => s.shareIncludeLogo);
  const setIncludeLogo = useQuranStore((s) => s.setShareIncludeLogo);

  // No edition image for this page → force the text card.
  const style = imageAvailable ? storedStyle : ShareCardStyle.TEXT;
  const asText = style === ShareCardStyle.TEXT;

  const [look, setLook] = useState<ShareLookType>(() => defaultShareLook(quranTheme));
  const [size, setSize] = useState<ShareSizeType>(ShareSize.SQUARE);
  const [mark, setMark] = useState<ShareMarkType>(includeLogo ? ShareMark.LOGO : ShareMark.HIDDEN);
  const [cardIndex, setCardIndex] = useState(0);

  const cardRef = useRef<ViewInstance>(null);
  const [busy, setBusy] = useState(false);

  // The text card is laid out at its image size in points, so the capture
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
  const cardCount = fit.cards.length;
  const shownIndex = cardIndex % cardCount;
  const card = fit.cards[shownIndex];

  const changeSize = (next: ShareSizeType) => {
    setSize(next);
    setCardIndex(0);
  };
  const changeMark = (next: ShareMarkType) => {
    setMark(next);
    setIncludeLogo(next !== ShareMark.HIDDEN);
  };

  const onShare = async () => {
    if (busy) return;
    setBusy(true);
    const part = asText && cardCount > 1 ? `-${shownIndex + 1}` : "";
    const shared = await captureAndShare({
      ref: cardRef,
      fileName: `nedaa-${surah}-${ayah}${part}`,
      dialogTitle: `${surahName} ${ayahRef}`,
    });
    if (shared && asText) setCardIndex(shownIndex + 1);
    setBusy(false);
  };

  const styleChoices: Choice<ShareCardStyle>[] = [
    { value: ShareCardStyle.IMAGE, label: t("quran.share.styleImage"), icon: ImageIcon },
    { value: ShareCardStyle.TEXT, label: t("quran.share.styleText"), icon: Type },
  ];
  const sizeChoices: Choice<ShareSizeType>[] = [
    { value: ShareSize.SQUARE, label: t("quran.share.sizeSquare") },
    { value: ShareSize.STORY, label: t("quran.share.sizeStory") },
    { value: ShareSize.WIDE, label: t("quran.share.sizeWide") },
  ];
  const markChoices: Choice<ShareMarkType>[] = [
    { value: ShareMark.NAME, label: t("quran.share.markName") },
    { value: ShareMark.LOGO, label: t("quran.share.markLogo") },
    { value: ShareMark.HIDDEN, label: t("quran.share.markHidden") },
  ];

  // The Mushaf card has no name line: its mark is the logo or nothing.
  const mushafMarkChoices = markChoices.filter((m) => m.value !== ShareMark.NAME);
  const mushafMark = mark === ShareMark.HIDDEN ? ShareMark.HIDDEN : ShareMark.LOGO;

  // One look for the paper chips: outline, filled when chosen.
  const choiceRow = <T extends string>(
    choices: Choice<T>[],
    value: T,
    onChoose: (next: T) => void
  ) => (
    <XStack gap="$2" flexWrap="wrap" justifyContent="center">
      {choices.map(({ value: option, label, icon: Icon }) => {
        const on = option === value;
        const fg = on ? c.background : ink;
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
        <Text fontSize={13} color={c.pageNumberColor}>
          {trailing}
        </Text>
      ) : null}
    </XStack>
  );

  const reference = t(
    "quran.share.reference",
    shareReferenceParams({ surahName, surah, ayah, arabicScript })
  );
  const shareLabel =
    asText && cardCount > 1
      ? t("quran.share.shareImageOf", {
          n: formatNumberToLocale(String(shownIndex + 1)),
          total: formatNumberToLocale(String(cardCount)),
        })
      : t("quran.share.button");

  return (
    <ReaderBottomSheet
      onClose={onClose}
      quranTheme={quranTheme}
      name="share-image"
      size={ReaderSheetSize.TALL}>
      <BottomSheetScrollView
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingBottom: Math.max(insets.bottom, 16) + 8 }}
        showsVerticalScrollIndicator={false}>
        <YStack gap="$4" alignItems="center">
          <Text fontSize={15} fontWeight="700" color={c.headerColor}>
            {t("quran.share.title")}
          </Text>

          {/* Live preview = the capture target (RN View: view-shot needs
              collapsable=false on Android) */}
          {asText ? (
            <View
              accessible
              accessibilityRole="image"
              accessibilityLabel={t("a11y.join", { first: reference, second: text })}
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
                  <VerseShareCard
                    look={look}
                    size={size}
                    mark={mark}
                    text={card.text}
                    fontSize={fit.fontSize}
                    lines={card.lines}
                    reference={reference}
                    tagline={t("quran.share.tagline")}
                    counter={
                      cardCount > 1 ? shareCounter(shownIndex, cardCount, arabicScript) : null
                    }
                    arabicScript={arabicScript}
                    width={canvasPt.width}
                  />
                </View>
              </View>
            </View>
          ) : (
            <View ref={cardRef} collapsable={false} style={{ backgroundColor: c.background }}>
              <AyahShareCard
                version={version}
                page={page}
                surah={surah}
                ayah={ayah}
                quranTheme={quranTheme}
                includeLogo={mark !== ShareMark.HIDDEN}
                text={text}
                surahName={surahName}
                ayahRef={ayahRef}
                width={Math.min(room - 64, 360)}
              />
            </View>
          )}

          {imageAvailable ? choiceRow(styleChoices, style, setShareStyle) : null}

          {asText ? (
            <YStack alignSelf="stretch" gap="$2">
              {sectionLabel(t("quran.share.background"), t(`quran.share.look.${look}`))}
              <ScrollView horizontal showsHorizontalScrollIndicator={false}>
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

          {asText ? (
            <YStack alignSelf="stretch" gap="$2">
              {sectionLabel(t("quran.share.size"))}
              {choiceRow(sizeChoices, size, changeSize)}
            </YStack>
          ) : null}

          <YStack alignSelf="stretch" gap="$2">
            {sectionLabel(t("quran.share.mark"))}
            {asText
              ? choiceRow(markChoices, mark, changeMark)
              : choiceRow(mushafMarkChoices, mushafMark, changeMark)}
            {asText ? (
              <Text fontSize={13} color={c.pageNumberColor} textAlign="center">
                {t("quran.share.markHint")}
              </Text>
            ) : null}
          </YStack>

          {asText && cardCount > 1 ? (
            <Text fontSize={13} color={ink} textAlign="center">
              {t("quran.share.splitText", { count: cardCount })}
            </Text>
          ) : null}

          {/* Share */}
          <XStack
            onPress={busy ? undefined : onShare}
            pressStyle={{ opacity: 0.85 }}
            accessible
            accessibilityRole="button"
            accessibilityLabel={shareLabel}
            accessibilityState={{ disabled: busy }}
            alignSelf="stretch"
            alignItems="center"
            justifyContent="center"
            gap="$2"
            minHeight={50}
            borderRadius={14}
            opacity={busy ? 0.6 : 1}
            backgroundColor={c.frameColor}>
            <Share2 size={18} color={c.background} />
            <Text fontSize={15} fontWeight="700" color={c.background}>
              {busy ? t("quran.share.sharing") : shareLabel}
            </Text>
          </XStack>
        </YStack>
      </BottomSheetScrollView>
    </ReaderBottomSheet>
  );
};

export default ShareImageSheet;
