import { memo, useCallback, useLayoutEffect, useRef } from "react";
import type { LayoutChangeEvent } from "react-native";
import { useTranslation } from "react-i18next";
import { Check } from "lucide-react-native";

import { Box } from "@/components/ui/box";
import { Icon } from "@/components/ui/icon";
import { Pressable } from "@/components/ui/pressable";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { useCountText, useRatioText } from "@/hooks/useRatioText";
import { useDhikrText } from "@/hooks/useDhikrText";
import { DHIKR_TEXT } from "@/constants/AthkarSession";
import { textIndexAt, type Counts, type SessionItem } from "@/utils/athkarSession";
import { keyText, rawText, type DhikrText } from "@/utils/athkarText";

/** Test ids for the parts a test reaches. */
export const SESSION_LIST_PART = { ROW: "session-list-row", CHECK: "session-list-check" } as const;

export const SESSION_LIST_ROW_MIN_HEIGHT = 56;
/** Rows left in view above the current one when the list opens. */
export const SESSION_LIST_LEAD_ROWS = 2;
const NUMBER_MIN_WIDTH = 22;
const END_MIN_WIDTH = 24;
const CHECK_SIZE = 18;
/** Twice the text size: Arabic marks clear the line box. */
const TEXT_LINE_HEIGHT = 32;

type RowProps = {
  kind: DhikrText["kind"];
  words: string;
  translation?: string | null;
  target: number;
  count: number;
  /** The row's index in the session, from 0. */
  index: number;
  current: boolean;
  /** Absent in a list read only. */
  onJump?: (index: number) => void;
  onCurrentLayout?: (event: LayoutChangeEvent) => void;
  onRowLayout?: (index: number, y: number) => void;
};

// Memoised with stable props, so a count beside the reader redraws its own row only.
const Row = memo((props: RowProps) => {
  const {
    kind,
    words,
    translation,
    target,
    count,
    index,
    current,
    onJump,
    onCurrentLayout,
    onRowLayout,
  } = props;
  const { t } = useTranslation();
  const { line } = useDhikrText();
  const countText = useCountText();
  const ratioText = useRatioText();
  const done = count >= target;
  const text = line(kind === DHIKR_TEXT.KEY ? keyText(words) : rawText(words, translation));
  const tag = t("athkar.session.current");
  const ratio = ratioText(count, target);
  // Spoken as words; a reader says the slash of the drawn ratio as a symbol.
  const counted = t("a11y.athkar.cardProgress", {
    current: countText(count),
    total: countText(target),
  });
  const spoken = [text, current ? tag : null, done ? t("a11y.athkar.cardComplete") : counted]
    .filter((part) => part !== null)
    .reduce((first, second) => t("a11y.join", { first, second }));

  const frame = {
    testID: SESSION_LIST_PART.ROW,
    flexDirection: "row",
    alignItems: "center",
    gap: "$3",
    minHeight: SESSION_LIST_ROW_MIN_HEIGHT,
    paddingVertical: "$1",
    paddingHorizontal: "$3",
    borderRadius: "$control",
    backgroundColor: current ? "$accentTint" : "transparent",
    accessibilityLabel: spoken,
    onLayout: onRowLayout
      ? ({ nativeEvent }: LayoutChangeEvent) => onRowLayout(index, nativeEvent.layout.y)
      : onCurrentLayout,
  } as const;
  const content = (
    <>
      <Box minWidth={NUMBER_MIN_WIDTH} alignItems="center">
        {/* The box holds two digits on one line: no end room inside it, and it grows with the text size. */}
        <Text
          size="md"
          fontWeight={current ? "600" : "500"}
          color={current ? "$fg" : "$muted"}
          numeric
          glyph
          numberOfLines={1}>
          {countText(index + 1)}
        </Text>
      </Box>
      <VStack flex={1} minWidth={0}>
        <Text
          size="lg"
          fontWeight={current ? "600" : "500"}
          lineHeight={TEXT_LINE_HEIGHT}
          color={done ? "$muted" : "$fg"}
          isTruncated>
          {text}
        </Text>
        {current ? (
          <Text size="helper" fontWeight="500" color="$muted" paddingBottom="$1">
            {tag}
          </Text>
        ) : null}
      </VStack>
      <Box minWidth={END_MIN_WIDTH} alignItems="center">
        {done ? (
          <Box testID={SESSION_LIST_PART.CHECK}>
            <Icon as={Check} size={CHECK_SIZE} color="$muted" />
          </Box>
        ) : (
          <Text size="helper" fontWeight="500" color="$muted" numeric>
            {ratio}
          </Text>
        )}
      </Box>
    </>
  );

  // A row read only is one spoken item, not a button.
  if (!onJump) {
    return (
      <Box {...frame} accessible>
        {content}
      </Box>
    );
  }
  return (
    <Pressable
      {...frame}
      pressStyle={{ opacity: 1, backgroundColor: "$pressed" }}
      accessibilityState={{ selected: current }}
      onPress={() => onJump(index)}>
      {content}
    </Pressable>
  );
});
Row.displayName = "SessionListRow";

export type SessionListProps = {
  items: readonly SessionItem[];
  counts: Counts;
  /** The current dhikr; null for a finished session. */
  index: number | null;
  /** Absent for a list read only, such as a finished session's. */
  onJump?: (index: number) => void;
  /** The current row's place within the list. */
  onCurrentLayout?: (event: LayoutChangeEvent) => void;
  onRowLayout?: (index: number, y: number) => void;
};

/** The session's name over its list, in the sheet and in the pane. */
export const SessionListTitle = ({ title }: { title: string }) => (
  <Text size="lg" bold typography="title" color="$fg">
    {title}
  </Text>
);

/** The session's dhikr in order. */
export const SessionList = ({
  items,
  counts,
  index,
  onJump,
  onCurrentLayout,
  onRowLayout,
}: SessionListProps) => {
  const actions = useRef({ onJump, onRowLayout });
  useLayoutEffect(() => {
    actions.current = { onJump, onRowLayout };
  }, [onJump, onRowLayout]);
  const jump = useCallback((i: number) => actions.current.onJump?.(i), []);
  const measure = useCallback((i: number, y: number) => actions.current.onRowLayout?.(i, y), []);
  return (
    <VStack>
      {items.map((item, i) => {
        const count = counts[item.id] ?? 0;
        const text = item.texts[textIndexAt(item, count)];
        return (
          <Row
            key={item.id}
            kind={text.kind}
            words={text.kind === DHIKR_TEXT.KEY ? text.key : text.arabic}
            translation={text.kind === DHIKR_TEXT.RAW ? text.translation : undefined}
            target={item.target}
            count={count}
            index={i}
            current={i === index}
            onJump={onJump ? jump : undefined}
            onCurrentLayout={i === index ? onCurrentLayout : undefined}
            onRowLayout={onRowLayout ? measure : undefined}
          />
        );
      })}
    </VStack>
  );
};
