import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Box } from "@/components/ui/box";
import { Card } from "@/components/ui/card";
import { centredOnExpanded, EXPANDED_WIDTH } from "@/components/ui/expanded";
import { SCREEN_GUTTER } from "@/components/ui/screen-content";
import { Text } from "@/components/ui/text";
import { TextAction } from "@/components/ui/text-action";
import { VStack } from "@/components/ui/vstack";
import { FOUR_STEP_ONBOARDING } from "@/constants/Onboarding";
import { usePersistHydrated } from "@/hooks/usePersistHydrated";
import { usePreferencesStore } from "@/stores/preferences";
import { useQuranReaderStore } from "@/stores/quranReader";

/** Over the reader's floating controls, whose highest layer is 16. */
const LAYER = 20;

/**
 * What the app counts in the Quran, over the foot of its first opening. The
 * counts wait for its OK, and it covers the first download's button until then.
 */
export const UsageNote = () => {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const loaded = usePersistHydrated(useQuranReaderStore.persist);
  const seen = useQuranReaderStore((state) => state.usageNoteSeen);
  const seeUsageNote = useQuranReaderStore((state) => state.seeUsageNote);
  const counting = usePreferencesStore((state) => state.shareUsageStats);
  if (!FOUR_STEP_ONBOARDING || !loaded || seen || !counting) return null;

  return (
    <Box
      position="absolute"
      bottom={insets.bottom}
      left={0}
      right={0}
      zIndex={LAYER}
      paddingHorizontal={SCREEN_GUTTER}
      paddingBottom="$4"
      pointerEvents="box-none">
      <Box {...centredOnExpanded(EXPANDED_WIDTH.COLUMN)}>
        <Card backgroundColor="$raised">
          <VStack gap="$3">
            <Text size="md" typography="body" color="$fg">
              {t("onboarding.complete.usage")}
            </Text>
            <TextAction label={t("common.ok")} onPress={seeUsageNote} />
          </VStack>
        </Card>
      </Box>
    </Box>
  );
};
