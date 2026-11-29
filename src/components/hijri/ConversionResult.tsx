import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import Animated, { Easing, useSharedValue, withTiming } from "react-native-reanimated";
import { Check, Copy } from "lucide-react-native";

import { Button } from "@/components/ui/button";
import { ErrorLine } from "@/components/ui/error-line";
import { HStack } from "@/components/ui/hstack";
import { SpokenStatus } from "@/components/ui/live-region";
import { Text } from "@/components/ui/text";
import { TextAction } from "@/components/ui/text-action";
import { VStack } from "@/components/ui/vstack";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { DETAIL_FADE_MS } from "@/constants/HijriCalendar";
import { COPY_STATE, HIJRI_CONVERTER_TEST_ID, type CopyState } from "@/constants/HijriConverter";
import { SHEET_CURVE } from "@/constants/Motion";
import { useReducedMotion } from "@/hooks/useReducedMotion";

const CURVE = Easing.bezier(...SHEET_CURVE);

/** A converted date, or null when it falls outside the table. */
export type Conversion = {
  /** The date in the other calendar, with its weekday. */
  main: string;
  spokenMain: string;
  /** The date as picked, in its own calendar. */
  sub: string;
  spokenSub: string;
} | null;

type Props = {
  conversion: Conversion;
  /** Why there is no conversion. */
  outOfRange: string;
  copy: CopyState;
  onCopy: () => void;
  onShowInCalendar: () => void;
  /** Says the result as it changes; off until the reader changes a value. */
  announce: boolean;
};

/** The converted date, its actions, and what went wrong with either. */
export const ConversionResult = ({
  conversion,
  outOfRange,
  copy,
  onCopy,
  onShowInCalendar,
  announce,
}: Props) => {
  const { t } = useTranslation();
  const reduceMotion = useReducedMotion();
  const opacity = useSharedValue(1);
  const key = conversion?.main ?? outOfRange;

  // Each new result fades in, so a changed date reads as changed.
  useEffect(() => {
    if (reduceMotion) return;
    opacity.set(0);
    opacity.set(withTiming(1, { duration: DETAIL_FADE_MS, easing: CURVE }));
  }, [key, reduceMotion, opacity]);

  if (!conversion) {
    return (
      <Animated.View style={{ opacity }}>
        <VStack
          padding="$cardPad"
          borderRadius="$card"
          backgroundColor="$surface"
          borderWidth={2}
          borderColor="$warn">
          <ErrorLine testID={HIJRI_CONVERTER_TEST_ID.OUT_OF_RANGE} message={outOfRange} announce />
        </VStack>
      </Animated.View>
    );
  }

  const copied = copy === COPY_STATE.COPIED;
  const spoken = copied
    ? t("hijriConverter.a11y.copied", { date: conversion.spokenMain })
    : t("hijriConverter.a11y.result", { date: conversion.spokenMain });

  return (
    <Animated.View style={{ opacity }}>
      <VStack
        testID={HIJRI_CONVERTER_TEST_ID.RESULT}
        gap="$tight"
        padding="$cardPad"
        borderRadius="$card"
        backgroundColor="$surface"
        borderWidth={1}
        borderColor="$track">
        <Text size="sm" fontWeight="600" color="$muted">
          {t("hijriConverter.fallsOn")}
        </Text>
        <Text size="2xl" bold color="$fg" selectable accessibilityLabel={conversion.spokenMain}>
          {conversion.main}
        </Text>
        <Text size="md" color="$muted" selectable accessibilityLabel={conversion.spokenSub}>
          {conversion.sub}
        </Text>
        <HStack flexWrap="wrap" alignItems="center" columnGap="$group" rowGap="$tight">
          <Button
            action="primary"
            variant={copied ? "outline" : "solid"}
            onPress={onCopy}
            accessibilityLabel={
              copied ? t("hijriConverter.copied") : t("hijriConverter.a11y.copy")
            }>
            <Button.Icon as={copied ? Check : Copy} />
            <Button.Text>
              {copied ? t("hijriConverter.copied") : t("hijriConverter.copy")}
            </Button.Text>
          </Button>
          <TextAction
            label={t("hijriConverter.showInCalendar")}
            hint={t("a11y.opens", { name: t(BACK_DESTINATION.HIJRI_CALENDAR.title) })}
            onPress={onShowInCalendar}
          />
        </HStack>
        {copy === COPY_STATE.FAILED && (
          <ErrorLine message={t("hijriConverter.copyFailed")} announce />
        )}
      </VStack>
      <SpokenStatus message={announce || copied ? spoken : null} />
    </Animated.View>
  );
};
