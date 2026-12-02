import { Linking, ScrollView } from "react-native";
import { useTranslation } from "react-i18next";
import { useRouter } from "expo-router";

import { Background } from "@/components/ui/background";
import { Card } from "@/components/ui/card";
import { Box } from "@/components/ui/box";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { Pressable } from "@/components/ui/pressable";
import { HStack } from "@/components/ui/hstack";
import { Icon } from "@/components/ui/icon";
import { ScreenHeader } from "@/components/ui/screen-header";

import { ExternalLink, Shirt, MapPin, ShieldAlert } from "lucide-react-native";
import { useHaptic } from "@/hooks/useHaptic";
import { HAPTIC_FEEDBACK } from "@/constants/Haptics";
import { getMinistryLink } from "@/constants/UmrahChecklist";

export default function PrepareIndexScreen() {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const selectionHaptic = useHaptic(HAPTIC_FEEDBACK.SELECTION);

  const cards = [
    {
      titleKey: "umrah.prepare.ihram",
      subtitleKey: "umrah.prepare.ihramSubtitle",
      icon: Shirt,
      route: "/umrah/prepare/ihram",
    },
    {
      titleKey: "umrah.prepare.miqat",
      subtitleKey: "umrah.prepare.miqatSubtitle",
      icon: MapPin,
      route: "/umrah/prepare/miqat",
    },
    {
      titleKey: "umrah.prepare.prohibitions",
      subtitleKey: "umrah.prepare.prohibitionsSubtitle",
      icon: ShieldAlert,
      route: "/umrah/prepare/prohibitions",
    },
  ] as const;

  const handleCardPress = async (route: string) => {
    await selectionHaptic();
    router.push(route as any);
  };

  return (
    <Background>
      <ScreenHeader variant="bar" title={t("umrah.prepare.title")} back />

      <ScrollView contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 40, gap: 16 }}>
        <VStack gap="$3" paddingTop="$4">
          {cards.map((card) => (
            <Pressable
              key={card.route}
              onPress={() => handleCardPress(card.route)}
              accessibilityRole="button"
              accessibilityLabel={t("a11y.join", {
                first: t(card.titleKey),
                second: t(card.subtitleKey),
              })}
              accessibilityHint={t("a11y.umrah.opensGuideHint")}>
              <Card
                borderRadius="$3"
                flexDirection="row"
                style={{ borderCurve: "continuous" }}
                alignItems="center"
                gap="$3">
                <Box
                  width={44}
                  height={44}
                  borderRadius={22}
                  borderWidth={1.5}
                  borderColor="$accentPrimary"
                  backgroundColor="$background"
                  alignItems="center"
                  justifyContent="center">
                  <Icon as={card.icon} size="md" color="$accentPrimary" />
                </Box>
                <VStack flex={1} gap="$0.5">
                  <Text size="md" fontWeight="600" color="$typography">
                    {t(card.titleKey)}
                  </Text>
                  <Text size="sm" color="$typographySecondary">
                    {t(card.subtitleKey)}
                  </Text>
                </VStack>
              </Card>
            </Pressable>
          ))}
        </VStack>

        <Pressable
          onPress={() => Linking.openURL(getMinistryLink(i18n.language))}
          minHeight="$target"
          justifyContent="center"
          accessibilityRole="link"
          accessibilityLabel={t("umrah.prepare.source")}>
          <HStack alignItems="center" justifyContent="center" gap="$1.5">
            <Icon as={ExternalLink} size="xs" color="$muted" />
            <Text size="xs" color="$muted">
              {t("umrah.prepare.source")}
            </Text>
          </HStack>
        </Pressable>
      </ScrollView>
    </Background>
  );
}
