import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Box } from "@/components/ui/box";
import { ScreenHeader } from "@/components/ui/screen-header";
import { ScreenContent } from "@/components/ui/screen-content";
import { ScreenSky, SkyOccluder, SkyScrollView } from "@/components/ui/sky-background";
import { Text } from "@/components/ui/text";
import { UmrahChecklist } from "@/components/umrah/UmrahChecklist";
import { UmrahPrepareTopic } from "@/components/umrah/UmrahPrepareScreen";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { BelowFixedBar } from "@/contexts/UnderStatusBarContext";
import { PRE_CHECKLIST_TITLE, PRE_UMRAH_CHECKLIST } from "@/constants/UmrahChecklist";
import { useAppStore } from "@/stores/app";
import { usePreferencesStore } from "@/stores/preferences";
import { useUmrahGuideStore } from "@/stores/umrahGuide";
import { localizeDigits } from "@/utils/digits";
import { checklistDone } from "@/utils/umrahChecklist";

const ITEM_IDS = PRE_UMRAH_CHECKLIST.map((item) => item.id);

/** What to have ready before travelling; the ticks outlast a fresh start. */
const PrepareChecklistScreen = () => {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const locale = useAppStore((state) => state.locale);
  const western = usePreferencesStore((state) => state.useWesternNumerals);
  const ticked = useUmrahGuideStore((state) => state.preChecklist);
  const toggle = useUmrahGuideStore((state) => state.togglePreChecklistItem);
  const digits = (count: number) => localizeDigits(String(count), locale, western);

  const content = (
    <ScreenSky>
      <Box paddingTop={insets.top}>
        <SkyOccluder>
          <ScreenHeader
            variant="bar"
            title={t("umrah.prepare.checklist.heading")}
            back={{ fallback: BACK_DESTINATION.UMRAH_PREPARE }}
          />
        </SkyOccluder>
      </Box>
      <BelowFixedBar>
        <SkyScrollView contentContainerStyle={{ paddingBottom: insets.bottom }}>
          <SkyOccluder column>
            <ScreenContent paddingTop="$group" paddingBottom="$section" gap="$3">
              <Text size="sm" typography="helper" color="$mutedSky">
                {t("umrah.prepare.checklist.ready", {
                  done: digits(checklistDone(ticked)),
                  total: digits(PRE_UMRAH_CHECKLIST.length),
                })}
              </Text>
              <UmrahChecklist
                items={ITEM_IDS}
                checked={ticked}
                onToggle={toggle}
                labelKey={(id) => PRE_CHECKLIST_TITLE[id]}
              />
              <Text size="helper" typography="helper" color="$mutedSky">
                {t("umrah.prepare.checklist.kept")}
              </Text>
            </ScreenContent>
          </SkyOccluder>
        </SkyScrollView>
      </BelowFixedBar>
    </ScreenSky>
  );

  return <UmrahPrepareTopic>{content}</UmrahPrepareTopic>;
};

export default PrepareChecklistScreen;
