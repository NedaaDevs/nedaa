import { useTranslation } from "react-i18next";
import { ScrollView } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Background } from "@/components/ui/background";
import { centredOnExpanded, EXPANDED_WIDTH } from "@/components/ui/expanded";
import { ScreenHeader } from "@/components/ui/screen-header";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { UmrahChecklist } from "@/components/umrah/UmrahChecklist";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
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

  return (
    <Background>
      <ScreenHeader
        variant="bar"
        title={t("umrah.prepare.checklist.heading")}
        back={{ fallback: BACK_DESTINATION.UMRAH_PREPARE }}
      />
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom }}>
        <VStack
          padding="$group"
          paddingBottom="$section"
          gap="$3"
          {...centredOnExpanded(EXPANDED_WIDTH.COLUMN)}>
          <Text size="sm" typography="helper" color="$muted">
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
          <Text size="xs" typography="helper" color="$muted">
            {t("umrah.prepare.checklist.kept")}
          </Text>
        </VStack>
      </ScrollView>
    </Background>
  );
};

export default PrepareChecklistScreen;
