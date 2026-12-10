import { useSafeAreaInsets } from "react-native-safe-area-context";

// Components
import {
  ComingOccasions,
  OCCASIONS_SURFACE,
  TodayOccasion,
} from "@/components/hijri/ComingOccasions";
import { Box } from "@/components/ui/box";
import { ScreenContent } from "@/components/ui/screen-content";
import { ScreenSky, SkyScrollView } from "@/components/ui/sky-background";
import { DaySimulator, DaySimulatorButton } from "@/components/today/DaySimulator";
import { OtherTimes } from "@/components/today/OtherTimes";
import { PrayerGrid } from "@/components/today/PrayerGrid";
import { PrayerTimesState } from "@/components/today/PrayerTimesState";
import { TodayHeader } from "@/components/today/TodayHeader";
import { TodayHero } from "@/components/today/TodayHero";
import { TODAY_NOTE, TodayNote, useTodayNote } from "@/components/today/TodayNote";
import { UpgradeCard } from "@/components/today/UpgradeCard";
import ActiveAlarmBanner from "@/components/ActiveAlarmBanner";
import { PrayerDetailSheet } from "@/components/prayer-detail/PrayerDetailSheet";

// Constants
import { DAY_RUN_KIND } from "@/constants/DayRun";
import { TODAY_SCREEN_PART, TODAY_STYLE } from "@/constants/Today";

// Hooks
import { usePrayerDetail } from "@/hooks/usePrayerDetail";
import { useScreenLive } from "@/hooks/useScreenLive";
import { useTabBarInset } from "@/hooks/useTabBarInset";

// Stores
import { usePreferencesStore } from "@/stores/preferences";

export default function MainScreen() {
  const live = useScreenLive();
  const insets = useSafeAreaInsets();
  const tabBarInset = useTabBarInset();
  const showOccasions = usePreferencesStore((state) => state.showImportantDaysOnHome);
  const todayStyle = usePreferencesStore((state) => state.todayStyle);
  const bowl = todayStyle === TODAY_STYLE.BOWL;
  // A card opens its prayer's sheet; the card and its mark on the line stay lit.
  const detail = usePrayerDetail();
  const note = useTodayNote();

  return (
    <DaySimulator kind={DAY_RUN_KIND.DEBUG}>
      <ScreenSky>
        {/* The sky runs under both bars; the content pads itself clear of them. */}
        <SkyScrollView
          testID={TODAY_SCREEN_PART.SCROLL}
          contentContainerStyle={{ paddingTop: insets.top, paddingBottom: tabBarInset }}
          showsVerticalScrollIndicator={false}>
          {/* More air around the date and the prayer; the day below sits closer. */}
          <ScreenContent testID={TODAY_SCREEN_PART.CONTENT} paddingTop="$2" gap="$heroGap">
            <ActiveAlarmBanner />
            <TodayHeader />
            {/* A note on the times or the alerts comes before the count it qualifies. */}
            <TodayNote />
            <Box testID={TODAY_SCREEN_PART.DAY} gap="$3.5">
              {/* The countdown sits inside the bowl that draws the day, or alone. */}
              <Box testID={TODAY_SCREEN_PART.FOCUS}>
                <TodayHero todayStyle={todayStyle} selected={detail.prayerId} paused={!live} />
              </Box>
              <PrayerGrid selected={detail.prayerId} onSelect={detail.open} progress={!bowl} />
              {showOccasions ? <TodayOccasion /> : null}
              <UpgradeCard />
              <OtherTimes askedAbove={note === TODAY_NOTE.NOTIFICATIONS} />
              <PrayerTimesState />
              {showOccasions ? <ComingOccasions surface={OCCASIONS_SURFACE.TODAY} /> : null}
              <DaySimulatorButton />
            </Box>
          </ScreenContent>
        </SkyScrollView>
        <PrayerDetailSheet
          prayerId={detail.prayerId}
          onClose={detail.close}
          finalFocusRef={detail.openerRef}
        />
      </ScreenSky>
    </DaySimulator>
  );
}
