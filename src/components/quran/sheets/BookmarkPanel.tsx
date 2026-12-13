import { Pressable } from "react-native";
import { XStack, YStack } from "tamagui";
import { useTranslation } from "react-i18next";

import { Text } from "@/components/ui/text";
import RibbonGlyph from "@/components/quran/RibbonGlyph";
import {
  BOOKMARK_COLORS,
  BOOKMARK_COLOR_ORDER,
  QURAN_THEME_COLORS,
  bookmarkTint,
} from "@/constants/Quran";
import { BookmarkColor, QuranThemeType } from "@/enums/quran";
import { useBookmarkStore } from "@/stores/quranBookmarks";
import { localizedSurahName } from "@/utils/surahName";
import { formatNumberToLocale } from "@/utils/number";

export type Paper = (typeof QURAN_THEME_COLORS)[QuranThemeType];

// ── Bookmark panel: 4 ribbon slots + graceful move-confirm ──
const BookmarkPanel = ({
  chrome,
  quranTheme,
  ink,
  bookmarks,
  target,
  confirm,
  onPick,
  onConfirmMove,
  onCancelMove,
}: {
  chrome: Paper;
  quranTheme: QuranThemeType;
  ink: `#${string}`;
  bookmarks: { surah: number; ayah: number; page: number; color: BookmarkColor }[];
  target: { surah: number; ayah: number };
  confirm: BookmarkColor | null;
  onPick: (color: BookmarkColor) => void;
  onConfirmMove: () => void;
  onCancelMove: () => void;
}) => {
  const { t } = useTranslation();
  const locOf = (color: BookmarkColor) => bookmarks.find((b) => b.color === color);
  // A free ribbon speaks its own name, else its colour's, then that it is free.
  const names = useBookmarkStore((s) => s.labels);
  const nameOf = (color: BookmarkColor) => names[color] ?? t(`quran.bookmark.color.${color}`);
  const confirmAt = confirm ? locOf(confirm) : undefined;
  return (
    <YStack>
      <XStack justifyContent="space-between">
        {BOOKMARK_COLOR_ORDER.map((color) => {
          const at = locOf(color);
          const free = !at;
          const here = !!at && at.surah === target.surah && at.ayah === target.ayah;
          return (
            <YStack key={color} flex={1} alignItems="center" gap="$2">
              <Pressable
                onPress={() => onPick(color)}
                hitSlop={6}
                accessibilityRole="button"
                accessibilityState={{ selected: here }}
                accessibilityLabel={
                  free
                    ? nameOf(color)
                    : t("quran.bookmark.ribbonAt", {
                        surah: localizedSurahName(at.surah),
                        ayah: formatNumberToLocale(String(at.ayah)),
                      })
                }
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

      {confirm && confirmAt ? (
        <YStack
          marginTop="$3.5"
          borderColor={BOOKMARK_COLORS[confirm].solid}
          borderWidth={1}
          borderRadius={14}
          padding="$3"
          style={{ backgroundColor: bookmarkTint(confirm, quranTheme) }}>
          <Text fontSize={12.5} fontWeight="600" color={ink} marginBottom="$3" lineHeight={18}>
            {t("quran.bookmark.moveConfirm", {
              surah: localizedSurahName(confirmAt.surah),
              ayah: formatNumberToLocale(String(confirmAt.ayah)),
            })}
          </Text>
          <XStack gap="$2.5">
            <Pressable
              onPress={onConfirmMove}
              accessibilityRole="button"
              accessibilityLabel={t("quran.bookmark.moveHere")}
              style={{ flex: 1 }}>
              <YStack
                backgroundColor={BOOKMARK_COLORS[confirm].solid}
                borderRadius={11}
                minHeight="$target"
                alignItems="center"
                justifyContent="center">
                <Text fontSize={13.5} fontWeight="700" color="$white1">
                  {t("quran.bookmark.moveHere")}
                </Text>
              </YStack>
            </Pressable>
            <Pressable
              onPress={onCancelMove}
              accessibilityRole="button"
              accessibilityLabel={t("common.cancel")}
              style={{ minHeight: 44, justifyContent: "center", paddingHorizontal: 18 }}>
              <Text fontSize={13.5} fontWeight="600" color={chrome.pageNumberColor}>
                {t("common.cancel")}
              </Text>
            </Pressable>
          </XStack>
        </YStack>
      ) : null}
    </YStack>
  );
};

export default BookmarkPanel;
