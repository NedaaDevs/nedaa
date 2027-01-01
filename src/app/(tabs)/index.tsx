import { use, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import type { HostInstance, ViewInstance } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

// Components
import { PromptCard } from "@/components/feedback-prompts/PromptCard";
import {
  ComingOccasions,
  OCCASIONS_SURFACE,
  TodayOccasion,
} from "@/components/hijri/ComingOccasions";
import { Box } from "@/components/ui/box";
import { NARROW, PanePair } from "@/components/ui/pane-pair";
import { ScreenContent } from "@/components/ui/screen-content";
import { ScreenSky, SkyScrollView } from "@/components/ui/sky-background";
import { DaySimulator } from "@/components/today/DaySimulator";
import { DebugMenu } from "@/components/today/DebugMenu";
import { OtherTimes } from "@/components/today/OtherTimes";
import { PrayerGrid } from "@/components/today/PrayerGrid";
import { PrayerTimesState } from "@/components/today/PrayerTimesState";
import { TodayHeader } from "@/components/today/TodayHeader";
import { TodayHero } from "@/components/today/TodayHero";
import { TODAY_NOTE, TodayNote, useTodayNote } from "@/components/today/TodayNote";
import ActiveAlarmBanner from "@/components/ActiveAlarmBanner";
import { PrayerDetailPane } from "@/components/prayer-detail/PrayerDetailPane";
import { PrayerDetailSheet } from "@/components/prayer-detail/PrayerDetailSheet";
import { UpdateNotice } from "@/components/update/UpdateNotice";

// Contexts
import { PanePairedContext } from "@/contexts/PaneWidthContext";

// Constants
import { DAY_RUN_KIND } from "@/constants/DayRun";
import { PANES } from "@/constants/Panes";
import { TODAY_SCREEN_PART, TODAY_STYLE } from "@/constants/Today";

// Hooks
import { useBigSky } from "@/hooks/useBigSky";
import { DEVICE_CLASS, useDeviceClass } from "@/hooks/useDeviceClass";
import { usePaneLayout } from "@/hooks/usePaneLayout";
import { usePrayerDetail } from "@/hooks/usePrayerDetail";
import { useScreenLive } from "@/hooks/useScreenLive";
import { useTabBarInset } from "@/hooks/useTabBarInset";
import { useUpdateToShow } from "@/hooks/useUpdateToShow";

// Stores
import { usePreferencesStore } from "@/stores/preferences";

/** The prayers and what follows them: under the countdown, or level with the header beside it. */
const DayColumn = ({
  children,
  ...column
}: {
  maxWidth?: number;
  flexGrow?: number;
  children: ReactNode;
}) => {
  const paired = use(PanePairedContext);
  return (
    <ScreenContent
      testID={TODAY_SCREEN_PART.DAY}
      paddingTop={paired ? "$2" : "$3.5"}
      gap="$3.5"
      {...column}>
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
  // With room for a large bowl the page is one wide column, its details in the sheet.
  const large = useBigSky();
  // Under a list that stands open, the spare height goes around the bowl and under the prayers.
  const spread = large?.otherTimes.open === true;
  const grow = spread ? 1 : undefined;
  const column = large && { maxWidth: large.column, flexGrow: grow };
  // Elsewhere details open beside the prayers on an expanded window with two
  // panes; a phone keeps the sheet, even turned wide enough for two.
  const deviceClass = useDeviceClass();
  const panes = usePaneLayout().panes;
  const besideRoom = !large && deviceClass === DEVICE_CLASS.EXPANDED && panes === PANES.TWO;
  const beside = besideRoom ? detail.prayerId : undefined;
  const sheetPrayer = besideRoom ? undefined : detail.prayerId;
  // A fold that moves open details out of the sheet leaves reader focus to the
  // sheet, which hands it to the pane's title once it is gone; a choice clears it.
  const [seen, setSeen] = useState({ sheet: sheetPrayer, prayer: detail.prayerId });
  const [handedOver, setHandedOver] = useState(false);
  if (seen.sheet !== sheetPrayer || seen.prayer !== detail.prayerId) {
    setSeen({ sheet: sheetPrayer, prayer: detail.prayerId });
    setHandedOver(
      seen.sheet !== undefined && sheetPrayer === undefined && seen.prayer === detail.prayerId
    );
  }
  const paneTitle = useRef<ViewInstance>(null);
  // Read once the sheet is gone: the pane's title when the details moved there, else the card.
  const sheetReturn = useMemo<RefObject<HostInstance | null>>(
    () => ({
      get current() {
        return paneTitle.current ?? detail.openerRef.current;
      },
    }),
    [detail.openerRef]
  );
  const note = useTodayNote();
  // One card asks at a time; a newer version goes before a question.
  const update = useUpdateToShow();

  return (
    <DaySimulator kind={DAY_RUN_KIND.DEBUG}>
      <ScreenSky>
        {/* The sky runs under both bars; the content pads itself clear of them. */}
        <SkyScrollView
          testID={TODAY_SCREEN_PART.SCROLL}
          contentContainerStyle={{
            flexGrow: grow,
            paddingTop: insets.top,
            paddingBottom: Math.max(tabBarInset, insets.bottom),
          }}
          showsVerticalScrollIndicator={false}>
          {/* One tree at any width, so a fold keeps the count's state and the opened card. */}
          <PanePair
            start={
              // More air around the date and the prayer; the day below sits closer.
              <ScreenContent
                testID={TODAY_SCREEN_PART.CONTENT}
                paddingTop="$2"
                gap="$heroGap"
                {...column}>
                <ActiveAlarmBanner />
                <TodayHeader brief={large?.briefHeader} />
                {/* A note on the times or the alerts comes before the count it qualifies. */}
                <TodayNote />
                {/* The countdown, in its bowl or alone; hidden, not unmounted, under a prayer's details. */}
                <Box
                  testID={TODAY_SCREEN_PART.FOCUS}
                  display={beside ? "none" : "flex"}
                  flexGrow={grow}
                  justifyContent="center">
                  <TodayHero
                    todayStyle={todayStyle}
                    selected={detail.prayerId}
                    paused={!live || beside !== undefined}
                    hidden={beside !== undefined}
                    large={large ?? undefined}
                  />
                </Box>
                {beside ? (
                  <Box testID={TODAY_SCREEN_PART.DETAIL}>
                    <PrayerDetailPane
                      prayerId={beside}
                      onClose={detail.close}
                      titleRef={paneTitle}
                      handedOver={handedOver}
                      finalFocusRef={detail.openerRef}
                    />
                  </Box>
                ) : null}
              </ScreenContent>
            }
            end={
              <DayColumn {...column}>
                <Box marginBottom={spread ? "auto" : undefined}>
                  <PrayerGrid
                    selected={detail.prayerId}
                    onSelect={detail.open}
                    progress={!bowl}
                    tall={large?.cards}
                  />
                </Box>
                {showOccasions ? <TodayOccasion /> : null}
                <UpdateNotice />
                {update ? null : <PromptCard />}
                <OtherTimes askedAbove={note === TODAY_NOTE.NOTIFICATIONS} {...large?.otherTimes} />
                <PrayerTimesState />
                {showOccasions ? <ComingOccasions surface={OCCASIONS_SURFACE.TODAY} /> : null}
              </DayColumn>
            }
            narrow={NARROW.STACKED}
            single={large !== null}
            spread={spread}
          />
        </SkyScrollView>
        <DebugMenu bottom={tabBarInset} />
        <PrayerDetailSheet
          prayerId={sheetPrayer}
          onClose={detail.close}
          finalFocusRef={sheetReturn}
        />
      </ScreenSky>
    </DaySimulator>
  );
};

export default MainScreen;
