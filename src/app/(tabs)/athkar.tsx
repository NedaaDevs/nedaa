import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Settings } from "lucide-react-native";

import AthkarTabs from "@/components/athkar/AthkarTabs";
import { Box } from "@/components/ui/box";
import { ScreenHeader } from "@/components/ui/screen-header";
import { ScreenSky, SkyOccluder } from "@/components/ui/sky-background";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { parseOpenedPeriod } from "@/utils/athkarPeriod";

const Athkar = () => {
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  // A reminder tap names the period to open.
  const opened = parseOpenedPeriod(useLocalSearchParams<{ period?: string; opened?: string }>());

  return (
    // The sky runs under the status bar; the screen pads its own top.
    <ScreenSky>
      <Box flex={1} paddingTop={insets.top}>
        <SkyOccluder>
          <ScreenHeader
            title={t("athkar.title")}
            actions={[
              {
                icon: Settings,
                label: t("a11y.athkar.settings"),
                hint: t("a11y.athkar.settingsHint"),
                onPress: () => router.push(BACK_DESTINATION.SETTINGS_ATHKAR.href),
              },
            ]}
          />
        </SkyOccluder>
        <AthkarTabs opened={opened ?? undefined} />
      </Box>
    </ScreenSky>
  );
};

export default Athkar;
