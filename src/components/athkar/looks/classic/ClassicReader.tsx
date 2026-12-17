import { useState, type ReactNode } from "react";
import { StyleSheet, useWindowDimensions, View } from "react-native";
import { useTranslation } from "react-i18next";
import Animated, { FadeInDown } from "react-native-reanimated";
import { Headphones } from "lucide-react-native";

import AthkarTextDisplay from "@/components/athkar/AthkarTextDisplay";
import { ClassicPosition } from "@/components/athkar/looks/classic/ClassicPosition";
import { CountRing } from "@/components/athkar/looks/classic/CountRing";
import type { AthkarLookProps } from "@/components/athkar/looks/types";
import { NextDhikr } from "@/components/athkar/session/NextDhikr";
import { ReaderColumn } from "@/components/athkar/session/ReaderColumn";
import { ReaderPage } from "@/components/athkar/session/ReaderPage";
import {
  CLASSIC_RING,
  classicRingFor,
  dhikrTextFloor,
  dhikrTextCap,
  type ClassicRoom,
} from "@/components/athkar/session/readerRoom";
import { Box } from "@/components/ui/box";
import { Button } from "@/components/ui/button";
import { EdgeFadeScrollView } from "@/components/ui/edge-fade-scroll";
import { HStack } from "@/components/ui/hstack";
import { Icon } from "@/components/ui/icon";
import { ListRow } from "@/components/ui/list-row";
import { SpokenStatus } from "@/components/ui/live-region";
import { Text } from "@/components/ui/text";
import { HighlightEdge, useElevationShadow } from "@/components/ui/material/edge";
import { Pressable } from "@/components/ui/pressable";
import { VStack } from "@/components/ui/vstack";
import { isChooserShortScreen } from "@/constants/AthkarLookChooser";
import { ELEVATION_LEVEL } from "@/constants/Elevation";
import { DURATION_MS } from "@/constants/Motion";
import { useAthkarReader } from "@/hooks/useAthkarReader";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { useTextScale } from "@/hooks/useTextScale";

/** Test ids for the reader's parts. */
export const CLASSIC_READER_PART = {
  HERO: "classic-reader-hero",
  TEXT_SCROLL: "classic-reader-text-scroll",
  NEXT: "classic-reader-next",
  FOCUS: "classic-reader-focus",
  POSITION: "classic-reader-position",
} as const;

/** The room inside the card, in the reader's column. */
const InCard = ({ children }: { children: ReactNode }) => (
  <ReaderColumn>
    <Box paddingHorizontal="$4">{children}</Box>
  </ReaderColumn>
);

/** The Classic look of a session in progress: one dhikr and its count. */
export const ClassicReader = ({
  session,
  onOpenList,
  onOpenFocus,
  onStartAudio,
  trying = false,
}: AthkarLookProps) => {
  const { t } = useTranslation();
  const reduceMotion = useReducedMotion();
  const lift = useElevationShadow(ELEVATION_LEVEL.E2);
  const reader = useAthkarReader(session);
  const scale = useTextScale();
  const floor = dhikrTextFloor(scale, trying);
  // Over a short screen's chooser, the ring takes the undo row's room.
  const short = isChooserShortScreen(useWindowDimensions().height);
  const keepsUndo = !trying || !short;
  // The page's heights as last laid out, with the ring drawn then.
  const [room, setRoom] = useState<ClassicRoom>({
    view: 0,
    content: 0,
    text: 0,
    ring: CLASSIC_RING.FULL,
  });
  const ring = classicRingFor(room, scale);
  const cap = dhikrTextCap(room, floor);
  const measured = (heights: Partial<ClassicRoom>) =>
    setRoom((last) => {
      const next = { ...last, ...heights, ring };
      const same = (Object.keys(next) as (keyof ClassicRoom)[]).every((k) => next[k] === last[k]);
      return same ? last : next;
    });
  if (!reader) return null;
  const { current, count, target } = reader;

  return (
    <ReaderPage
      shows={current.textId}
      onView={(view) => measured({ view })}
      onContent={(content) => measured({ content })}>
      <VStack>
        <VStack
          alignItems="center"
          justifyContent="space-between"
          marginTop="$3"
          paddingTop="$2"
          paddingBottom="$1">
          {/* The card is drawn behind, so the text scrolls from beside it too. */}
          <View pointerEvents="none" style={StyleSheet.absoluteFill}>
            <ReaderColumn flex={1}>
              <Box
                testID={CLASSIC_READER_PART.HERO}
                flex={1}
                borderRadius="$hero"
                backgroundColor="$raised"
                style={{ boxShadow: lift }}>
                <HighlightEdge owner={CLASSIC_READER_PART.HERO} radius="$hero" />
              </Box>
            </ReaderColumn>
          </View>
          <InCard>
            <HStack minHeight="$target" alignItems="center" gap="$2">
              <ClassicPosition
                testID={CLASSIC_READER_PART.POSITION}
                marks={session.marks}
                figures={reader.figures}
                fraction={reader.fraction}
                accessibilityLabel={reader.placeLine}
                accessibilityHint={t("a11y.athkar.sessionListHint")}
                onPress={onOpenList}
              />
              {trying || !onStartAudio ? null : (
                <Pressable
                  alignItems="center"
                  justifyContent="center"
                  marginEnd="$-2.5"
                  borderRadius="$pill"
                  pressStyle={{ backgroundColor: "$pressed" }}
                  accessibilityLabel={t("a11y.athkar.startAudioSession")}
                  onPress={onStartAudio}>
                  <Icon as={Headphones} size="lg" color="$muted" />
                </Pressable>
              )}
            </HStack>
          </InCard>

          {/* Keyed so each dhikr opens at the top of its text. */}
          <EdgeFadeScrollView
            key={current.textId}
            testID={CLASSIC_READER_PART.TEXT_SCROLL}
            style={[styles.scroll, { minHeight: floor, height: cap }]}
            contentContainerStyle={styles.scrollContent}
            showsVerticalScrollIndicator={false}
            nestedScrollEnabled
            onLayout={({ nativeEvent }) => measured({ text: nativeEvent.layout.height })}>
            <InCard>
              <Animated.View
                entering={reduceMotion ? undefined : FadeInDown.duration(DURATION_MS.GENTLE)}>
                <AthkarTextDisplay
                  text={current.text}
                  size="headline"
                  fontWeight="500"
                  color="$fg"
                />
              </Animated.View>
            </InCard>
          </EdgeFadeScrollView>

          <CountRing
            count={count}
            target={target}
            countText={reader.countText}
            targetText={reader.targetText}
            ofTarget={t("athkar.focus.ofTarget", { target: reader.targetText })}
            size={ring}
            valueText={reader.counted}
            disabled={current.audioOwnsCount}
            held={session.advancePending}
            hint={reader.hint}
            accessibilityLabel={t("a11y.athkar.addCount")}
            onPress={reader.add}
          />

          {keepsUndo ? (
            <InCard>
              <HStack minHeight="$target" alignItems="center" justifyContent="flex-end" gap="$2">
                {/* The ring is dimmed while the recitation counts; this says why. */}
                {current.audioOwnsCount ? (
                  <Text size="helper" fontWeight="500" color="$muted" flex={1}>
                    {reader.hint}
                  </Text>
                ) : null}
                <Button
                  intent="link"
                  marginEnd="$-2.5"
                  disabled={!session.canUndo}
                  onPress={reader.undo}>
                  <Button.Text>{t("athkar.session.undo")}</Button.Text>
                </Button>
              </HStack>
            </InCard>
          ) : null}
        </VStack>

        {trying ? null : (
          <ReaderColumn>
            <Box marginTop="$3">
              <ListRow
                testID={CLASSIC_READER_PART.FOCUS}
                title={t("athkar.session.focus.title")}
                status={t("athkar.session.focus.description")}
                wrapStatus
                onPress={onOpenFocus}
              />
            </Box>

            <NextDhikr
              testID={CLASSIC_READER_PART.NEXT}
              next={session.next}
              color="$mutedSky"
              minHeight="$8"
              marginTop="$1"
            />
          </ReaderColumn>
        )}

        <SpokenStatus message={reader.said} />
      </VStack>
    </ReaderPage>
  );
};

const styles = StyleSheet.create({
  scroll: { alignSelf: "stretch" },
  scrollContent: { flexGrow: 1, justifyContent: "center" },
});
