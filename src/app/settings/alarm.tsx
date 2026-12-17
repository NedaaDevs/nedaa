import { AlarmList } from "@/components/alarm/hub/AlarmList";
import { ScreenSky } from "@/components/ui/sky-background";

/** The Alarms screen: a gate while one is needed, then the alarms. */
const AlarmSettings = () => (
  <ScreenSky>
    <AlarmList />
  </ScreenSky>
);

export default AlarmSettings;
