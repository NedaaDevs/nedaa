import { Image, Platform, View, type ViewStyle } from "react-native";
import Svg, { Text as SvgText } from "react-native-svg";
import { YStack } from "tamagui";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";

import { Text } from "@/components/ui/text";
import { MushafVersion, OrnamentAsset, OrnamentCategory, QuranThemeType } from "@/enums/quran";
import {
  HIZB_MAX_DROP,
  PAGE_NUMBER_PART,
  BUNDLED_ORNAMENT_META,
  ORNAMENT_INKS,
  QURAN_FONT_FAMILY,
  QURAN_THEME_COLORS,
  quranBodyInk,
  toHafsDigits,
} from "@/constants/Quran";
import { usePageHolderArt } from "@/hooks/usePageHolderArt";
import { ornamentThemeSlot, resolveOrnamentImage } from "@/utils/quranOrnaments";
import HizbPageMarker from "@/components/quran/HizbPageMarker";
import { PageSide } from "@/enums/quranReader";

interface PageNumberProps {
  page: number;
  quranTheme: QuranThemeType;
  version: MushafVersion;
  // Rub (hizb quarter) starting on this page — adds the hizb plaque beside the
  // page number. Null/absent = page number alone.
  rub?: number | null;
  side?: PageSide;
  // The page's outer side: the hizb sign takes it, else the number does.
  outer?: typeof PageSide.LEFT | typeof PageSide.RIGHT;
  // The place is not known yet: the number stays hidden, so it never jumps.
  holds?: boolean;
  // Free space under the page's lowest ink, in points — the room the plaque may
  // rise into. Null when the page hasn't measured or carries no glyph data.
  clearance?: number | null;
  // Drawn inside another surface, such as the Hide ayahs pill: no footer room.
  bare?: boolean;
  bottomInset?: number;
  // Room kept above the inset for the plaque's lower part. Without it, the
  // plaque hangs into the inset.
  plaqueBand?: number;
}

// Height of the footer cartouche; the digits sit centered inside its open panel.
const HOLDER_HEIGHT = 24;
const FOOTER_PAD_TOP = 8;
const DIGIT_FONT_SIZE = 17;
// The hizb plaque rises above the page number by the footer band plus the space
// the page leaves under its last line, less this gap that keeps the crown off
// the script. Clamped so the label stays readable and never outgrows the footer.
const HIZB_INK_GAP = 6;
const HIZB_TOP_MIN = 30;
const HIZB_TOP_MAX = 52;
// Used until a page reports its clearance; clears even the deepest last lines.
const HIZB_TOP_FALLBACK = 38;
// A plaque that hangs into the bottom inset steps in from the edge as far as it
// hangs, so the display's rounded corner never clips it.
const HIZB_EDGE_INSET = 20;

// Soft wash inside the holder's inner panel (fractions of the holder box).
const FILL_ALPHA = "1F"; // ~12%
const HOLDER_FILL = { w: 0.62, h: 0.6 };

// Final optical trim per platform, applied on top of the SVG centering below.
// Positive y moves the digits down, positive x toward the right.
const DIGIT_NUDGE = Platform.select({
  ios: { x: 0, y: 0 },
  android: { x: 0, y: 0 },
  default: { x: 0, y: 0 },
}) as { x: number; y: number };

// Page number over the page-holder cartouche. The digits are SVG text so both
// axes center deterministically across platforms: textAnchor centers by glyph
// advance, alignmentBaseline centers on the font's central baseline — RN Text
// boxes disagree between iOS and Android for this font's tall metrics. Bare
// digits when no holder art resolves. Bottom padding clears the home-indicator /
// swipe-to-close strip.
const PageNumber = ({
  page,
  quranTheme,
  version,
  rub,
  side,
  outer,
  holds = false,
  clearance,
  bare = false,
  bottomInset,
  plaqueBand = 0,
}: PageNumberProps) => {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const footRoom = bottomInset ?? insets.bottom;
  const themeColors = QURAN_THEME_COLORS[quranTheme];

  const { styleId: holderStyle, meta: holderMeta } = usePageHolderArt(version);
  const holderAssetMeta = holderMeta.assets[OrnamentAsset.CARTOUCHE];
  const hizbAssetMeta =
    holderMeta.assets[OrnamentAsset.HIZB] ??
    BUNDLED_ORNAMENT_META[OrnamentCategory.PAGE_HOLDER].assets[OrnamentAsset.HIZB];
  const holderPresent = holderAssetMeta !== undefined;
  const holderWidth = HOLDER_HEIGHT * (holderAssetMeta?.aspect ?? 3.24);
  const source = resolveOrnamentImage(
    OrnamentCategory.PAGE_HOLDER,
    OrnamentAsset.CARTOUCHE,
    quranTheme,
    version,
    holderStyle
  );
  // Wash fill matches the holder's pre-tinted gold ink.
  const inkColor = ORNAMENT_INKS[ornamentThemeSlot(quranTheme)];
  // Digits read as body ink (black/white), not the ornament gold.
  const textColor = quranBodyInk(quranTheme);
  // The plaque takes the page's outer side; without `outer`, a spread leaf's
  // own side, and a single page the right.
  const hizbEdge =
    outer ?? (side === PageSide.LEFT || side === PageSide.RIGHT ? side : PageSide.RIGHT);
  const hizbHang = plaqueBand > 0 ? 0 : Math.min(footRoom, HIZB_MAX_DROP);
  const hizbDrop = plaqueBand + hizbHang;
  const hizbInset = HIZB_EDGE_INSET + hizbHang;
  // With no sign the number takes the outer side, as far in as the sign sits.
  const numberAtEdge = outer !== undefined && rub == null;
  const edgePlace: ViewStyle | null = !numberAtEdge
    ? null
    : outer === PageSide.RIGHT
      ? { alignSelf: "flex-end", marginRight: hizbInset }
      : { alignSelf: "flex-start", marginLeft: hizbInset };
  const numberPlace: ViewStyle = { ...edgePlace, ...(holds && { opacity: 0 }) };
  const hizbTop =
    clearance == null
      ? HIZB_TOP_FALLBACK
      : Math.min(
          HIZB_TOP_MAX,
          Math.max(HIZB_TOP_MIN, FOOTER_PAD_TOP + HOLDER_HEIGHT + clearance - HIZB_INK_GAP)
        );
  const hizbPanelCenter = ((hizbAssetMeta?.panel?.t ?? 0) + (hizbAssetMeta?.panel?.b ?? 1)) / 2;
  // On hizb pages, align the cartouche with the plaque's usable inner panel,
  // while keeping the downward shift inside the plaque's own drop.
  const pageNumberDrop =
    rub == null
      ? 0
      : Math.min(
          hizbDrop,
          Math.max(0, HOLDER_HEIGHT / 2 + hizbDrop - (hizbTop + hizbDrop) * (1 - hizbPanelCenter))
        );

  return (
    <YStack
      alignItems="center"
      paddingTop={bare ? 0 : FOOTER_PAD_TOP}
      // direction ltr pins the plaque's physical side under RTL locales, where
      // RN otherwise resolves left/right against the writing direction.
      style={{ paddingBottom: bare ? 0 : footRoom + plaqueBand, direction: "ltr" }}>
      {rub != null ? (
        <View
          testID={PAGE_NUMBER_PART.PLAQUE}
          pointerEvents="none"
          style={{
            position: "absolute",
            bottom: footRoom - hizbHang,
            ...(hizbEdge === PageSide.RIGHT ? { right: hizbInset } : { left: hizbInset }),
          }}>
          <HizbPageMarker
            rub={rub}
            height={hizbTop + hizbDrop}
            version={version}
            quranTheme={quranTheme}
          />
        </View>
      ) : null}
      {holderPresent ? (
        <View
          testID={PAGE_NUMBER_PART.HOLDER}
          style={{
            width: holderWidth,
            height: HOLDER_HEIGHT,
            transform: [{ translateY: pageNumberDrop }],
            ...numberPlace,
          }}
          accessibilityLabel={t("a11y.quran.page", { page })}>
          <View
            pointerEvents="none"
            style={{
              position: "absolute",
              alignSelf: "center",
              top: (HOLDER_HEIGHT * (1 - HOLDER_FILL.h)) / 2,
              width: holderWidth * HOLDER_FILL.w,
              height: HOLDER_HEIGHT * HOLDER_FILL.h,
              borderRadius: (HOLDER_HEIGHT * HOLDER_FILL.h) / 2,
              backgroundColor: `${inkColor}${FILL_ALPHA}`,
            }}
          />
          <Image
            testID={PAGE_NUMBER_PART.CARTOUCHE}
            source={source}
            style={{ position: "absolute", width: holderWidth, height: HOLDER_HEIGHT }}
            resizeMode="contain"
            fadeDuration={0}
          />
          <Svg width={holderWidth} height={HOLDER_HEIGHT}>
            <SvgText
              // x/y place the text in the SVG's own coordinates. The deprecation
              // belongs to the transform shorthands of the same name, which
              // TextProps inherits from TransformProps.
              // eslint-disable-next-line @typescript-eslint/no-deprecated
              x={holderWidth / 2 + DIGIT_NUDGE.x}
              // eslint-disable-next-line @typescript-eslint/no-deprecated
              y={HOLDER_HEIGHT / 2 + DIGIT_NUDGE.y}
              fontFamily={QURAN_FONT_FAMILY}
              fontSize={DIGIT_FONT_SIZE}
              fill={textColor}
              textAnchor="middle"
              alignmentBaseline="central">
              {toHafsDigits(page)}
            </SvgText>
          </Svg>
        </View>
      ) : (
        <Text
          style={{
            color: themeColors.frameColor,
            fontFamily: QURAN_FONT_FAMILY,
            writingDirection: "rtl",
            fontSize: 19,
            transform: [{ translateY: pageNumberDrop }],
            ...numberPlace,
          }}
          accessibilityLabel={t("a11y.quran.page", { page })}>
          {toHafsDigits(page)}
        </Text>
      )}
    </YStack>
  );
};

export default PageNumber;
