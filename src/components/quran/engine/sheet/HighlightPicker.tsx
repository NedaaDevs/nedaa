import { Highlighter } from "lucide-react-native";
import { useState } from "react";
import { useTranslation } from "react-i18next";

import Chip from "@/components/quran/sheets/Chip";
import { HStack } from "@/components/ui/hstack";
import { Icon } from "@/components/ui/icon";
import { Pressable } from "@/components/ui/pressable";
import { touchShare } from "@/components/ui/pressable/touchPad";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { HIGHLIGHT_COLORS, HIGHLIGHT_COLOR_ORDER, quranBodyInk } from "@/constants/Quran";
import type { HighlightColor, QuranThemeType } from "@/enums/quran";
import { useHighlightStore } from "@/stores/quranHighlights";
import { usedHighlightColours, visibleHighlightColours } from "@/utils/engineHighlights";
import { formatNumberToLocale } from "@/utils/number";

export const HIGHLIGHT_PICKER = { LINE: "highlight-line", ROW: "highlight-row" } as const;

type Props = {
  // This ayah's colour, if it has one.
  selected: HighlightColor | null;
  quranTheme: QuranThemeType;
  // False until quran.db gives the page a highlight is stored with.
  ready: boolean;
  onPick: (color: HighlightColor) => void;
};

// The highlight row: four colours, any other in use, and the rest behind "+N".
const HighlightPicker = ({ selected, quranTheme, ready, onPick }: Props) => {
  const { t } = useTranslation();
  const highlights = useHighlightStore((s) => s.highlights);
  const labels = useHighlightStore((s) => s.labels);
  const [all, setAll] = useState(false);
  const used = usedHighlightColours(highlights);
  const visible = visibleHighlightColours(used);
  const shown = all ? HIGHLIGHT_COLOR_ORDER : visible.shown;
  const more = !all && visible.more > 0;
  // The row may take the whole line; its boxes share it and never overlap.
  const [line, setLine] = useState<number | null>(null);
  const box = touchShare(line, shown.length + (more ? 1 : 0));

  return (
    <VStack gap="$1">
      <HStack
        testID={HIGHLIGHT_PICKER.LINE}
        alignItems="center"
        gap="$2"
        flexWrap="wrap"
        onLayout={(e) => setLine(e.nativeEvent.layout.width)}>
        <HStack alignItems="center" gap="$2" flex={1} minWidth="$24">
          <Icon as={Highlighter} size="md" color="$accent" />
          <Text size="md" color="$fg">
            {t("quran.highlight.title")}
          </Text>
        </HStack>
        <HStack
          testID={HIGHLIGHT_PICKER.ROW}
          alignItems="center"
          // As tall as the touch boxes, which iOS clips at this frame.
          minHeight="$target"
          // Hidden from touch and speech until a pick can be stored.
          pointerEvents={ready ? "auto" : "none"}
          opacity={ready ? 1 : 0.4}
          accessibilityElementsHidden={!ready}
          importantForAccessibility={ready ? "auto" : "no-hide-descendants"}>
          {shown.map((color) => (
            <Chip
              key={color}
              color={HIGHLIGHT_COLORS[color].solid}
              on={color === selected}
              ink={quranBodyInk(quranTheme)}
              label={labels[color] ?? t(`quran.highlight.color.${color}`)}
              onPress={() => onPick(color)}
              target={box}
            />
          ))}
          {more ? (
            <Pressable
              onPress={() => setAll(true)}
              accessibilityRole="button"
              accessibilityLabel={t("quran.ayahSheet.moreColours", { count: visible.more })}
              width={box}
              height="$target"
              alignItems="center"
              justifyContent="center">
              <Text size="xs" color="$muted">
                {`+${formatNumberToLocale(String(visible.more))}`}
              </Text>
            </Pressable>
          ) : null}
        </HStack>
      </HStack>
      {selected !== null && ready ? (
        <Text size="xs" color="$muted">
          {t("quran.ayahSheet.removeHighlightHint")}
        </Text>
      ) : null}
    </VStack>
  );
};

export default HighlightPicker;
