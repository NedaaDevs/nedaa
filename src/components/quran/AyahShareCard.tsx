import { Image, Text as RNText } from "react-native";
import { YStack } from "tamagui";
import { useTranslation } from "react-i18next";

import { Text } from "@/components/ui/text";
import { MushafVersion, QuranThemeType } from "@/enums/quran";
import { QURAN_THEME_COLORS, QURAN_TEXT_FONT, isDarkPaper } from "@/constants/Quran";
import { metadataFontFamily } from "@/utils/surahName";
import AyahImage from "@/components/quran/AyahImage";

// Theme-aware logomark: gold on dark paper, teal on light — both transparent.
const LOGO = {
  light: require("../../../assets/images/ios-light.png"),
  dark: require("../../../assets/images/ios-dark.png"),
};

interface AyahShareCardProps {
  version: MushafVersion;
  page: number;
  surah: number;
  ayah: number;
  quranTheme: QuranThemeType;
  includeLogo: boolean;
  text: string;
  surahName: string;
  ayahRef: string;
  width: number;
}

const PADDING = 26;

// The Mushaf share card: the verse as its edition's own lines on the reader's
// paper, with the reference and an optional Nedaa logo. Hafs text stands in
// while the edition image can't render. The verse and reference use raw RN
// Text: the Quran and metadata faces are font families, not Tamagui tokens.
const AyahShareCard = ({
  version,
  page,
  surah,
  ayah,
  quranTheme,
  includeLogo,
  text,
  surahName,
  ayahRef,
  width,
}: AyahShareCardProps) => {
  const { t } = useTranslation();
  const c = QURAN_THEME_COLORS[quranTheme];
  const ink = c.textTint ?? c.headerColor;
  const dark = isDarkPaper(quranTheme);

  const verseText = (
    <RNText
      style={{
        fontSize: 26,
        lineHeight: 52,
        textAlign: "center",
        writingDirection: "rtl",
        fontFamily: QURAN_TEXT_FONT,
        color: ink,
      }}>
      {text}
    </RNText>
  );

  return (
    <YStack
      width={width}
      backgroundColor={c.innerBackground}
      borderRadius={20}
      borderWidth={1}
      borderColor={c.frameColor}
      paddingHorizontal={PADDING}
      paddingVertical={PADDING + 6}
      alignItems="center"
      gap={18}>
      {/* Surah · ayah reference (metadata face → raw RN Text) */}
      <RNText style={{ fontSize: 15, fontWeight: "700", color: c.frameColor }}>
        <RNText style={{ fontFamily: metadataFontFamily() }}>{surahName}</RNText>
        {`  ·  ${ayahRef}`}
      </RNText>

      {/* The verse */}
      <AyahImage
        version={version}
        page={page}
        surah={surah}
        ayah={ayah}
        quranTheme={quranTheme}
        maxWidth={width - PADDING * 2}
        fallback={verseText}
      />

      {/* Optional watermark: a restrained footer — hairline rule, small logomark,
          and a muted uppercase attribution line (the "some text" carried on the
          image when branding is on). */}
      {includeLogo && (
        <YStack alignItems="center" gap={8} marginTop={6}>
          <YStack width={36} height={1} backgroundColor={c.frameColor} opacity={0.3} />
          <YStack alignItems="center" gap={5}>
            <Image
              source={dark ? LOGO.dark : LOGO.light}
              style={{ width: 24, height: 24 }}
              resizeMode="contain"
            />
            <Text
              fontSize={9}
              fontWeight="700"
              letterSpacing={1.2}
              color={c.pageNumberColor}
              style={{ textTransform: "uppercase" }}>
              {t("quran.share.tagline")}
            </Text>
          </YStack>
        </YStack>
      )}
    </YStack>
  );
};

export default AyahShareCard;
