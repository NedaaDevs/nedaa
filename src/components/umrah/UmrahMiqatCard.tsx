import { useTranslation } from "react-i18next";
import { useRouter } from "expo-router";

import { Button } from "@/components/ui/button";
import { Callout, CALLOUT_TONE } from "@/components/ui/callout";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { MIQAT_POINTS } from "@/constants/UmrahMiqat";
import { AppLocale } from "@/enums/app";
import { useAppStore } from "@/stores/app";
import { usePreferencesStore } from "@/stores/preferences";
import { useUmrahGuideStore } from "@/stores/umrahGuide";
import { localizeDigits } from "@/utils/digits";

/** The way into the miqat finder: a button that reads as one. */
const FinderButton = ({ label, onPress }: { label: string; onPress: () => void }) => {
  const { t } = useTranslation();
  return (
    <Button
      size="lg"
      intent="outline"
      marginTop="$2"
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityHint={t("a11y.umrah.miqatFinderHint")}>
      <Button.Text>{label}</Button.Text>
    </Button>
  );
};

/** The miqat found in Prepare, or the way to find it. */
export const UmrahMiqatCard = () => {
  const { t } = useTranslation();
  const router = useRouter();
  const locale = useAppStore((state) => state.locale);
  const western = usePreferencesStore((state) => state.useWesternNumerals);
  const chosen = useUmrahGuideStore((state) => state.selectedMiqat);
  const miqat = MIQAT_POINTS.find((point) => point.id === chosen);
  const arabic = locale === AppLocale.AR;
  const findMiqat = () => router.push(BACK_DESTINATION.UMRAH_MIQAT.href);

  const distance = miqat
    ? t("umrah.prepare.miqat.distanceKm", {
        distance: localizeDigits(String(miqat.distanceFromMakkahKm), locale, western),
      })
    : "";
  const alternate = miqat ? (arabic ? miqat.alternateNameAr : miqat.alternateNameEn) : "";

  return (
    <VStack gap="$3">
      <VStack
        gap="$1.5"
        padding="$group"
        borderRadius="$card"
        borderWidth={1.5}
        borderColor="$border"
        backgroundColor="$surface">
        <Text size="xs" typography="helper" color="$muted">
          {t("umrah.miqat.kicker")}
        </Text>
        {miqat ? (
          <>
            <Text size="xl" bold typography="title" color="$fg">
              {arabic ? miqat.nameAr : miqat.nameEn}
            </Text>
            <Text size="sm" typography="body" color="$muted">
              {alternate ? t("a11y.join", { first: alternate, second: distance }) : distance}
            </Text>
            <FinderButton label={t("umrah.miqat.change")} onPress={findMiqat} />
          </>
        ) : (
          <>
            <Text size="xl" bold typography="title" color="$fg">
              {t("umrah.miqat.notSet")}
            </Text>
            <Text size="sm" typography="body" color="$muted">
              {t("umrah.miqat.dependsOn")}
            </Text>
            <FinderButton label={t("umrah.miqat.find")} onPress={findMiqat} />
          </>
        )}
      </VStack>
      {miqat?.isInsideMakkah ? (
        <Callout
          tone={CALLOUT_TONE.INFO}
          live={false}
          body={t("umrah.prepare.miqat.insideResult")}
        />
      ) : (
        <Callout
          tone={CALLOUT_TONE.INFO}
          live={false}
          title={t("umrah.prepare.miqat.byAirplane")}
          body={t("umrah.prepare.miqat.byAirplaneDesc")}
        />
      )}
    </VStack>
  );
};
