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
import { Divider } from "@/components/ui/divider";
import { Grid, columnsToFit } from "@/components/ui/grid";
import { ListRow } from "@/components/ui/list-row";
import { ScreenContent, spaceWidth } from "@/components/ui/screen-content";
import { ScreenHeader } from "@/components/ui/screen-header";
import { Section } from "@/components/ui/section";
import { ScreenSky, SkyOccluder, SkyScrollView } from "@/components/ui/sky-background";
import { TILE_PADDING, Tile } from "@/components/ui/tile";
import { VStack } from "@/components/ui/vstack";
import KaabaIcon from "@/components/umrah/icons/KaabaIcon";
import { UmrahContinue } from "@/components/umrah/UmrahContinue";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { useAlarmStatus } from "@/hooks/useAlarmStatus";
import { useAlarmSupported } from "@/hooks/useAlarmSupported";
import { useHaptic } from "@/hooks/useHaptic";
import { useListenSummary } from "@/hooks/useListenSummary";
import { HAPTIC_FEEDBACK } from "@/constants/Haptics";
import { usePlace } from "@/hooks/usePlace";
import { useTabBarInset } from "@/hooks/useTabBarInset";
import { useTextScale } from "@/hooks/useTextScale";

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

const TILE_GAP = "$2";
/** Room a tile's text needs at the default size, in points: its longest word. */
const LABEL_ROOM = 80;

export default function ToolsScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const selectionHaptic = useHaptic(HAPTIC_FEEDBACK.SELECTION);
  const alarmSupported = useAlarmSupported();
  const insets = useSafeAreaInsets();
  const tabBarInset = useTabBarInset();
  const scale = useTextScale();

  const place = usePlace().name;
  const alarmStatus = useAlarmStatus();
  const listen = useListenSummary();

  const opens = (name: string) => t("a11y.opens", { name });

  const open = async (route: Href) => {
    await selectionHaptic();
    router.push(route);
  };

  return (
    // The sky runs under both bars; the content scrolls clear of the tab bar.
    <ScreenSky>
      <SkyScrollView
        contentContainerStyle={{ flexGrow: 1, paddingTop: insets.top, paddingBottom: tabBarInset }}>
        <SkyOccluder column>
          <ScreenHeader title={t("tools.title")} subtitle={place} />
        </SkyOccluder>

        <SkyOccluder column>
          <ScreenContent paddingTop="$2" paddingBottom="$5" gap="$section">
            <UmrahContinue />

            <Section title={t("tools.sections.utilities")}>
              {/* One row while every tile holds its label at this text size, else even rows. */}
              <Grid
                columns={(room) =>
                  columnsToFit(
                    TOOLS.length,
                    room,
                    LABEL_ROOM * scale + 2 * spaceWidth(TILE_PADDING)
                  )
                }
                gap={TILE_GAP}>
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
                  statusMark={
                    listen.playing === null ? null : <PlaybackMark playing={listen.playing} />
                  }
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
          </ScreenContent>
        </SkyOccluder>
      </SkyScrollView>
    </ScreenSky>
  );
}
