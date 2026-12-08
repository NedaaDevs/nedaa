import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { HijriAdjustment } from "@/components/hijri/HijriAdjustment";
import { ScreenContent } from "@/components/ui/screen-content";
import { ScreenHeader } from "@/components/ui/screen-header";
import { ScreenSky, SkyOccluder, SkyScrollView } from "@/components/ui/sky-background";
import { BACK_DESTINATION } from "@/constants/BackDestinations";

/** The screen over its sky. */
const HijriContent = () => {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();

  return (
    // The sky runs under the status bar; the content pads itself clear of it.
    <SkyScrollView
      contentContainerStyle={{
        flexGrow: 1,
        paddingTop: insets.top,
        paddingBottom: insets.bottom,
      }}>
      <SkyOccluder column>
        <ScreenHeader
          title={t("settings.hijri.date.title")}
          back={{ fallback: BACK_DESTINATION.SETTINGS_PROVIDER }}
        />
      </SkyOccluder>

      <ScreenContent paddingTop="$2" paddingBottom="$8" gap="$5">
        <HijriAdjustment section={t("settings.hijri.date.sections.adjustment")} />
      </ScreenContent>
    </SkyScrollView>
  );
};

const HijriSettings = () => (
  <ScreenSky>
    <HijriContent />
  </ScreenSky>
);

export default HijriSettings;
