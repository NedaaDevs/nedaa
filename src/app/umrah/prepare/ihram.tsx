import { ScrollView, useWindowDimensions } from "react-native";
import { useTranslation } from "react-i18next";
import Animated, { FadeIn } from "react-native-reanimated";

import { Background } from "@/components/ui/background";
import { Card } from "@/components/ui/card";
import { Box } from "@/components/ui/box";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { HStack } from "@/components/ui/hstack";
import { Pressable } from "@/components/ui/pressable";
import { ScreenHeader } from "@/components/ui/screen-header";
import IhramMale from "@/components/umrah/illustrations/IhramMale";
import IhramFemale from "@/components/umrah/illustrations/IhramFemale";
import { NumberBadge } from "@/components/ui/number-badge";
import { useUmrahGuideStore } from "@/stores/umrahGuide";
import { useHaptic } from "@/hooks/useHaptic";
import { HAPTIC_FEEDBACK } from "@/constants/Haptics";
import { UMRAH_AUDIENCE_ORDER, UMRAH_AUDIENCE_TEXT } from "@/constants/UmrahGuide";
import { UMRAH_AUDIENCE, type Gender } from "@/enums/umrah";
import { useReducedMotion } from "@/hooks/useReducedMotion";

/** A figure's full size, and the scroll view's side padding around it. */
const FIGURE_SIZE = 180;
const SIDE_PADDING = 16;

export default function IhramScreen() {
  const { t } = useTranslation();
  const selectionHaptic = useHaptic(HAPTIC_FEEDBACK.SELECTION);
  const { selectedGender, setSelectedGender } = useUmrahGuideStore();
  const reduceMotion = useReducedMotion();

  const showsMen = selectedGender === UMRAH_AUDIENCE.MAN || selectedGender === UMRAH_AUDIENCE.BOTH;
  const showsWomen =
    selectedGender === UMRAH_AUDIENCE.WOMAN || selectedGender === UMRAH_AUDIENCE.BOTH;

  // Two figures share one row, so each takes half the width it can use.
  const { width } = useWindowDimensions();
  const figureSize =
    showsMen && showsWomen
      ? Math.min(FIGURE_SIZE, Math.floor((width - SIDE_PADDING * 2) / 2))
      : FIGURE_SIZE;

  const handleGenderSelect = async (gender: Gender) => {
    await selectionHaptic();
    setSelectedGender(gender);
  };

  return (
    <Background>
      <ScreenHeader variant="bar" title={t("umrah.prepare.ihram")} back />

      <ScrollView
        contentContainerStyle={{ paddingHorizontal: SIDE_PADDING, paddingBottom: 40, gap: 20 }}>
        <HStack
          gap="$3"
          paddingTop="$4"
          accessibilityRole="radiogroup"
          accessibilityLabel={t("a11y.umrah.genderSelect")}>
          {UMRAH_AUDIENCE_ORDER.map((gender) => (
            <Pressable
              key={gender}
              flex={1}
              onPress={() => handleGenderSelect(gender)}
              accessibilityRole="radio"
              accessibilityLabel={t(UMRAH_AUDIENCE_TEXT[gender].title)}
              accessibilityState={{ selected: selectedGender === gender }}>
              <Box
                padding="$4"
                borderRadius="$3"
                backgroundColor={
                  selectedGender === gender ? "$accentPrimary" : "$backgroundSecondary"
                }
                style={{ borderCurve: "continuous" }}
                alignItems="center"
                gap="$2"
                opacity={selectedGender === gender ? 1 : 0.7}>
                <Text
                  size="lg"
                  fontWeight="700"
                  color={selectedGender === gender ? "white" : "$typography"}>
                  {t(UMRAH_AUDIENCE_TEXT[gender].title)}
                </Text>
              </Box>
            </Pressable>
          ))}
        </HStack>

        {selectedGender && (
          <Animated.View entering={reduceMotion ? undefined : FadeIn.duration(300)}>
            <VStack gap="$4">
              <HStack
                justifyContent="center"
                paddingVertical="$2"
                accessible={false}
                importantForAccessibility="no-hide-descendants">
                {showsMen ? <IhramMale size={figureSize} /> : null}
                {showsWomen ? <IhramFemale size={figureSize} /> : null}
              </HStack>

              {showsMen ? (
                <VStack gap="$3">
                  <Text size="md" fontWeight="600" color="$typography">
                    {t("umrah.prepare.ihram.menTitle")}
                  </Text>
                  <VStack gap="$2.5">
                    <NumberedItem n={1} text={t("umrah.prepare.ihram.menRida")} />
                    <NumberedItem n={2} text={t("umrah.prepare.ihram.menIzar")} />
                    <Text size="xs" color="$typographySecondary" paddingTop="$1">
                      {t("umrah.prepare.ihram.menRules")}
                    </Text>
                  </VStack>
                </VStack>
              ) : null}

              {showsWomen ? (
                <VStack gap="$3">
                  <Text size="md" fontWeight="600" color="$typography">
                    {t("umrah.prepare.ihram.womenTitle")}
                  </Text>
                  <VStack gap="$2.5">
                    <NumberedItem n={1} text={t("umrah.prepare.ihram.womenHijab")} />
                    <NumberedItem n={2} text={t("umrah.prepare.ihram.womenHands")} />
                    <Text size="xs" color="$typographySecondary" paddingTop="$1">
                      {t("umrah.prepare.ihram.womenClothing")}
                    </Text>
                  </VStack>
                </VStack>
              ) : null}

              <Divider />

              <VStack gap="$3">
                <Text size="md" fontWeight="600" color="$typography">
                  {t("umrah.prepare.ihram.ghusl")}
                </Text>
                <Text size="sm" color="$typographySecondary">
                  {t("umrah.prepare.ihram.ghuslDesc")}
                </Text>
              </VStack>

              <Divider />

              <VStack gap="$3">
                <Text size="md" fontWeight="600" color="$typography">
                  {t("umrah.prepare.ihram.niyyahTitle")}
                </Text>
                <Card borderRadius="$3" style={{ borderCurve: "continuous" }}>
                  <Text
                    size="lg"
                    fontWeight="600"
                    color="$typography"
                    textAlign="center"
                    selectable>
                    {t("umrah.prepare.ihram.niyyahText")}
                  </Text>
                </Card>
              </VStack>

              <Divider />

              <VStack gap="$3">
                <Text size="md" fontWeight="600" color="$typography">
                  {t("umrah.prepare.ihram.ishtiraat")}
                </Text>
                <Text size="sm" color="$typographySecondary">
                  {t("umrah.prepare.ihram.ishtiraatDesc")}
                </Text>
                <Card borderRadius="$3" style={{ borderCurve: "continuous" }}>
                  <Text
                    size="lg"
                    fontWeight="600"
                    color="$typography"
                    textAlign="center"
                    selectable>
                    {t("umrah.prepare.ihram.ishtiraatText")}
                  </Text>
                </Card>
              </VStack>
            </VStack>
          </Animated.View>
        )}

        {!selectedGender && (
          <Box padding="$6" alignItems="center">
            <Text size="sm" color="$typographySecondary" textAlign="center">
              {t("umrah.prepare.gender.select")}
            </Text>
          </Box>
        )}
      </ScrollView>
    </Background>
  );
}

const NumberedItem = ({ n, text }: { n: number; text: string }) => (
  <HStack gap="$3" alignItems="flex-start" accessible accessibilityLabel={text}>
    <NumberBadge n={n} size="md" />
    <Text
      size="sm"
      color="$typographySecondary"
      flex={1}
      paddingTop="$0.5"
      importantForAccessibility="no">
      {text}
    </Text>
  </HStack>
);

const Divider = () => <Box height={1} backgroundColor="$outline" opacity={0.3} />;
