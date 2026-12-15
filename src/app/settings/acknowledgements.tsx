import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import Acknowledgements from "@/components/Acknowledgements";
import { ScreenContent } from "@/components/ui/screen-content";
import { ScreenHeader } from "@/components/ui/screen-header";
import { ScreenSky, SkyOccluder, SkyScrollView } from "@/components/ui/sky-background";
import { BACK_DESTINATION } from "@/constants/BackDestinations";

const AcknowledgementsSettings = () => {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();

  return (
    // The sky runs under the status bar; the content pads itself clear of it.
    <ScreenSky>
      <SkyScrollView
        contentContainerStyle={{
          flexGrow: 1,
          paddingTop: insets.top,
          paddingBottom: insets.bottom,
        }}>
        <SkyOccluder column>
          <ScreenHeader
            title={t("settings.acknowledgements.title")}
            subtitle={t("settings.acknowledgements.thanks")}
            back={{ fallback: BACK_DESTINATION.SETTINGS_ABOUT }}
          />
        </SkyOccluder>
        <SkyOccluder column>
          <ScreenContent paddingTop="$2" paddingBottom="$8" gap="$section">
            <Acknowledgements />
          </ScreenContent>
        </SkyOccluder>
      </SkyScrollView>
    </ScreenSky>
  );
};

export default AcknowledgementsSettings;
