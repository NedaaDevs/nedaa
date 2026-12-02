import { useState } from "react";

import { useTranslation } from "react-i18next";
import { formatNumberToLocale } from "@/utils/number";
import { useRouter } from "expo-router";
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withTiming,
  interpolate,
} from "react-native-reanimated";

import { Box } from "@/components/ui/box";
import { Card } from "@/components/ui/card";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { HStack } from "@/components/ui/hstack";
import { Pressable } from "@/components/ui/pressable";
import { Icon } from "@/components/ui/icon";
import { AppLocale } from "@/enums/app";
import { useAppStore } from "@/stores/app";
import { useUmrahGuideStore } from "@/stores/umrahGuide";
import { useHaptic } from "@/hooks/useHaptic";
import { HAPTIC_FEEDBACK } from "@/constants/Haptics";
import FlipHint from "@/components/umrah/FlipHint";
import HadithReference from "@/components/umrah/HadithReference";

import { ExternalLink } from "lucide-react-native";
import type { SubStep } from "@/types/umrah";
import { useReducedMotion } from "@/hooks/useReducedMotion";

type Props = {
  step: SubStep;
};

// Each guide step starts with fresh flip state on the Arabic face.
const StepCard = ({ step }: Props) => <StepCardContent key={step.id} step={step} />;

const StepCardContent = ({ step }: Props) => {
  const { t } = useTranslation();
  const router = useRouter();
  const { locale } = useAppStore();
  const { hasSeenFlipHint } = useUmrahGuideStore();
  const selectionHaptic = useHaptic(HAPTIC_FEEDBACK.SELECTION);
  const [isFlipped, setIsFlipped] = useState(false);
  const reduceMotion = useReducedMotion();
  const flipValue = useSharedValue(0);

  const isArabic = locale === AppLocale.AR;

  const handleFlip = async () => {
    if (!step.dua) return;
    await selectionHaptic();
    const newFlipped = !isFlipped;
    setIsFlipped(newFlipped);

    if (!reduceMotion) {
      flipValue.set(withTiming(newFlipped ? 180 : 0, { duration: 400 }));
    } else {
      flipValue.set(newFlipped ? 180 : 0);
    }
  };

  const frontStyle = useAnimatedStyle(() => ({
    transform: [{ rotateY: `${interpolate(flipValue.get(), [0, 180], [0, 180])}deg` }],
    backfaceVisibility: "hidden" as const,
  }));

  const backStyle = useAnimatedStyle(() => ({
    transform: [{ rotateY: `${interpolate(flipValue.get(), [0, 180], [180, 360])}deg` }],
    backfaceVisibility: "hidden" as const,
  }));

  // Reference type — link to prepare screens
  if (step.type === "reference" && step.route) {
    return (
      <Box flex={1} justifyContent="center" paddingHorizontal="$4">
        <Pressable
          onPress={async () => {
            await selectionHaptic();
            router.push(step.route as any);
          }}
          accessibilityRole="button"
          accessibilityLabel={`${t(step.titleKey)} — ${t("a11y.umrah.viewReference")}`}
          accessibilityHint={t("a11y.umrah.opensGuideHint")}>
          <Card padding="$6" style={{ borderCurve: "continuous" }}>
            <VStack gap="$3" alignItems="center">
              <Text size="xl" fontWeight="700" color="$typography" textAlign="center">
                {t(step.titleKey)}
              </Text>
              {step.descriptionKey && (
                <Text size="md" color="$typographySecondary" textAlign="center">
                  {t(step.descriptionKey)}
                </Text>
              )}
              <HStack alignItems="center" gap="$1.5" paddingTop="$2">
                <Icon as={ExternalLink} size="sm" color="$accentPrimary" />
                <Text size="sm" fontWeight="600" color="$accentPrimary">
                  {t("a11y.umrah.viewReference")}
                </Text>
              </HStack>
            </VStack>
          </Card>
        </Pressable>
      </Box>
    );
  }

  // Instruction type — no flip
  if (step.type === "instruction") {
    return (
      <Box flex={1} justifyContent="center" paddingHorizontal="$4">
        <Card padding="$6">
          <VStack gap="$3" alignItems="center">
            <Text size="xl" fontWeight="700" color="$typography" textAlign="center">
              {t(step.titleKey)}
            </Text>
            {step.descriptionKey && (
              <Text size="md" color="$typographySecondary" textAlign="center">
                {t(step.descriptionKey)}
              </Text>
            )}
          </VStack>
        </Card>
      </Box>
    );
  }

  // Lap type — show lap number + dua
  if (step.type === "lap") {
    const directionLabel =
      step.lapDirection === "safaToMarwa"
        ? t("umrah.safaToMarwa")
        : step.lapDirection === "marwaToSafa"
          ? t("umrah.marwaToSafa")
          : undefined;

    return (
      <Box flex={1} justifyContent="center" paddingHorizontal="$4">
        <VStack gap="$4" alignItems="center">
          <Box
            width={64}
            height={64}
            borderRadius={32}
            backgroundColor="$accentPrimary"
            alignItems="center"
            justifyContent="center">
            <Text size="2xl" fontWeight="700" color="white">
              {formatNumberToLocale(String(step.lapNumber ?? ""))}
            </Text>
          </Box>

          <Text size="lg" fontWeight="600" color="$typography" textAlign="center">
            {t(step.titleKey, { number: formatNumberToLocale(String(step.lapNumber ?? "")) })}
          </Text>

          {directionLabel && (
            <Text size="sm" color="$typographySecondary" textAlign="center">
              {directionLabel}
            </Text>
          )}

          {step.descriptionKey && (
            <Text size="xs" color="$typographySecondary" textAlign="center">
              {t(step.descriptionKey)}
            </Text>
          )}

          {step.dua && (
            <Pressable
              // Holds text or a control the reader must reach; as one element iOS would hide them.
              accessible={false}
              onPress={handleFlip}
              width="100%"
              accessibilityRole="button"
              accessibilityLabel={
                isArabic ? t("a11y.umrah.tapToShowSource") : t("a11y.umrah.tapToTranslate")
              }
              accessibilityHint={t("a11y.umrah.flipCardHint")}
              accessibilityState={{ expanded: isFlipped }}>
              <Box minHeight={180} style={{ position: "relative" }}>
                {/* The visible face stays in flow so wrapped text determines the card height. */}
                <Animated.View
                  style={[
                    {
                      position: isFlipped ? "absolute" : "relative",
                      width: "100%",
                      minHeight: 180,
                    },
                    frontStyle,
                  ]}
                  pointerEvents={isFlipped ? "none" : "auto"}
                  accessibilityElementsHidden={isFlipped}
                  importantForAccessibility={isFlipped ? "no-hide-descendants" : "auto"}>
                  <Card justifyContent="center" alignItems="center" minHeight={180}>
                    <Text
                      width="100%"
                      size="xl"
                      color="$typography"
                      textAlign="center"
                      lineHeight={36}
                      selectable>
                      {step.dua.arabic}
                    </Text>
                  </Card>
                </Animated.View>

                {/* Back — locale-aware */}
                <Animated.View
                  style={[
                    {
                      position: isFlipped ? "relative" : "absolute",
                      width: "100%",
                      minHeight: 180,
                    },
                    backStyle,
                  ]}
                  pointerEvents={isFlipped ? "auto" : "none"}
                  accessibilityElementsHidden={!isFlipped}
                  importantForAccessibility={isFlipped ? "auto" : "no-hide-descendants"}>
                  <Card justifyContent="center" alignItems="center" minHeight={180}>
                    <VStack width="100%" gap="$2" alignItems="center">
                      <FlipBackContent step={step} locale={locale} isArabic={isArabic} />
                    </VStack>
                  </Card>
                </Animated.View>

                {!hasSeenFlipHint && <FlipHint />}
              </Box>
            </Pressable>
          )}

          {step.dua && !isArabic && step.dua.hadithSource && (
            <HadithReference
              hadithSource={step.dua.hadithSource}
              hadithTranslation={step.dua.hadithTranslation}
            />
          )}

          {step.dua && isArabic && (
            <Text size="xs" color="$typographySecondary">
              {t(step.dua.source)}
            </Text>
          )}
          {step.dua?.narrationKey && (
            <Text size="xs" color="$typographySecondary" textAlign="center">
              {t(step.dua.narrationKey)}
            </Text>
          )}
          <Text size="xs" color="$typographySecondary" textAlign="center">
            {t("umrah.duaNote")}
          </Text>
        </VStack>
      </Box>
    );
  }

  // Dua type — full flippable card
  if (step.type === "dua" && step.dua) {
    return (
      <Box flex={1} justifyContent="center" paddingHorizontal="$4">
        <VStack gap="$3" alignItems="center">
          <Text size="lg" fontWeight="600" color="$typography" textAlign="center">
            {t(step.titleKey)}
          </Text>

          {step.descriptionKey && (
            <Text size="sm" color="$typographySecondary" textAlign="center">
              {t(step.descriptionKey)}
            </Text>
          )}

          {step.dua.repeatCount && step.dua.repeatCount > 1 && (
            <Text
              size="xs"
              color="$accentPrimary"
              fontWeight="600"
              accessibilityLabel={t("a11y.umrah.repeatCount", { count: step.dua.repeatCount })}>
              ×{formatNumberToLocale(step.dua.repeatCount.toString())}
            </Text>
          )}

          <Pressable
            // Holds text or a control the reader must reach; as one element iOS would hide them.
            accessible={false}
            onPress={handleFlip}
            width="100%"
            accessibilityRole="button"
            accessibilityLabel={
              isArabic ? t("a11y.umrah.tapToShowSource") : t("a11y.umrah.tapToTranslate")
            }
            accessibilityHint={t("a11y.umrah.flipCardHint")}
            accessibilityState={{ expanded: isFlipped }}>
            <Box minHeight={240} style={{ position: "relative" }}>
              {/* The visible face stays in flow so wrapped text determines the card height. */}
              <Animated.View
                style={[
                  { position: isFlipped ? "absolute" : "relative", width: "100%", minHeight: 240 },
                  frontStyle,
                ]}
                pointerEvents={isFlipped ? "none" : "auto"}
                accessibilityElementsHidden={isFlipped}
                importantForAccessibility={isFlipped ? "no-hide-descendants" : "auto"}>
                <Card padding="$6" justifyContent="center" alignItems="center" minHeight={240}>
                  <Text
                    width="100%"
                    size="2xl"
                    color="$typography"
                    textAlign="center"
                    lineHeight={42}
                    selectable>
                    {step.dua.arabic}
                  </Text>
                </Card>
              </Animated.View>

              {/* Back — locale-aware */}
              <Animated.View
                style={[
                  { position: isFlipped ? "relative" : "absolute", width: "100%", minHeight: 240 },
                  backStyle,
                ]}
                pointerEvents={isFlipped ? "auto" : "none"}
                accessibilityElementsHidden={!isFlipped}
                importantForAccessibility={isFlipped ? "auto" : "no-hide-descendants"}>
                <Card padding="$6" justifyContent="center" alignItems="center" minHeight={240}>
                  <VStack width="100%" gap="$3" alignItems="center">
                    <FlipBackContent step={step} locale={locale} isArabic={isArabic} />
                  </VStack>
                </Card>
              </Animated.View>

              {!hasSeenFlipHint && <FlipHint />}
            </Box>
          </Pressable>

          {!isArabic && step.dua.hadithSource && (
            <HadithReference
              hadithSource={step.dua.hadithSource}
              hadithTranslation={step.dua.hadithTranslation}
            />
          )}

          {isArabic && (
            <Text size="xs" color="$typographySecondary">
              {t(step.dua.source)}
            </Text>
          )}
          {step.dua?.narrationKey && (
            <Text size="xs" color="$typographySecondary" textAlign="center">
              {t(step.dua.narrationKey)}
            </Text>
          )}
          <Text size="xs" color="$typographySecondary" textAlign="center">
            {t("umrah.duaNote")}
          </Text>
        </VStack>
      </Box>
    );
  }

  return null;
};

const FlipBackContent = ({
  step,
  locale,
  isArabic,
}: {
  step: SubStep;
  locale: string;
  isArabic: boolean;
}) => {
  const { t } = useTranslation();
  if (!step.dua) return null;

  if (isArabic) {
    if (step.dua.hadithSource) {
      return (
        <>
          <Text size="md" color="$typography" textAlign="center" selectable>
            {step.dua.hadithSource}
          </Text>
          {step.dua.translation.ar && (
            <Text size="sm" color="$typographySecondary" textAlign="center">
              {step.dua.translation.ar}
            </Text>
          )}
        </>
      );
    }
    return (
      <Text size="md" color="$typography" textAlign="center">
        {step.dua.translation.ar || t(step.dua.source)}
      </Text>
    );
  }

  return (
    <>
      {step.dua.transliteration[locale] && (
        <Text size="sm" color="$typographySecondary" textAlign="center" selectable>
          {step.dua.transliteration[locale]}
        </Text>
      )}
      <Text size="md" color="$typography" textAlign="center" selectable>
        {step.dua.translation[locale] || step.dua.translation.en}
      </Text>
    </>
  );
};

export default StepCard;
