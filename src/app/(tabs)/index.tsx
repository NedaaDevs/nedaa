import { use, type ReactNode } from "react";
import { useSafeAreaInsets } from "react-native-safe-area-context";

// Components
import {
  ComingOccasions,
  OCCASIONS_SURFACE,
  TodayOccasion,
} from "@/components/hijri/ComingOccasions";
import { Box } from "@/components/ui/box";
import { NARROW, PanePair } from "@/components/ui/pane-pair";
import { ScreenContent } from "@/components/ui/screen-content";
import { ScreenSky, SkyScrollView } from "@/components/ui/sky-background";
import { DaySimulator, DaySimulatorButton } from "@/components/today/DaySimulator";
import { OtherTimes } from "@/components/today/OtherTimes";
import { PrayerGrid } from "@/components/today/PrayerGrid";
import { PrayerTimesState } from "@/components/today/PrayerTimesState";
import { TodayHeader } from "@/components/today/TodayHeader";
import { TodayHero } from "@/components/today/TodayHero";
import { TODAY_NOTE, TodayNote, useTodayNote } from "@/components/today/TodayNote";
import ActiveAlarmBanner from "@/components/ActiveAlarmBanner";
import { PrayerDetailPane } from "@/components/prayer-detail/PrayerDetailPane";
import { PrayerDetailSheet } from "@/components/prayer-detail/PrayerDetailSheet";

// Contexts
import { PanePairedContext } from "@/contexts/PaneWidthContext";

// Constants
import { DAY_RUN_KIND } from "@/constants/DayRun";
import { PANES } from "@/constants/Panes";
import { TODAY_SCREEN_PART, TODAY_STYLE } from "@/constants/Today";

// Hooks
import { DEVICE_CLASS, useDeviceClass } from "@/hooks/useDeviceClass";
import { usePaneLayout } from "@/hooks/usePaneLayout";
import { usePrayerDetail } from "@/hooks/usePrayerDetail";
import { useScreenLive } from "@/hooks/useScreenLive";
import { useTabBarInset } from "@/hooks/useTabBarInset";

// Stores
import { usePreferencesStore } from "@/stores/preferences";

/** The prayers and what follows them: under the countdown, or level with the header beside it. */
const DayColumn = ({ children }: { children: ReactNode }) => {
  const paired = use(PanePairedContext);
  return (
    <ScreenContent testID={TODAY_SCREEN_PART.DAY} paddingTop={paired ? "$2" : "$3.5"} gap="$3.5">
      {children}
    </ScreenContent>
  );
};

const MainScreen = () => {
  const live = useScreenLive();
  const insets = useSafeAreaInsets();
  const tabBarInset = useTabBarInset();
  const showOccasions = usePreferencesStore((state) => state.showImportantDaysOnHome);
  const todayStyle = usePreferencesStore((state) => state.todayStyle);
  const bowl = todayStyle === TODAY_STYLE.BOWL;
  // A card opens its prayer's details; the card and its mark on the line stay lit.
  const detail = usePrayerDetail();
  // Details open beside the prayers on an expanded window with two panes; a
  // phone keeps the sheet, even turned wide enough for two.
  const deviceClass = useDeviceClass();
  const panes = usePaneLayout().panes;
  const besideRoom = deviceClass === DEVICE_CLASS.EXPANDED && panes === PANES.TWO;
  const beside = besideRoom ? detail.prayerId : undefined;
  const note = useTodayNote();

  return (
    <DaySimulator kind={DAY_RUN_KIND.DEBUG}>
      <ScreenSky>
        {/* The sky runs under both bars; the content pads itself clear of them. */}
        <SkyScrollView
          testID={TODAY_SCREEN_PART.SCROLL}
          contentContainerStyle={{ paddingTop: insets.top, paddingBottom: tabBarInset }}
          showsVerticalScrollIndicator={false}>
          {/* One tree at any width, so a fold keeps the count's state and the opened card. */}
          <PanePair
            start={
              // More air around the date and the prayer; the day below sits closer.
              <ScreenContent testID={TODAY_SCREEN_PART.CONTENT} paddingTop="$2" gap="$heroGap">
                <ActiveAlarmBanner />
                <TodayHeader />
                {/* A note on the times or the alerts comes before the count it qualifies. */}
                <TodayNote />
                {/* The countdown, in its bowl or alone; hidden, not unmounted, under a prayer's details. */}
                <Box testID={TODAY_SCREEN_PART.FOCUS} display={beside ? "none" : "flex"}>
                  <TodayHero
                    todayStyle={todayStyle}
                    selected={detail.prayerId}
                    paused={!live || beside !== undefined}
                  />
                </Box>
                {beside ? (
                  <Box testID={TODAY_SCREEN_PART.DETAIL}>
                    <PrayerDetailPane
                      prayerId={beside}
                      onClose={detail.close}
                      finalFocusRef={detail.openerRef}
                    />
                  </Box>
                ) : null}
              </ScreenContent>
            }
            end={
              <DayColumn>
                <PrayerGrid selected={detail.prayerId} onSelect={detail.open} progress={!bowl} />
                {showOccasions ? <TodayOccasion /> : null}
                <OtherTimes askedAbove={note === TODAY_NOTE.NOTIFICATIONS} />
                <PrayerTimesState />
                {showOccasions ? <ComingOccasions surface={OCCASIONS_SURFACE.TODAY} /> : null}
                <DaySimulatorButton />
              </DayColumn>
            }
            narrow={NARROW.STACKED}
          />
        </SkyScrollView>
        <PrayerDetailSheet
          prayerId={besideRoom ? undefined : detail.prayerId}
          onClose={detail.close}
          finalFocusRef={detail.openerRef}
        />
      </ScreenSky>
    </DaySimulator>
  );
};

export default MainScreen;
