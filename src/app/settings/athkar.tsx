import { useTranslation } from "react-i18next";
// Components
import Settings from "@/components/athkar/Settings";
import { ScreenHeader } from "@/components/ui/screen-header";
import { ScreenSky } from "@/components/ui/sky-background";

const AthkarSettings = () => {
  const { t } = useTranslation();

  return (
    // The sky runs under the status bar; the settings pad clear of it.
    <ScreenSky>
      <Settings header={<ScreenHeader title={t("settings.athkar.title")} back={true} />} />
    </ScreenSky>
  );
};

export default AthkarSettings;
