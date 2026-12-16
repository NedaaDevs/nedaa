import { Pressable } from "react-native";
import { XStack, YStack } from "tamagui";
import { useTranslation } from "react-i18next";

import { Text } from "@/components/ui/text";
import RibbonGlyph from "@/components/quran/RibbonGlyph";
import { BOOKMARK_COLORS, BOOKMARK_COLOR_ORDER, QURAN_THEME_COLORS } from "@/constants/Quran";
import { BookmarkColor, QuranThemeType } from "@/enums/quran";
import { useRibbonName } from "@/hooks/useRibbonName";
import { RIBBON_PICK, ribbonPick, type RibbonPick } from "@/utils/ribbonPick";
import { localizedSurahName } from "@/utils/surahName";
import { formatNumberToLocale } from "@/utils/number";
import type { AyahRef } from "@/utils/mushafAddress";

export type Paper = (typeof QURAN_THEME_COLORS)[QuranThemeType];

// What a pick does to each ribbon, as its accessibility hint.
const PICK_HINT = {
  [RIBBON_PICK.SET]: "quran.bookmark.placeHint",
  [RIBBON_PICK.MOVE]: "quran.bookmark.moveHint",
  [RIBBON_PICK.REMOVE]: "quran.bookmark.removeHint",
} as const satisfies Record<RibbonPick, string>;

// ── Bookmark panel: 4 ribbon slots ──
const BookmarkPanel = ({
  ink,
  bookmarks,
  target,
  onPick,
}: {
  ink: `#${string}`;
  bookmarks: { surah: number; ayah: number; page: number; color: BookmarkColor }[];
  target: AyahRef;
  onPick: (color: BookmarkColor) => void;
}) => {
  const { t } = useTranslation();
  const locOf = (color: BookmarkColor) => bookmarks.find((b) => b.color === color);
  // A free ribbon speaks its own name, else its colour's, then that it is free.
  const { nameOf, nameInSentence } = useRibbonName();
  // A ribbon says what it is and where it lies; its hint, what a pick does.
  const labelOf = (color: BookmarkColor, at: AyahRef | undefined, here: boolean) => {
    if (!at) return nameOf(color);
    if (here) return t("quran.bookmark.ribbonHere", { name: nameInSentence(color) });
    return t("quran.bookmark.ribbonElsewhere", {
      name: nameInSentence(color),
      surah: localizedSurahName(at.surah),
      ayah: formatNumberToLocale(String(at.ayah)),
    });
  };
  return (
    <YStack>
      <XStack justifyContent="space-between">
        {BOOKMARK_COLOR_ORDER.map((color) => {
          const at = locOf(color);
          const free = !at;
          const pick = ribbonPick(bookmarks, color, target);
          const here = pick === RIBBON_PICK.REMOVE;
          return (
            <YStack key={color} flex={1} alignItems="center" gap="$2">
              <Pressable
                onPress={() => onPick(color)}
                hitSlop={6}
                accessibilityRole="button"
                accessibilityState={{ selected: here }}
                accessibilityLabel={labelOf(color, at, here)}
                accessibilityHint={t(PICK_HINT[pick])}
                accessibilityValue={free ? { text: t("quran.bookmark.freeRibbon") } : undefined}
                style={{ minHeight: 44, alignItems: "center", justifyContent: "center" }}>
                <YStack
                  padding="$1"
                  borderRadius={9}
                  borderWidth={here ? 1.5 : 0}
                  borderColor={ink}>
                  <RibbonGlyph size={32} color={BOOKMARK_COLORS[color].solid} outlined={free} />
                </YStack>
              </Pressable>
              {!free && (
                <Text fontSize={9.5} fontWeight="600" color={ink} textAlign="center">
                  {here
                    ? t("quran.bookmark.here")
                    : `${localizedSurahName(at.surah)} ${formatNumberToLocale(String(at.ayah))}`}
                </Text>
              )}
            </YStack>
          );
        })}
      </XStack>
    </YStack>
  );
};

export default BookmarkPanel;
