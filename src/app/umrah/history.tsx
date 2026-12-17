import { ScreenSky } from "@/components/ui/sky-background";
import { UmrahHistoryList } from "@/components/umrah/UmrahHistoryList";

export { UMRAH_HISTORY_PART } from "@/components/umrah/UmrahHistoryList";

/** Each finished Umrah kept on the device, newest first. */
const UmrahHistoryScreen = () => (
  <ScreenSky>
    <UmrahHistoryList />
  </ScreenSky>
);

export default UmrahHistoryScreen;
