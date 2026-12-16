import { StyleSheet } from "react-native";
import { useTranslation } from "react-i18next";
import Animated, { FadeInDown } from "react-native-reanimated";

import AthkarTextDisplay from "@/components/athkar/AthkarTextDisplay";
import { HorizonArc } from "@/components/athkar/looks/horizon/HorizonArc";
import type { AthkarLookProps } from "@/components/athkar/looks/types";
import { ReaderColumn } from "@/components/athkar/session/ReaderColumn";
import { ReaderCount } from "@/components/athkar/session/ReaderCount";
import { ReaderFoot } from "@/components/athkar/session/ReaderFoot";
import { ReaderPage } from "@/components/athkar/session/ReaderPage";
import { ReaderTap } from "@/components/athkar/session/ReaderTap";
import { SessionFigures } from "@/components/athkar/session/SessionFigures";
import { Box } from "@/components/ui/box";
import { EdgeFadeScrollView } from "@/components/ui/edge-fade-scroll";
import { SpokenStatus } from "@/components/ui/live-region";
import { Pressable } from "@/components/ui/pressable";
import { VStack } from "@/components/ui/vstack";
import { HORIZON_ARC, HORIZON_ARC_KIND, HORIZON_PRESS_SCALE } from "@/constants/AthkarHorizon";
import { DURATION_MS } from "@/constants/Motion";
import { useAthkarReader } from "@/hooks/useAthkarReader";
import { useDhikrTextFloor } from "@/hooks/useDhikrTextFloor";
import { useReaderRoom } from "@/hooks/useReaderRoom";
import { useReaderTextLabel } from "@/hooks/useReaderTextLabel";
import { useReducedMotion } from "@/hooks/useReducedMotion";

/** Test ids for the reader's parts. */
export const HORIZON_READER_PART = {
  TEXT: "horizon-reader-text",
  TEXT_TAP: "horizon-reader-text-tap",
  TEXT_SCROLL: "horizon-reader-text-scroll",
  POSITION: "horizon-reader-position",
  NEXT: "horizon-reader-next",
} as const;

const ARC = HORIZON_ARC[HORIZON_ARC_KIND.READER];

/** Horizon's reader: the dhikr on the open sky, its place on the sun's arc. */
export const HorizonReader = ({
  session,
  onOpenList,
  onOpenFocus,
  onStartAudio,
  trying = false,
}: AthkarLookProps) => {
  const { t } = useTranslation();
  const reduceMotion = useReducedMotion();
  const reader = useAthkarReader(session);
  const label = useReaderTextLabel(reader);
  const floor = useDhikrTextFloor(trying);
  const { cap, onView, onContent, onText } = useReaderRoom(floor);
  if (!reader) return null;
  const { current } = reader;
  const locked = current.audioOwnsCount;

  return (
    <ReaderPage shows={current.textId} onView={onView} onContent={onContent}>
      <VStack>
        <VStack marginTop="$3">
          <ReaderTap
            testID={HORIZON_READER_PART.TEXT}
            gestureTestID={HORIZON_READER_PART.TEXT_TAP}
            pressScale={HORIZON_PRESS_SCALE}
            label={label}
            hint={reader.hint}
            disabled={locked}
            onCount={reader.add}>
            {/* Keyed so each dhikr opens at the top of its text. */}
            <EdgeFadeScrollView
              key={current.textId}
              testID={HORIZON_READER_PART.TEXT_SCROLL}
              style={{ minHeight: floor, height: cap }}
              contentContainerStyle={styles.scrollContent}
              showsVerticalScrollIndicator={false}
              nestedScrollEnabled
              onLayout={onText}>
              <ReaderColumn>
                <Box paddingHorizontal="$2">
                  <Animated.View
                    entering={reduceMotion ? undefined : FadeInDown.duration(DURATION_MS.GENTLE)}>
                    <AthkarTextDisplay
                      text={current.text}
                      size="headline"
                      fontWeight="500"
                      color="$fg"
                    />
                  </Animated.View>
                </Box>
              </ReaderColumn>
            </EdgeFadeScrollView>
          </ReaderTap>
        </VStack>

        <ReaderColumn>
          <ReaderCount reader={reader} session={session} />

          <Pressable
            testID={HORIZON_READER_PART.POSITION}
            alignSelf="center"
            alignItems="center"
            width={ARC.WIDTH}
            height={ARC.HEIGHT}
            accessibilityLabel={reader.placeLine}
            accessibilityHint={t("a11y.athkar.sessionListHint")}
            onPress={onOpenList}>
            <HorizonArc
              kind={HORIZON_ARC_KIND.READER}
              marks={session.marks}
              fraction={reader.fraction}
            />
            <Box position="absolute" bottom={0} pointerEvents="none">
              <SessionFigures figures={reader.figures} />
            </Box>
          </Pressable>

          {trying ? null : (
            <ReaderFoot
              session={session}
              onOpenFocus={onOpenFocus}
              onStartAudio={onStartAudio}
              nextTestID={HORIZON_READER_PART.NEXT}
            />
          )}
        </ReaderColumn>

        <SpokenStatus message={reader.said} />
      </VStack>
    </ReaderPage>
  );
};

const styles = StyleSheet.create({
  scrollContent: { flexGrow: 1, justifyContent: "center" },
});
