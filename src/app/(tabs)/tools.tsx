import { useTranslation } from "react-i18next";
import { useRouter, type Href } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  AlarmClock,
  CalendarCheck,
  CalendarHeart,
  Compass,
  Headphones,
  Settings,
} from "lucide-react-native";

import { PlaybackMark } from "@/components/audio/PlaybackMark";
import { BesidePane } from "@/components/ui/beside-pane";
import { Divider } from "@/components/ui/divider";
import { Grid } from "@/components/ui/grid";
import { ListRow } from "@/components/ui/list-row";
import { NARROW, PanePair } from "@/components/ui/pane-pair";
import { ScreenContent } from "@/components/ui/screen-content";
import { ScreenHeader } from "@/components/ui/screen-header";
import { Section } from "@/components/ui/section";
import { ScreenSky, SkyOccluder, SkyScrollView } from "@/components/ui/sky-background";
import { Tile } from "@/components/ui/tile";
import { VStack } from "@/components/ui/vstack";
import KaabaIcon from "@/components/umrah/icons/KaabaIcon";
import { UmrahContinue } from "@/components/umrah/UmrahContinue";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { PANES } from "@/constants/Panes";
import { useAlarmStatus } from "@/hooks/useAlarmStatus";
import { useAlarmSupported } from "@/hooks/useAlarmSupported";
import { useHaptic } from "@/hooks/useHaptic";
import { useListenSummary } from "@/hooks/useListenSummary";
import { HAPTIC_FEEDBACK } from "@/constants/Haptics";
import { usePlace } from "@/hooks/usePlace";
import { useTabBarInset } from "@/hooks/useTabBarInset";
import { usePaneLayout } from "@/hooks/usePaneLayout";

type ToolItem = {
  id: string;
  titleKey: string;
  icon: React.ComponentType<any>;
  route: Href;
};

// Self-contained utilities: open, do one thing, leave. Anything with ongoing
// state lives in the Continue card or the rows below instead.
const TOOLS: readonly ToolItem[] = [
  {
    id: "compass",
    titleKey: BACK_DESTINATION.COMPASS.title,
    icon: Compass,
    route: BACK_DESTINATION.COMPASS.href,
  },
  {
    id: "hijri-calendar",
    titleKey: BACK_DESTINATION.HIJRI_CALENDAR.title,
    icon: CalendarHeart,
    route: BACK_DESTINATION.HIJRI_CALENDAR.href,
  },
  {
    id: "qada",
    titleKey: "tools.qada.title",
    icon: CalendarCheck,
    route: BACK_DESTINATION.QADA.href,
  },
  {
    id: "umrah-guide",
    titleKey: BACK_DESTINATION.UMRAH.title,
    icon: KaabaIcon,
    route: BACK_DESTINATION.UMRAH.href,
  },
];

/** An even count, so no tile lies where a display folds. */
const TILE_COLUMNS = 2;
const TILE_GAP = "$2";

export default function ToolsScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const selectionHaptic = useHaptic(HAPTIC_FEEDBACK.SELECTION);
  const alarmSupported = useAlarmSupported();
  const insets = useSafeAreaInsets();
  const tabBarInset = useTabBarInset();
  const paired = usePaneLayout().panes === PANES.TWO;

  const place = usePlace().name;
  const alarmStatus = useAlarmStatus();
  const listen = useListenSummary();

  const opens = (name: string) => t("a11y.opens", { name });

  const open = async (route: Href) => {
    await selectionHaptic();
    router.push(route);
  };

  const rows = (
    <>
      {/* Rows, because they carry live state a tile can't show. */}
      <Section title={t("tools.sections.remindersAudio")}>
        <VStack gap="$2">
          {alarmSupported && (
            <ListRow
              icon={AlarmClock}
              title={t("tools.alarm.title")}
              status={alarmStatus}
              hint={opens(t("tools.alarm.title"))}
              onPress={() => open(BACK_DESTINATION.SETTINGS_ALARM.href)}
            />
          )}
          <ListRow
            icon={Headphones}
            title={t("tools.quranListen.title")}
            status={listen.status}
            spokenStatus={listen.spokenStatus}
            statusMark={listen.playing === null ? null : <PlaybackMark playing={listen.playing} />}
            hint={opens(t("tools.quranListen.title"))}
            onPress={() => open(BACK_DESTINATION.QURAN_LISTEN.href)}
          />
        </VStack>
      </Section>

      {/* Set apart by a rule: the way into everything the app can be set to. */}
      <VStack gap="$4">
        <Divider />
        <ListRow
          icon={Settings}
          title={t("settings.title")}
          status={t("tools.settings.status")}
          hint={opens(t("settings.title"))}
          onPress={() => open(BACK_DESTINATION.SETTINGS.href)}
        />
      </VStack>
    </>
  );

  return (
    // The sky runs under both bars; the content scrolls clear of the tab bar.
    <ScreenSky>
      <PanePair
        narrow={NARROW.START}
        start={
          <SkyScrollView
            contentContainerStyle={{
              flexGrow: 1,
              paddingTop: insets.top,
              paddingBottom: tabBarInset,
            }}>
            <SkyOccluder column>
              <ScreenHeader title={t("tools.title")} subtitle={place} />
            </SkyOccluder>

            <SkyOccluder column>
              <ScreenContent paddingTop="$2" paddingBottom="$5" gap="$section">
                <UmrahContinue />

                <Section title={t("tools.sections.utilities")}>
                  <Grid columns={TILE_COLUMNS} gap={TILE_GAP}>
                    {TOOLS.map((tool) => (
                      <Grid.Item key={tool.id}>
                        <Tile
                          icon={tool.icon}
                          label={t(tool.titleKey)}
                          hint={opens(t(tool.titleKey))}
                          onPress={() => open(tool.route)}
                        />
                      </Grid.Item>
                    ))}
                  </Grid>
                </Section>
                {paired ? null : rows}
              </ScreenContent>
            </SkyOccluder>
          </SkyScrollView>
        }
        end={paired ? <BesidePane bottom={tabBarInset}>{rows}</BesidePane> : null}
      />
    </ScreenSky>
  );
}
