import { useState, useEffect, useEffectEvent } from "react";
import { useTranslation } from "react-i18next";
import { ScrollView, useWindowDimensions } from "react-native";
import { useIsFocused, useRouter } from "expo-router";
import type { ParseKeys } from "i18next";

import { LookDock } from "@/components/athkar/looks/LookDock";
import MyAthkarList from "@/components/athkar/MyAthkarList";
import { AthkarSessionScreen } from "@/components/athkar/session/AthkarSessionScreen";
import { useAthkarLandingScreenshotSeed } from "@/components/athkar/useAthkarScreenshotSeed";
import { Box } from "@/components/ui/box";
import { HStack } from "@/components/ui/hstack";
import { HighlightEdge, useElevationShadow } from "@/components/ui/material/edge";
import { Pressable } from "@/components/ui/pressable";
import { SkyOccluder } from "@/components/ui/sky-background";
import { Text } from "@/components/ui/text";
import { ATHKAR_TYPE, MY_ATHKAR_LOCALES, MY_ATHKAR_TAB } from "@/constants/Athkar";
import { useTabBarScroll } from "@/contexts/TabBarScrollContext";
import { isChooserShortScreen, type ChooserMode } from "@/constants/AthkarLookChooser";
import { ELEVATION_LEVEL } from "@/constants/Elevation";
import { useAppVisibility } from "@/hooks/useAppVisibility";
import { useAthkarLookChooser } from "@/hooks/useAthkarLookChooser";
import { useInitializeAthkar } from "@/hooks/useInitializeAthkar";
import { useTabBarInset } from "@/hooks/useTabBarInset";
import { athkarPlayer } from "@/services/athkar-player";
import { useAthkarStore } from "@/stores/athkar";
import type { AthkarState } from "@/types/athkar";
import { PLAYER_STATE } from "@/types/athkar-audio";
import {
  currentAthkarNow,
  samePeriodNow,
  type AthkarPeriod,
  type OpenedPeriod,
} from "@/utils/athkarPeriod";
import { collectionHref } from "@/utils/athkarSessionSource";
import { toCounts, toSessionItems } from "@/utils/athkarSession";

type TabId = AthkarPeriod | typeof MY_ATHKAR_TAB;

/** The period's current dhikr is part-counted, or the pause after one holds. */
const isCountInProgress = (s: AthkarState): boolean => {
  if (s.advancePending) return true;
  const list = s.currentType === ATHKAR_TYPE.MORNING ? s.morningAthkarList : s.eveningAthkarList;
  const item = toSessionItems(list, s.settings.groupOrder)[s.currentAthkarIndex];
  if (!item) return false;
  const count = toCounts(s.currentProgress)[item.id] ?? 0;
  return count > 0 && count < item.target;
};

// `label` is drawn and stays on one line; `name` is spoken in full.
const TAB_TITLE = {
  [ATHKAR_TYPE.MORNING]: { label: "athkar.tab.morning", name: "athkar.morning" },
  [ATHKAR_TYPE.EVENING]: { label: "athkar.tab.evening", name: "athkar.evening" },
  [MY_ATHKAR_TAB]: { label: "athkar.myAthkar", name: "athkar.myAthkar" },
} as const satisfies Record<TabId, { label: ParseKeys; name: ParseKeys }>;

const PERIOD_TABS: readonly TabId[] = [ATHKAR_TYPE.MORNING, ATHKAR_TYPE.EVENING];
const ALL_TABS: readonly TabId[] = [...PERIOD_TABS, MY_ATHKAR_TAB];

// A label holds one line: a label too wide for its tab shrinks to this share of its size.
export const TAB_LABEL_MIN_SCALE = 0.8;

type TabProps = { label: string; name: string; selected: boolean; onPress: () => void };

const Tab = ({ label, name, selected, onPress }: TabProps) => {
  const lift = useElevationShadow(ELEVATION_LEVEL.E1);
  return (
    <Pressable
      role="tab"
      accessibilityLabel={name}
      accessibilityState={{ selected }}
      onPress={onPress}
      flexGrow={1}
      flexBasis={0}
      minHeight="$target"
      paddingHorizontal="$2"
      alignItems="center"
      justifyContent="center"
      borderRadius="$pill"
      backgroundColor={selected ? "$raised" : "transparent"}
      style={selected ? { boxShadow: lift } : undefined}>
      {selected ? <HighlightEdge radius="$pill" /> : null}
      <Text
        size="label"
        fontWeight={selected ? "600" : "500"}
        color={selected ? "$fg" : "$muted"}
        textAlign="center"
        // Android shrinks a label only inside a fixed width.
        alignSelf="stretch"
        // The tab pads the label; no end room on top of it.
        glyph
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={TAB_LABEL_MIN_SCALE}>
        {label}
      </Text>
    </Pressable>
  );
};

type AthkarTabsProps = {
  /** Opens the look chooser in this mode; a first visit opens it unasked. */
  chooser?: ChooserMode;
  /** The period a reminder tap asked for; each new tap opens it again. */
  opened?: OpenedPeriod;
};

const AthkarTabs = ({ chooser: chooserMode, opened }: AthkarTabsProps) => {
  const { t, i18n } = useTranslation();
  const router = useRouter();
  const tabBarInset = useTabBarInset();
  // Its list of collections folds the tab bar as it scrolls.
  const List = useTabBarScroll()?.ScrollView ?? ScrollView;

  const currentType = useAthkarStore((s) => s.currentType);
  const setCurrentType = useAthkarStore((s) => s.setCurrentType);
  const validateDailyStreak = useAthkarStore((s) => s.validateDailyStreak);
  const playerState = useAthkarStore((s) => s.playerState);

  // A screenshot run seeds morning progress and names the period to open on.
  const screenshotPeriod = useAthkarLandingScreenshotSeed();
  const chooser = useAthkarLookChooser({ mode: chooserMode, held: screenshotPeriod !== null });
  // On a short screen the open chooser keeps only what choosing needs, so the
  // look's count shows above it.
  const short = isChooserShortScreen(useWindowDimensions().height);
  const compact = chooser !== null && short;

  // A look is tried on a session, so the chooser keeps to the periods.
  const tabs = MY_ATHKAR_LOCALES.includes(i18n.language) && !chooser ? ALL_TABS : PERIOD_TABS;
  // A chooser asked for opens over a session that is on its period already.
  const [activeTab, setActiveTab] = useState<TabId>(
    () => opened?.period ?? (chooserMode ? currentType : currentAthkarNow().period)
  );
  // A tab the language took away gives way to the session's period.
  if (!tabs.includes(activeTab)) setActiveTab(currentType);
  // Another screen can move the session's period; a period tab follows it.
  const [followed, setFollowed] = useState(currentType);
  if (followed !== currentType) {
    setFollowed(currentType);
    if (activeTab !== MY_ATHKAR_TAB) setActiveTab(currentType);
  }

  useInitializeAthkar();

  const openTab = useEffectEvent(() => {
    void validateDailyStreak();
  });
  useEffect(() => {
    openTab();
  }, []);

  const [seeded, setSeeded] = useState<typeof screenshotPeriod>(null);
  if (screenshotPeriod !== seeded) {
    setSeeded(screenshotPeriod);
    if (screenshotPeriod) setActiveTab(screenshotPeriod);
  }
  useEffect(() => {
    if (screenshotPeriod) setCurrentType(screenshotPeriod);
  }, [screenshotPeriod, setCurrentType]);

  // A reminder tap opens its period, once for each tap; audio on another period stops.
  const [taken, setTaken] = useState({ key: opened?.key, stop: false });
  if (opened && opened.key !== taken.key) {
    const moved = opened.period !== activeTab && playerState !== PLAYER_STATE.IDLE;
    setTaken({ key: opened.key, stop: moved });
    setActiveTab(opened.period);
  }
  useEffect(() => {
    if (taken.stop) void athkarPlayer.stop();
  }, [taken]);

  // The period and its day move only as the screen shows again or the app
  // returns: a session in view finishes on the day and period it began.
  const focused = useIsFocused();
  const { becameActiveAt } = useAppVisibility();
  const syncDay = useAthkarStore((s) => s.syncDay);
  const [held, setHeld] = useState(currentAthkarNow);
  const reread = useEffectEvent(() => {
    // Audio playing on return keeps its period; audio stopping moves nothing,
    // the next show or return does.
    if (playerState !== PLAYER_STATE.IDLE) return;
    const now = currentAthkarNow();
    // A day kept in memory since an earlier visit is not this one's.
    const { progressDay } = useAthkarStore.getState();
    const stale = progressDay !== null && progressDay !== now.day;
    if (samePeriodNow(held, now) && !stale) return;
    setHeld(now);
    const moveTab = now.period !== held.period && !chooser && activeTab !== MY_ATHKAR_TAB;
    // The tab moves once the new day is in, so it never shows the old day's counts.
    void syncDay().then(() => moveTab && setActiveTab(now.period));
  });

  const select = (tab: TabId) => {
    // Audio belongs to the tab it started on.
    if (tab !== activeTab && playerState !== PLAYER_STATE.IDLE) void athkarPlayer.stop();
    // The clock's own period, picked by hand, loads its new day: unless audio
    // plays, or it is the session in view with a dhikr part-counted.
    const now = currentAthkarNow();
    const state = useAthkarStore.getState();
    const moves =
      tab === now.period &&
      !samePeriodNow(held, now) &&
      playerState === PLAYER_STATE.IDLE &&
      !(tab === state.currentType && isCountInProgress(state));
    if (!moves) {
      setActiveTab(tab);
      if (tab !== MY_ATHKAR_TAB) setCurrentType(tab);
      return;
    }
    setHeld(now);
    void syncDay().then(() => {
      setActiveTab(tab);
      setCurrentType(tab);
    });
  };
  // Read just after the commit: a render never reads the clock.
  useEffect(() => {
    if (!focused) return;
    let live = true;
    // A promise, not queueMicrotask: fake timers hold that one back.
    void Promise.resolve().then(() => live && reread());
    return () => {
      live = false;
    };
  }, [focused, becameActiveAt]);
  // The session follows the tab, whatever moved it.
  useEffect(() => {
    if (activeTab !== MY_ATHKAR_TAB) setCurrentType(activeTab);
  }, [activeTab, setCurrentType]);

  const page = () => {
    if (activeTab !== MY_ATHKAR_TAB) {
      return (
        <SkyOccluder style={{ flex: 1 }}>
          <Box flex={1} paddingHorizontal="$4" paddingBottom={chooser ? "$3" : tabBarInset}>
            <AthkarSessionScreen trying={chooser?.look} />
          </Box>
        </SkyOccluder>
      );
    }
    return (
      <List
        style={{ flex: 1, backgroundColor: "transparent" }}
        contentContainerStyle={{ paddingBottom: tabBarInset }}>
        <Box padding="$4">
          <MyAthkarList onOpen={(source) => router.push(collectionHref(source))} />
        </Box>
      </List>
    );
  };

  return (
    <Box flex={1}>
      <SkyOccluder>
        {compact ? null : (
          <HStack
            role="tablist"
            marginTop="$2"
            marginHorizontal="$4"
            gap="$0.5"
            padding="$0.5"
            borderRadius="$pill"
            backgroundColor="$pressed">
            {tabs.map((tab) => (
              <Tab
                key={tab}
                label={t(TAB_TITLE[tab].label)}
                name={t(TAB_TITLE[tab].name)}
                selected={activeTab === tab}
                onPress={() => select(tab)}
              />
            ))}
          </HStack>
        )}
      </SkyOccluder>

      {page()}
      {chooser ? <LookDock chooser={chooser} compact={compact} /> : null}
    </Box>
  );
};

export default AthkarTabs;
