import { useState } from "react";
import { useTranslation } from "react-i18next";
import { Linking } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useRouter } from "expo-router";

import { Box } from "@/components/ui/box";
import { ListGroup } from "@/components/ui/list-group";
import { LIST_ROW_VARIANT, ListRow } from "@/components/ui/list-row";
import { ScreenHeader } from "@/components/ui/screen-header";
import { ScreenContent } from "@/components/ui/screen-content";
import { ScreenSky, SkyOccluder, SkyScrollView } from "@/components/ui/sky-background";
import { Text } from "@/components/ui/text";
import { UmrahAudienceSheet } from "@/components/umrah/UmrahAudienceSheet";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { BelowFixedBar } from "@/contexts/UnderStatusBarContext";
import { getMinistryLink, PRE_UMRAH_CHECKLIST } from "@/constants/UmrahChecklist";
import { IHRAM_PROHIBITIONS } from "@/constants/UmrahProhibitions";
import type { Gender } from "@/enums/umrah";
import { useAppStore } from "@/stores/app";
import { usePreferencesStore } from "@/stores/preferences";
import { useUmrahGuideStore } from "@/stores/umrahGuide";
import { localizeDigits } from "@/utils/digits";
import { AppLogger } from "@/utils/appLogger";
import { audienceValueKey } from "@/utils/umrahAudience";
import { checklistDone } from "@/utils/umrahChecklist";
import { findMiqat, miqatName } from "@/utils/umrahMiqat";

const log = AppLogger.create("umrah");

/** Prepare for Umrah: each part with its value, then the Ministry's guide. */
const PrepareScreen = () => {
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const locale = useAppStore((state) => state.locale);
  const western = usePreferencesStore((state) => state.useWesternNumerals);
  const audience = useUmrahGuideStore((state) => state.selectedGender);
  const setAudience = useUmrahGuideStore((state) => state.setSelectedGender);
  const miqat = findMiqat(useUmrahGuideStore((state) => state.selectedMiqat));
  const ticked = useUmrahGuideStore((state) => state.preChecklist);
  const [choosing, setChoosing] = useState(false);

  const digits = (count: number) => localizeDigits(String(count), locale, western);
  const audienceKey = audienceValueKey(audience);
  const ministry = t("umrah.prepare.ministry");
  const opensBrowser = t("umrah.prepare.opensBrowser");
  const opens = (title: string) => ({ title, hint: t("a11y.opens", { name: title }) });

  const onAudience = (next: Gender) => {
    setAudience(next);
    setChoosing(false);
  };

  return (
    <ScreenSky>
      <Box paddingTop={insets.top}>
        <SkyOccluder>
          <ScreenHeader
            variant="bar"
            title={t("umrah.prepare.title")}
            back={{ fallback: BACK_DESTINATION.UMRAH }}
          />
        </SkyOccluder>
      </Box>
      <BelowFixedBar>
        <SkyScrollView contentContainerStyle={{ paddingBottom: insets.bottom }}>
          <SkyOccluder column>
            <ScreenContent paddingTop="$group" paddingBottom="$section" gap="$section">
              <ListGroup>
                <ListRow
                  variant={LIST_ROW_VARIANT.GROUPED}
                  title={t("umrah.menu.audience")}
                  value={t(audienceKey ?? "umrah.miqat.notSet")}
                  hint={t("a11y.umrah.audienceHint")}
                  onPress={() => setChoosing(true)}
                />
                <ListRow
                  variant={LIST_ROW_VARIANT.GROUPED}
                  title={t("umrah.prepare.miqat.title")}
                  value={miqat ? miqatName(miqat, locale) : t("umrah.miqat.notSet")}
                  hint={t("a11y.umrah.miqatFinderHint")}
                  onPress={() => router.push(BACK_DESTINATION.UMRAH_MIQAT.href)}
                />
                <ListRow
                  variant={LIST_ROW_VARIANT.GROUPED}
                  {...opens(t("umrah.prepare.garments.title"))}
                  status={t("umrah.prepare.garments.status")}
                  onPress={() => router.push(BACK_DESTINATION.UMRAH_IHRAM.href)}
                />
                <ListRow
                  variant={LIST_ROW_VARIANT.GROUPED}
                  {...opens(t("umrah.prepare.prohibitions.title"))}
                  value={digits(IHRAM_PROHIBITIONS.length)}
                  onPress={() => router.push(BACK_DESTINATION.UMRAH_PROHIBITIONS.href)}
                />
                <ListRow
                  variant={LIST_ROW_VARIANT.GROUPED}
                  {...opens(t("umrah.prepare.checklist.heading"))}
                  value={t("umrah.prepare.checklist.value", {
                    done: digits(checklistDone(ticked)),
                    total: digits(PRE_UMRAH_CHECKLIST.length),
                  })}
                  onPress={() => router.push(BACK_DESTINATION.UMRAH_CHECKLIST.href)}
                />
                <ListRow
                  variant={LIST_ROW_VARIANT.GROUPED}
                  title={ministry}
                  status={opensBrowser}
                  linkLabel={t("a11y.join", { first: ministry, second: opensBrowser })}
                  onPress={() =>
                    Linking.openURL(getMinistryLink(locale)).catch((error) =>
                      log.e("UmrahPrepare", "Ministry guide failed to open", error)
                    )
                  }
                />
              </ListGroup>
              <Text size="helper" typography="helper" color="$mutedSky" textAlign="center">
                {t("umrah.prepare.source")}
              </Text>
            </ScreenContent>
          </SkyOccluder>
        </SkyScrollView>
      </BelowFixedBar>

      <UmrahAudienceSheet
        isOpen={choosing}
        current={audience}
        confirmLabel={t("common.save")}
        onConfirm={onAudience}
        onClose={() => setChoosing(false)}
      />
    </ScreenSky>
  );
};

export default PrepareScreen;
