import type { ReactNode } from "react";
import { View } from "react-native";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Box } from "@/components/ui/box";
import { Button } from "@/components/ui/button";
import { centredAt, EXPANDED_WIDTH } from "@/components/ui/expanded";
import { HStack } from "@/components/ui/hstack";
import { Pressable } from "@/components/ui/pressable";
import { SCREEN_GUTTER } from "@/components/ui/screen-content";
import { SkyOccluder } from "@/components/ui/sky-background";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { HIDDEN_FROM_READER } from "@/constants/Accessibility";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { FRAME_MODE, ONBOARDING_PART, type FrameMode } from "@/constants/Onboarding";

const TRACK_HEIGHT = 3;
const BUSY = { busy: true } as const;

type Props = {
  /** Bare is the sky alone; chrome adds the bars; brand drops track and Skip. */
  mode: FrameMode;
  /** "N of M"; the heading speaks it, so the bar is hidden from readers. */
  progress: string;
  /** How far through the column, 0 to 1. */
  fraction: number;
  canGoBack: boolean;
  busy: boolean;
  /** False when the step draws its own actions in place of the primary. */
  showPrimary: boolean;
  primaryLabel: string;
  /** The primary's own work is running; only it waits, with a spinner unless motion is reduced. */
  primaryBusy?: boolean;
  /** Nothing is chosen yet for the primary to take. */
  primaryDisabled?: boolean;
  onPrimary: () => void;
  onBack: () => void;
  onSkip: () => void;
  /** A quiet line over the bottom bar, read before its buttons. */
  footnote?: string;
  /** VoiceOver's magic tap while focus is anywhere inside the frame. */
  onMagicTap?: () => void;
  children: ReactNode;
};

/** The step between the top bar and the bottom bar; bare leaves both out. */
export const OnboardingFrame = ({
  mode,
  progress,
  fraction,
  canGoBack,
  busy,
  showPrimary,
  primaryLabel,
  primaryBusy = false,
  primaryDisabled = false,
  onPrimary,
  onBack,
  onSkip,
  footnote,
  onMagicTap,
  children,
}: Props) => {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const reduced = useReducedMotion();
  const spinning = primaryBusy && !reduced;
  const chrome = mode !== FRAME_MODE.BARE;
  // A page outside any count has nothing to measure and nothing to skip.
  const counting = mode === FRAME_MODE.CHROME;
  // The bars line up with the step's column; the sky behind them stays full width.
  const column = centredAt(EXPANDED_WIDTH.COLUMN);

  return (
    // VoiceOver's escape gesture moves back, as the back control does.
    // React Native's View: only it passes the magic tap flag to iOS Fabric.
    <View
      testID={ONBOARDING_PART.FRAME}
      style={{ flex: 1, paddingTop: insets.top, paddingBottom: insets.bottom }}
      onAccessibilityEscape={onBack}
      onMagicTap={onMagicTap}>
      {chrome ? (
        <SkyOccluder testID={ONBOARDING_PART.TOP_BAR} style={column}>
          <HStack
            paddingHorizontal={SCREEN_GUTTER}
            minHeight="$target"
            alignItems="center"
            justifyContent="space-between">
            <Text size="lg" bold typography="title" color="$fg">
              {t("brand.name")}
            </Text>
            {counting ? (
              <Pressable
                testID={ONBOARDING_PART.SKIP}
                accessibilityRole="button"
                accessibilityLabel={t("onboarding.skip")}
                disabled={busy}
                onPress={onSkip}
                minHeight="$target"
                minWidth="$target"
                paddingHorizontal="$2"
                alignItems="center"
                justifyContent="center">
                <Text size="sm" fontWeight="600" color="$mutedSky">
                  {t("onboarding.skip")}
                </Text>
              </Pressable>
            ) : null}
          </HStack>
          {counting ? (
            <VStack paddingHorizontal={SCREEN_GUTTER} gap="$1.5" {...HIDDEN_FROM_READER}>
              <Text testID={ONBOARDING_PART.PROGRESS} size="helper" numeric color="$mutedSky">
                {progress}
              </Text>
              <Box height={TRACK_HEIGHT} borderRadius="$pill" backgroundColor="$border">
                <Box
                  testID={ONBOARDING_PART.PROGRESS_FILL}
                  height={TRACK_HEIGHT}
                  width={`${Math.round(fraction * 100)}%`}
                  borderRadius="$pill"
                  backgroundColor="$accent"
                />
              </Box>
            </VStack>
          ) : null}
        </SkyOccluder>
      ) : null}

      <Box flex={1}>{children}</Box>

      {footnote ? (
        <SkyOccluder style={column}>
          <Text
            testID={ONBOARDING_PART.USAGE_LINE}
            size="sm"
            typography="body"
            color="$mutedSky"
            textAlign="center"
            paddingHorizontal={SCREEN_GUTTER}
            paddingTop="$2">
            {footnote}
          </Text>
        </SkyOccluder>
      ) : null}

      {chrome ? (
        <HStack
          testID={ONBOARDING_PART.BOTTOM_BAR}
          paddingHorizontal={SCREEN_GUTTER}
          paddingTop="$2"
          paddingBottom="$2"
          gap="$3"
          alignItems="center"
          {...column}>
          {canGoBack ? (
            <Pressable
              testID={ONBOARDING_PART.BACK}
              accessibilityRole="button"
              accessibilityLabel={t("onboarding.back")}
              disabled={busy}
              onPress={onBack}
              minHeight="$target"
              minWidth="$target"
              paddingHorizontal="$3"
              alignItems="center"
              justifyContent="center">
              <Text size="md" fontWeight="600" color="$fg">
                {t("onboarding.back")}
              </Text>
            </Pressable>
          ) : null}
          {showPrimary ? (
            <Button
              testID={ONBOARDING_PART.CONTINUE}
              flex={1}
              size="lg"
              disabled={busy || primaryBusy || primaryDisabled}
              onPress={onPrimary}
              accessibilityRole="button"
              accessibilityState={primaryBusy ? BUSY : undefined}
              accessibilityLabel={primaryLabel}>
              {spinning ? <Button.Spinner /> : null}
              {/* Beside the spinner, a long label wraps inside the button. */}
              <Button.Text flexShrink={spinning ? 1 : undefined}>{primaryLabel}</Button.Text>
            </Button>
          ) : null}
        </HStack>
      ) : null}
    </View>
  );
};
