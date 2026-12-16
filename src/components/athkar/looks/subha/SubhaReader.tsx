import { StyleSheet } from "react-native";
import { useTranslation } from "react-i18next";

import AthkarTextDisplay from "@/components/athkar/AthkarTextDisplay";
import { SubhaKnots } from "@/components/athkar/looks/subha/SubhaKnots";
import { InSlab, SubhaStack } from "@/components/athkar/looks/subha/SubhaSlab";
import { SubhaString } from "@/components/athkar/looks/subha/SubhaString";
import { SubhaTens } from "@/components/athkar/looks/subha/SubhaTens";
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
import { MARK_STATE } from "@/constants/AthkarSession";
import { SUBHA_SLAB, SUBHA_STRING_KIND } from "@/constants/AthkarSubha";
import { useAthkarReader } from "@/hooks/useAthkarReader";
import { useDhikrTextFloor } from "@/hooks/useDhikrTextFloor";
import { useReaderRoom } from "@/hooks/useReaderRoom";
import { useReaderTextLabel } from "@/hooks/useReaderTextLabel";
import { useReducedMotion } from "@/hooks/useReducedMotion";

/** Test ids for the reader's parts. */
export const SUBHA_READER_PART = {
  TEXT: "subha-reader-text",
  TEXT_TAP: "subha-reader-text-tap",
  SCROLL: "subha-reader-scroll",
  POSITION: "subha-reader-position",
  NEXT: "subha-reader-next",
} as const;

/** Subha's reader: the dhikr on a glass slab, its repeats as beads. */
export const SubhaReader = ({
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
  const waiting = session.marks.filter(({ state }) => state === MARK_STATE.REMAINING).length;

  return (
    <ReaderPage shows={current.textId} onView={onView} onContent={onContent}>
      <VStack>
        <ReaderColumn>
          <Pressable
            testID={SUBHA_READER_PART.POSITION}
            minHeight="$target"
            justifyContent="center"
            gap="$1"
            paddingHorizontal="$5"
            accessibilityLabel={reader.placeLine}
            accessibilityHint={t("a11y.athkar.sessionListHint")}
            onPress={onOpenList}>
            <SubhaKnots marks={session.marks} />
            <SessionFigures figures={reader.figures} textAlign="center" pointerEvents="none" />
          </Pressable>
        </ReaderColumn>

        <SubhaStack itemId={current.item.id} waiting={waiting} reduceMotion={reduceMotion}>
          <ReaderTap
            testID={SUBHA_READER_PART.TEXT}
            gestureTestID={SUBHA_READER_PART.TEXT_TAP}
            style={styles.surface}
            pressScale={SUBHA_SLAB.PRESS_SCALE}
            label={label}
            hint={reader.hint}
            disabled={locked}
            onCount={reader.add}>
            {/* Keyed: a group's next text opens at its top. */}
            <EdgeFadeScrollView
              key={current.textId}
              testID={SUBHA_READER_PART.SCROLL}
              style={[styles.scroll, { minHeight: floor, maxHeight: cap }]}
              contentContainerStyle={styles.scrollContent}
              showsVerticalScrollIndicator={false}
              nestedScrollEnabled
              onLayout={onText}>
              <InSlab>
                <Box paddingHorizontal="$1">
                  <AthkarTextDisplay
                    text={current.text}
                    size="headline"
                    fontWeight="500"
                    color="$fg"
                  />
                </Box>
              </InSlab>
            </EdgeFadeScrollView>
            <VStack pointerEvents="none">
              {/* Keyed: a new dhikr starts on a fresh string. */}
              <SubhaString
                key={current.item.id}
                kind={SUBHA_STRING_KIND.READER}
                count={reader.count}
                target={reader.target}
                reduceMotion={reduceMotion}
              />
              <SubhaTens count={reader.count} target={reader.target} reduceMotion={reduceMotion} />
            </VStack>
          </ReaderTap>
          <InSlab>
            <VStack marginTop="$2">
              <ReaderCount reader={reader} session={session} />
            </VStack>
          </InSlab>
        </SubhaStack>

        {trying ? null : (
          <ReaderColumn>
            <ReaderFoot
              session={session}
              onOpenFocus={onOpenFocus}
              onStartAudio={onStartAudio}
              nextTestID={SUBHA_READER_PART.NEXT}
            />
          </ReaderColumn>
        )}

        <SpokenStatus message={reader.said} />
      </VStack>
    </ReaderPage>
  );
};

const styles = StyleSheet.create({
  surface: { flexShrink: 1 },
  scroll: { flexGrow: 0, flexShrink: 1 },
  scrollContent: {
    flexGrow: 1,
    minHeight: SUBHA_SLAB.TEXT_MIN_HEIGHT,
    justifyContent: "center",
  },
});
