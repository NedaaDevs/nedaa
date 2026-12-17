import { use } from "react";
import { useTranslation } from "react-i18next";
import { Linking } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Box } from "@/components/ui/box";
import { ListGroup } from "@/components/ui/list-group";
import { LIST_ROW_VARIANT, ListRow } from "@/components/ui/list-row";
import { ScreenContent } from "@/components/ui/screen-content";
import { ScreenHeader } from "@/components/ui/screen-header";
import { SkyOccluder, SkyScrollView } from "@/components/ui/sky-background";
import { Text } from "@/components/ui/text";
import { BACK_DESTINATION, type BackDestination } from "@/constants/BackDestinations";
import { BelowFixedBar } from "@/contexts/UnderStatusBarContext";
import { getMinistryLink, PRE_UMRAH_CHECKLIST } from "@/constants/UmrahChecklist";
import { IHRAM_PROHIBITIONS } from "@/constants/UmrahProhibitions";
import { OpenBesideContext, useOpenDetail } from "@/hooks/useOpenDetail";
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
export const UmrahPrepareList = ({ onOpenAudience }: { onOpenAudience: () => void }) => {
  const { t } = useTranslation();
  const openDetail = useOpenDetail();
  const beside = use(OpenBesideContext);
  const insets = useSafeAreaInsets();
  const locale = useAppStore((state) => state.locale);
  const western = usePreferencesStore((state) => state.useWesternNumerals);
  const audience = useUmrahGuideStore((state) => state.selectedGender);
  const miqat = findMiqat(useUmrahGuideStore((state) => state.selectedMiqat));
  const ticked = useUmrahGuideStore((state) => state.preChecklist);

  const digits = (count: number) => localizeDigits(String(count), locale, western);
  const audienceKey = audienceValueKey(audience);
  const ministry = t("umrah.prepare.ministry");
  const opensBrowser = t("umrah.prepare.opensBrowser");
  const opens = (title: string) => ({ title, hint: t("a11y.opens", { name: title }) });

  const topic = (destination: BackDestination) => ({
    selected: beside?.open.route === destination.route,
    onPress: () => openDetail(destination, {}),
  });

  return (
    <>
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
                  onPress={onOpenAudience}
                />
                <ListRow
                  variant={LIST_ROW_VARIANT.GROUPED}
                  title={t("umrah.prepare.miqat.title")}
                  value={miqat ? miqatName(miqat, locale) : t("umrah.miqat.notSet")}
                  hint={t("a11y.umrah.miqatFinderHint")}
                  {...topic(BACK_DESTINATION.UMRAH_MIQAT)}
                />
                <ListRow
                  variant={LIST_ROW_VARIANT.GROUPED}
                  {...opens(t("umrah.prepare.garments.title"))}
                  status={t("umrah.prepare.garments.status")}
                  {...topic(BACK_DESTINATION.UMRAH_IHRAM)}
                />
                <ListRow
                  variant={LIST_ROW_VARIANT.GROUPED}
                  {...opens(t("umrah.prepare.prohibitions.title"))}
                  value={digits(IHRAM_PROHIBITIONS.length)}
                  {...topic(BACK_DESTINATION.UMRAH_PROHIBITIONS)}
                />
                <ListRow
                  variant={LIST_ROW_VARIANT.GROUPED}
                  {...opens(t("umrah.prepare.checklist.heading"))}
                  value={t("umrah.prepare.checklist.value", {
                    done: digits(checklistDone(ticked)),
                    total: digits(PRE_UMRAH_CHECKLIST.length),
                  })}
                  {...topic(BACK_DESTINATION.UMRAH_CHECKLIST)}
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
    </>
  );
};

/** The detail pane while no topic is open. */
export const UmrahPrepareFirst = () => {
  const { t } = useTranslation();
  return (
    <ScreenContent flex={1} alignItems="center" justifyContent="center">
      <Text size="sm" typography="helper" color="$mutedSky" textAlign="center">
        {t("umrah.prepare.choose")}
      </Text>
    </ScreenContent>
  );
};

export const useHasUmrahPrepareTopics = () => true;
