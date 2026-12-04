import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, type ViewInstance } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { CircleCheck } from "lucide-react-native";

import { Button } from "@/components/ui/button";
import { Callout, CALLOUT_TONE } from "@/components/ui/callout";
import { HStack } from "@/components/ui/hstack";
import { Icon } from "@/components/ui/icon";
import { SpokenStatus } from "@/components/ui/live-region";
import { ScreenContent } from "@/components/ui/screen-content";
import { SkyOccluder } from "@/components/ui/sky-background";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { Masa } from "@/components/umrah/illustrations/Masa";
import { UmrahCountButton } from "@/components/umrah/UmrahCountButton";
import { UmrahDuaCard } from "@/components/umrah/UmrahDuaCard";
import { UmrahLapPips } from "@/components/umrah/UmrahLapPips";
import { UmrahRoundRing } from "@/components/umrah/UmrahRoundRing";
import { UNDO_BAR_HEIGHT, UmrahUndoBar } from "@/components/umrah/UmrahUndoBar";
import { HAPTIC_FEEDBACK } from "@/constants/Haptics";
import { SAI_WAY_HEADING, UMRAH_LAPS } from "@/constants/UmrahGuide";
import {
  SAI_DIRECTION,
  UMRAH_COUNTED_RITE,
  type CountedRite,
  type Gender,
  type SaiDirection,
} from "@/enums/umrah";
import { useHaptic } from "@/hooks/useHaptic";
import { useScreenReader } from "@/hooks/useScreenReader";
import { useAppStore } from "@/stores/app";
import { usePreferencesStore } from "@/stores/preferences";
import { useUmrahGuideStore } from "@/stores/umrahGuide";
import type { SubStep } from "@/types/umrah";
import { focusOn } from "@/utils/accessibilityFocus";
import { localizeDigits } from "@/utils/digits";
import { audienceLines } from "@/utils/umrahAudience";
import { lapUnderWay, saiDirectionOf } from "@/utils/umrahLaps";

/** How long Undo stays after a count, with no screen reader on. */
export const UNDO_MS = 10_000;

/** The slot under the main action; Undo, take-back and Previous share it. */
export const COUNT_SLOT_HEIGHT = UNDO_BAR_HEIGHT;

/** Each rite's words: Tawaf counts rounds, Sa'i counts laps. */
const WORDS: Record<
  CountedRite,
  {
    left: string;
    counted: string;
    spoken: string;
    undone: string;
    takeBack: string;
    all: string;
    next: string;
  }
> = {
  [UMRAH_COUNTED_RITE.TAWAF]: {
    left: "umrah.count.roundsLeft",
    counted: "umrah.count.roundCounted",
    spoken: "a11y.umrah.count.roundCounted",
    undone: "a11y.umrah.count.roundUndone",
    takeBack: "umrah.count.takeBackRound",
    all: "umrah.count.allRounds",
    next: "umrah.count.tawafNext",
  },
  [UMRAH_COUNTED_RITE.SAI]: {
    left: "umrah.count.lapsLeft",
    counted: "umrah.count.lapCounted",
    spoken: "a11y.umrah.count.lapCounted",
    undone: "a11y.umrah.count.lapUndone",
    takeBack: "umrah.count.takeBackLap",
    all: "umrah.count.allLaps",
    next: "umrah.count.saiNext",
  },
};

/** A Sa'i lap's hold label, by the hill it ends at. */
const REACHED: Record<SaiDirection, string> = {
  [SAI_DIRECTION.SAFA_TO_MARWA]: "umrah.count.reachedMarwa",
  [SAI_DIRECTION.MARWA_TO_SAFA]: "umrah.count.reachedSafa",
};

const ordinalKey = (n: number) => `a11y.umrah.ordinal.${n}`;

type Props = {
  step: SubStep & { counts: CountedRite };
  audience: Gender | null;
  /** Drawn first in the scroll, such as the step's place in the rite. */
  top: ReactNode;
  onNext: () => void;
  /** The step before; offered only while nothing is counted. */
  onPrevious: () => void;
};

/** A rite's seven laps, one hold each; the last can always be taken back. */
export const UmrahCounter = ({ step, audience, top, onNext, onPrevious }: Props) => {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const light = useHaptic(HAPTIC_FEEDBACK.LIGHT);
  const screenReader = useScreenReader();
  const locale = useAppStore((state) => state.locale);
  const western = usePreferencesStore((state) => state.useWesternNumerals);
  const rite = step.counts;
  const counted = useUmrahGuideStore((state) => state.activeProgress?.laps[rite].length ?? 0);
  const { countLap, undoLap } = useUmrahGuideStore.getState();
  const [undoFor, setUndoFor] = useState<number | null>(null);
  const [said, setSaid] = useState<string | null>(null);
  const holdRef = useRef<ViewInstance>(null);
  const nextRef = useRef<ViewInstance>(null);
  // Bumped when the control under reader focus goes; focus then follows.
  const [swapped, setSwapped] = useState(0);

  const digits = (text: string) => localizeDigits(text, locale, western);
  const words = WORDS[rite];
  const lap = lapUnderWay(counted);
  const full = lap === null;
  const sai = rite === UMRAH_COUNTED_RITE.SAI;
  // After the seventh lap the walker stands at Marwa, where lap 7 ended.
  const way = saiDirectionOf(lap ?? UMRAH_LAPS);
  const leftText = (n: number) => digits(t(words.left, { count: UMRAH_LAPS - n }));

  // Undo goes with time, with the screen, or with the next count's restart.
  useEffect(() => {
    if (undoFor === null) return;
    const gone = setTimeout(() => setUndoFor(null), UNDO_MS);
    return () => clearTimeout(gone);
  }, [undoFor]);

  // Only the user's own press moves focus: a take-back, or the seventh count.
  const moveFocus = useEffectEvent(() => {
    if (screenReader) focusOn(full ? nextRef.current : holdRef.current);
  });
  useEffect(() => {
    if (swapped > 0) moveFocus();
  }, [swapped]);

  // A second trigger before this screen catches up counts nothing.
  const onCount = () => {
    const stored = useUmrahGuideStore.getState().activeProgress?.laps[rite].length ?? 0;
    if (full || stored !== counted) return;
    const now = counted + 1;
    countLap();
    light();
    // A reader gets the lasting take-back at once: no timer to race.
    if (!screenReader) setUndoFor(now);
    setSaid(
      t("a11y.umrah.count.announce", {
        counted: t(words.spoken, { ordinal: t(ordinalKey(now)) }),
        left: now === UMRAH_LAPS ? t(words.all) : leftText(now),
      })
    );
    if (now === UMRAH_LAPS) setSwapped((n) => n + 1);
  };

  // Undo and the lasting take-back drop the last lap; counting resumes on it.
  const takeBackLast = () => {
    if (counted === 0) return;
    undoLap();
    setUndoFor(null);
    setSaid(t(words.undone, { ordinal: t(ordinalKey(counted)) }));
    setSwapped((n) => n + 1);
  };

  // A reader that turns on mid-window gets the lasting take-back at once; the
  // timer runs out unseen and moves no focus.
  const undoShown = screenReader ? null : undoFor;
  const shown = lap ?? UMRAH_LAPS;
  // With a count to take back the slot offers that, else the step before.
  const quiet =
    counted > 0
      ? { label: t(words.takeBack), onPress: takeBackLast }
      : { label: t("umrah.step.previous"), onPress: onPrevious };
  const holdLabel = sai
    ? t(REACHED[way])
    : t("umrah.count.roundDone", { number: digits(String(shown)) });
  const holdInstruction = sai
    ? t("umrah.count.holdLap", { number: digits(String(shown)) })
    : t("umrah.count.holdRound");
  const notes =
    step.audienceNote && lap !== null && lap <= (step.noteThroughLap ?? UMRAH_LAPS)
      ? audienceLines(step.audienceNote, audience)
      : [];

  return (
    <>
      <ScrollView key={step.id}>
        <ScreenContent gap="$group" paddingTop="$2" paddingBottom="$section">
          {top}
          {sai ? (
            <VStack gap="$2.5">
              <VStack
                gap="$1.5"
                accessible
                accessibilityRole="image"
                accessibilityLabel={t("a11y.umrah.count.saiLap", {
                  ordinal: t(ordinalKey(shown)),
                })}>
                <UmrahLapPips counted={counted} />
                <SkyOccluder style={{ alignSelf: "center" }}>
                  <Text
                    size="sm"
                    fontWeight="600"
                    color="$mutedSky"
                    textAlign="center"
                    accessibilityElementsHidden
                    importantForAccessibility="no-hide-descendants">
                    {t("umrah.count.lapOf", {
                      number: digits(String(shown)),
                      total: digits(String(UMRAH_LAPS)),
                    })}
                  </Text>
                </SkyOccluder>
              </VStack>
              <SkyOccluder>
                <Masa audience={audience} toward={way} />
              </SkyOccluder>
              {!full ? (
                <SkyOccluder style={{ alignSelf: "center" }}>
                  <Text
                    size="heading"
                    bold
                    typography="title"
                    color="$fg"
                    textAlign="center"
                    accessibilityRole="header">
                    {t(SAI_WAY_HEADING[way])}
                  </Text>
                </SkyOccluder>
              ) : null}
            </VStack>
          ) : (
            <VStack gap="$2.5">
              <SkyOccluder style={{ alignSelf: "center" }}>
                <Text size="sm" color="$mutedSky" textAlign="center">
                  {t("umrah.count.startLine")}
                </Text>
              </SkyOccluder>
              <SkyOccluder style={{ alignSelf: "center" }}>
                <UmrahRoundRing
                  counted={counted}
                  numberText={digits(String(shown))}
                  totalText={digits(String(UMRAH_LAPS))}
                  label={
                    full
                      ? t(words.all)
                      : t("a11y.umrah.count.tawafRing", { ordinal: t(ordinalKey(shown)) })
                  }
                />
              </SkyOccluder>
            </VStack>
          )}
          {notes.map((key) => (
            <Callout key={key} tone={CALLOUT_TONE.INFO} live={false} body={t(key)} />
          ))}
          {step.descriptionKey ? (
            <SkyOccluder>
              <Text size="xl" typography="body" color="$mutedSky">
                {t(step.descriptionKey)}
              </Text>
            </SkyOccluder>
          ) : null}
          {step.dua ? <UmrahDuaCard key={step.id} dua={step.dua} /> : null}
        </ScreenContent>
      </ScrollView>

      <VStack paddingBottom={insets.bottom} backgroundColor="$bar">
        <VStack gap="$2.5" paddingHorizontal="$group" paddingVertical="$2.5">
          {full ? (
            <>
              <HStack alignItems="center" justifyContent="center" gap="$1.5">
                <Icon as={CircleCheck} size="sm" color="$fg" />
                <Text size="md" fontWeight="600" color="$fg">
                  {t(words.all)}
                </Text>
              </HStack>
              <Button
                ref={nextRef}
                size="lg"
                intent="primary"
                onPress={onNext}
                accessibilityRole="button"
                accessibilityLabel={t(words.next)}>
                <Button.Text>{t(words.next)}</Button.Text>
              </Button>
            </>
          ) : (
            <>
              <UmrahCountButton
                ref={holdRef}
                label={holdLabel}
                instruction={holdInstruction}
                hint={t("a11y.umrah.count.hint")}
                onCount={onCount}
              />
              <Text size="md" color="$muted" textAlign="center">
                {leftText(counted)}
              </Text>
            </>
          )}
          {/* One fixed slot under the main action, so the hold never moves. */}
          <VStack testID="umrah-count-slot" height={COUNT_SLOT_HEIGHT} justifyContent="center">
            {undoShown !== null ? (
              <UmrahUndoBar
                message={t(words.counted, { number: digits(String(undoShown)) })}
                onUndo={takeBackLast}
              />
            ) : (
              <Button
                intent="link"
                alignSelf="center"
                onPress={quiet.onPress}
                accessibilityRole="button"
                accessibilityLabel={quiet.label}>
                <Button.Text>{quiet.label}</Button.Text>
              </Button>
            )}
          </VStack>
        </VStack>
      </VStack>
      <SpokenStatus message={said} queue />
    </>
  );
};
