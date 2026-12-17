import { PreferencesPane } from "@/app/settings/preferences";
import { SettingsList } from "@/components/settings/SettingsList";
import { useSettingsListProps } from "@/components/settings/useSettingsListProps";
import { NARROW, PanePair } from "@/components/ui/pane-pair";
import { ScreenSky } from "@/components/ui/sky-background";

const SettingsScreen = () => {
  const listProps = useSettingsListProps();
  return (
    <ScreenSky>
      <PanePair
        start={<SettingsList {...listProps} />}
        end={<PreferencesPane />}
        narrow={NARROW.START}
      />
    </ScreenSky>
  );
};

export default SettingsScreen;
