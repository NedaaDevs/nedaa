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
import { centredAt, EXPANDED_WIDTH } from "@/components/ui/expanded";
import { Grid } from "@/components/ui/grid";
import { HStack } from "@/components/ui/hstack";
import type { IconProps } from "@/components/ui/icon";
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
import { MORE_LARGE, MORE_PART } from "@/constants/MoreLarge";
import { PANES } from "@/constants/Panes";
import { TOOL_ID, type ToolId } from "@/constants/Tools";
import { useAlarmStatus } from "@/hooks/useAlarmStatus";
import { useAlarmSupported } from "@/hooks/useAlarmSupported";
import { useHaptic } from "@/hooks/useHaptic";
import { useListenSummary } from "@/hooks/useListenSummary";
import { useMoreLarge } from "@/hooks/useMoreLarge";
import { HAPTIC_FEEDBACK } from "@/constants/Haptics";
import { usePlace } from "@/hooks/usePlace";
import { useTabBarInset } from "@/hooks/useTabBarInset";
import { usePaneLayout } from "@/hooks/usePaneLayout";
import { TextScaleContext } from "@/hooks/useTextScale";
import { useToolLines } from "@/hooks/useToolLines";
import type { MoreLarge } from "@/utils/moreLarge";

type ToolItem = {
  id: ToolId;
  titleKey: string;
  icon: IconProps["as"];
  route: Href;
};

const TOOLS: readonly ToolItem[] = [
  {
    id: TOOL_ID.COMPASS,
    titleKey: BACK_DESTINATION.COMPASS.title,
    icon: Compass,
    route: BACK_DESTINATION.COMPASS.href,
  },
  {
    id: TOOL_ID.HIJRI_CALENDAR,
    titleKey: BACK_DESTINATION.HIJRI_CALENDAR.title,
    icon: CalendarHeart,
    route: BACK_DESTINATION.HIJRI_CALENDAR.href,
  },
  {
    id: TOOL_ID.QADA,
    titleKey: "tools.qada.title",
    icon: CalendarCheck,
    route: BACK_DESTINATION.QADA.href,
  },
  {
    id: TOOL_ID.UMRAH_GUIDE,
    titleKey: BACK_DESTINATION.UMRAH.title,
    icon: KaabaIcon,
    route: BACK_DESTINATION.UMRAH.href,
  },
];

/** An even count, so no tile lies where a display folds. */
const TILE_COLUMNS = 2;
const TILE_GAP = "$2";

type TileGridProps = { open: (route: Href) => void };

/** The tools by name. */
const ToolTiles = ({ open }: TileGridProps) => {
  const { t } = useTranslation();
  return (
    <Grid columns={TILE_COLUMNS} gap={TILE_GAP}>
      {TOOLS.map((tool) => (
        <Grid.Item key={tool.id}>
          <Tile
            icon={tool.icon}
            label={t(tool.titleKey)}
            hint={t("a11y.opens", { name: t(tool.titleKey) })}
            onPress={() => open(tool.route)}
          />
        </Grid.Item>
      ))}
    </Grid>
  );
};

/** The tools, each with its state now. */
const LiveToolTiles = ({ open, large }: TileGridProps & { large: MoreLarge }) => {
  const { t } = useTranslation();
  const lines = useToolLines();
  return (
    <Grid columns={large.columns} gap={MORE_LARGE.gap.token}>
      {TOOLS.map((tool) => (
        <Grid.Item key={tool.id}>
          <Tile
            icon={tool.icon}
            label={t(tool.titleKey)}
            hint={t("a11y.opens", { name: t(tool.titleKey) })}
            large={{ height: large.tile, ...lines[tool.id] }}
            onPress={() => open(tool.route)}
          />
        </Grid.Item>
      ))}
    </Grid>
  );
};

export default function ToolsScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const selectionHaptic = useHaptic(HAPTIC_FEEDBACK.SELECTION);
  const alarmSupported = useAlarmSupported();
  const insets = useSafeAreaInsets();
  const tabBarInset = useTabBarInset();
  const large = useMoreLarge();
  const paired = usePaneLayout().panes === PANES.TWO && !large;

  const place = usePlace().name;
  const alarmStatus = useAlarmStatus();
  const listen = useListenSummary();

  const opens = (name: string) => t("a11y.opens", { name });

  const open = async (route: Href) => {
    await selectionHaptic();
    router.push(route);
  };

  const alarmRow = alarmSupported ? (
    <ListRow
      icon={AlarmClock}
      title={t("tools.alarm.title")}
      status={alarmStatus}
      hint={opens(t("tools.alarm.title"))}
      onPress={() => open(BACK_DESTINATION.SETTINGS_ALARM.href)}
    />
  ) : null;
  const listenRow = (
    <ListRow
      icon={Headphones}
      title={t("tools.quranListen.title")}
      status={listen.status}
      spokenStatus={listen.spokenStatus}
      statusMark={listen.playing === null ? null : <PlaybackMark playing={listen.playing} />}
      hint={opens(t("tools.quranListen.title"))}
      onPress={() => open(BACK_DESTINATION.QURAN_LISTEN.href)}
    />
  );
  const settingsRow = (
    <ListRow
      icon={Settings}
      title={t("settings.title")}
      status={t("tools.settings.status")}
      hint={opens(t("settings.title"))}
      onPress={() => open(BACK_DESTINATION.SETTINGS.href)}
    />
  );

  const rows = large ? (
    <VStack gap={MORE_LARGE.gap.token}>
      <Section title={t("tools.sections.remindersAudio")}>
        <HStack testID={MORE_PART.REMINDERS} gap={MORE_LARGE.gap.token}>
          {alarmRow && <VStack flex={1}>{alarmRow}</VStack>}
          <VStack flex={1}>{listenRow}</VStack>
        </HStack>
      </Section>
      {settingsRow}
    </VStack>
  ) : (
    <>
      <Section title={t("tools.sections.remindersAudio")}>
        <VStack gap="$2">
          {alarmRow}
          {listenRow}
        </VStack>
      </Section>

      {/* Set apart by a rule: the way into everything the app can be set to. */}
      <VStack gap="$4">
        <Divider />
        {settingsRow}
      </VStack>
    </>
  );

  const column = large?.column ?? EXPANDED_WIDTH.COLUMN;

  return (
    // The sky runs under both bars; the content scrolls clear of the tab bar.
    <ScreenSky>
      <PanePair
        narrow={NARROW.START}
        single={Boolean(large)}
        start={
          // Inside the pane: above the pair, this scale would change how many panes fit.
          <TextScaleContext value={large?.text ?? null}>
            <SkyScrollView
              contentContainerStyle={{
                flexGrow: 1,
                paddingTop: insets.top,
                paddingBottom: tabBarInset,
              }}>
              <SkyOccluder style={centredAt(column)}>
                <ScreenHeader column={false} title={t("tools.title")} subtitle={place} />
              </SkyOccluder>

              <SkyOccluder style={centredAt(column)}>
                <ScreenContent maxWidth={column} paddingTop="$2" paddingBottom="$5" gap="$section">
                  <UmrahContinue />

                  <Section title={t("tools.sections.utilities")}>
                    {large ? (
                      <LiveToolTiles open={open} large={large} />
                    ) : (
                      <ToolTiles open={open} />
                    )}
                  </Section>
                  {paired ? null : rows}
                </ScreenContent>
              </SkyOccluder>
            </SkyScrollView>
          </TextScaleContext>
        }
        end={paired ? <BesidePane bottom={tabBarInset}>{rows}</BesidePane> : null}
      />
    </ScreenSky>
  );
}
