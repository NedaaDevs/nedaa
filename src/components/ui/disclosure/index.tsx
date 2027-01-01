import { useEffect, useState, type ReactNode } from "react";
import { StyleSheet, View, type LayoutChangeEvent } from "react-native";
import Animated, {
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from "react-native-reanimated";
import { useTranslation } from "react-i18next";
import { ChevronDown } from "lucide-react-native";

import { HStack } from "@/components/ui/hstack";
import { Icon } from "@/components/ui/icon";
import { Pressable } from "@/components/ui/pressable";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { useReducedMotion } from "@/hooks/useReducedMotion";

/** Test ids for the parts that move. */
export const DISCLOSURE_PART = {
  ROOT: "disclosure",
  HELD: "disclosure-held",
  BODY: "disclosure-body",
  CONTENT: "disclosure-content",
  CHEVRON: "disclosure-chevron",
} as const;

/** How long the body takes to open or close. */
export const DISCLOSURE = { ms: 220 } as const;

const TIMING = { duration: DISCLOSURE.ms, easing: Easing.out(Easing.cubic) };

type Props = {
  title: string;
  /** Starts open, e.g. so a changed value inside is never hidden. */
  defaultOpen?: boolean;
  /** Stands open while true, until the reader closes it; closed, it keeps its open height. */
  openWhile?: boolean;
  /** A secondary door: a muted summary and no rule, the gap separating it. */
  quiet?: boolean;
  /** Drawn on the closed row before the chevron, and said after the title. */
  summary?: { content: ReactNode; spoken: string };
  children: ReactNode;
};

/** A summary row that opens a body below it, the body growing to its height. */
export const Disclosure = ({
  title,
  defaultOpen = false,
  openWhile = false,
  quiet = false,
  summary,
  children,
}: Props) => {
  const { t } = useTranslation();
  const reduced = useReducedMotion();
  const [chosen, setChosen] = useState<boolean | undefined>(defaultOpen || undefined);
  const open = chosen ?? openWhile;
  const [height, setHeight] = useState(0);
  const progress = useSharedValue(open ? 1 : 0);

  useEffect(() => {
    const target = open ? 1 : 0;
    progress.set(reduced ? target : withTiming(target, TIMING));
  }, [open, reduced, progress]);

  const body = useAnimatedStyle(() => ({ height: progress.get() * height }));
  const chevron = useAnimatedStyle(() => ({
    transform: [{ rotate: `${progress.get() * 180}deg` }],
  }));

  return (
    <VStack
      testID={DISCLOSURE_PART.ROOT}
      borderBottomWidth={quiet ? undefined : 1}
      borderColor={quiet ? undefined : "$hairline"}>
      <Pressable
        onPress={() => setChosen(!open)}
        accessibilityLabel={
          summary ? t("a11y.join", { first: title, second: summary.spoken }) : title
        }
        accessibilityState={{ expanded: open }}
        flexDirection="row"
        alignItems="center"
        justifyContent="space-between"
        gap="$3">
        <Text size="md" typography="helper" fontWeight="600" color={quiet ? "$mutedSky" : "$fg"}>
          {title}
        </Text>
        <HStack alignItems="center" gap="$2" flexShrink={1}>
          {summary?.content}
          <Animated.View testID={DISCLOSURE_PART.CHEVRON} style={chevron}>
            <Icon
              as={ChevronDown}
              size={quiet ? "sm" : "lg"}
              color={quiet ? "$mutedSky" : "$muted"}
            />
          </Animated.View>
        </HStack>
      </Pressable>
      <View testID={DISCLOSURE_PART.HELD} style={openWhile && { minHeight: height }}>
        <Animated.View
          testID={DISCLOSURE_PART.BODY}
          style={[styles.body, body]}
          accessibilityElementsHidden={!open}
          importantForAccessibility={open ? "auto" : "no-hide-descendants"}>
          {/* Laid out apart from the body, so its height is known while closed. */}
          <View
            testID={DISCLOSURE_PART.CONTENT}
            style={styles.content}
            onLayout={({ nativeEvent }: LayoutChangeEvent) => setHeight(nativeEvent.layout.height)}>
            {children}
          </View>
        </Animated.View>
      </View>
    </VStack>
  );
};

const styles = StyleSheet.create({
  body: { overflow: "hidden" },
  content: { position: "absolute", top: 0, start: 0, end: 0 },
});
