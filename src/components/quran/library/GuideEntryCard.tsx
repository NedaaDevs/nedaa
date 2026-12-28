import { Text as RNText } from "react-native";
import { View, XStack, YStack } from "tamagui";

import { Text } from "@/components/ui/text";
import { type GuideEntry } from "@/types/guide";
import { QURAN_TEXT_FONT } from "@/constants/Quran";
import { AppLocale } from "@/enums/app";

// Minimal colour set so the same card renders in the Library (app/chrome theme)
// and in the in-reader Guide sheet (reader/paper theme).
export type GuideCardColors = {
  text: `#${string}`;
  subtleText: `#${string}`;
  cardBg: `#${string}`;
  cardBorder: `#${string}`;
  // Card title colour; defaults to `text`. Reader sheets pass the theme accent
  // (headerColor) so titles match the section header instead of the verse ink.
  heading?: `#${string}`;
};

// Quran words that need not follow one another in the verse. Each stands apart,
// so a row of them never reads as a phrase.
const EntryWords = ({ words, color }: { words: string[]; color: string }) => (
  <View
    testID="guide-entry-words"
    accessible
    accessibilityRole="text"
    accessibilityLanguage={AppLocale.AR}
    accessibilityLabel={words.join("، ")}
    flexDirection="row"
    flexWrap="wrap"
    columnGap="$5"
    marginTop="$1"
    style={{ direction: "rtl" }}>
    {words.map((word) => (
      <RNText
        key={word}
        allowFontScaling={false}
        style={{
          fontSize: 21,
          lineHeight: 40,
          writingDirection: "rtl",
          color,
          fontFamily: QURAN_TEXT_FONT,
        }}>
        {word}
      </RNText>
    ))}
  </View>
);

// One guide entry as a card: a tajweed colour swatch or a waqf/sajda glyph, the
// localized title + body, and — for a dua — the Arabic + transliteration + meaning.
export const GuideEntryCard = ({
  entry,
  title,
  body,
  source,
  words,
  isArabic,
  isLatin,
  colors,
}: {
  entry: GuideEntry;
  title: string;
  body: string;
  source?: string;
  // The words of an ayah this entry applies to, in the font's spelling.
  words?: string[];
  isArabic: boolean;
  isLatin: boolean;
  colors: GuideCardColors;
}) => {
  const isDua = !!entry.arabic;
  return (
    <XStack
      gap="$3"
      padding="$3"
      borderRadius={12}
      borderWidth={1}
      borderColor={colors.cardBorder}
      backgroundColor={colors.cardBg}
      alignItems="flex-start">
      {entry.color ? (
        <View
          width={20}
          height={20}
          borderRadius={10}
          marginTop={2}
          style={{ backgroundColor: entry.color }}
        />
      ) : entry.symbol ? (
        <RNText
          allowFontScaling={false}
          style={{
            fontSize: 24,
            minWidth: 30,
            textAlign: "center",
            color: colors.text,
            fontFamily: QURAN_TEXT_FONT,
          }}>
          {entry.symbol}
        </RNText>
      ) : null}

      <YStack flex={1} gap="$1">
        <Text fontSize={15} fontWeight="700" color={colors.heading ?? colors.text}>
          {title}
        </Text>

        {isDua ? (
          <YStack gap="$1.5" marginTop="$1">
            <RNText
              allowFontScaling={false}
              style={{
                fontSize: 21,
                lineHeight: 40,
                textAlign: "center",
                writingDirection: "rtl",
                color: colors.text,
                fontFamily: QURAN_TEXT_FONT,
              }}>
              {entry.arabic}
            </RNText>
            {isLatin && entry.transliteration ? (
              <Text fontSize={12.5} fontStyle="italic" color={colors.subtleText}>
                {entry.transliteration}
              </Text>
            ) : null}
            {!isArabic ? (
              <Text fontSize={13} lineHeight={19} color={colors.subtleText}>
                {body}
              </Text>
            ) : null}
            {source ? (
              <Text fontSize={11} color={colors.subtleText}>
                {source}
              </Text>
            ) : null}
          </YStack>
        ) : (
          <Text fontSize={13} lineHeight={19} color={colors.subtleText}>
            {body}
          </Text>
        )}

        {words?.length ? <EntryWords words={words} color={colors.text} /> : null}
      </YStack>
    </XStack>
  );
};
