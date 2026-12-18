import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { use, useState, type ReactNode } from "react";
import { router } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  Activity,
  BatteryCharging,
  Bell,
  Calendar,
  Clock,
  Layers,
  MapPin,
  Maximize,
  MessageSquareWarning,
  ShieldAlert,
  ShieldCheck,
  Sun,
  type LucideIcon,
} from "lucide-react-native";

import { AlarmGatePage } from "@/components/alarm/hub/AlarmGatePage";
import { useAlarmHubPermissions } from "@/components/alarm/hub/alarmHubPermissions";
import { AlarmHubRow } from "@/components/alarm/hub/AlarmHubRow";
import { FajrAlarmHero } from "@/components/alarm/hub/FajrAlarmHero";
import { useReportAlarmList } from "@/components/navigation/pane-families/alarms";
import { Box } from "@/components/ui/box";
import { Button } from "@/components/ui/button";
import { ICON_TILE_TONE } from "@/components/ui/icon-tile";
import { ListGroup } from "@/components/ui/list-group";
import { ListRow, LIST_ROW_VARIANT } from "@/components/ui/list-row";
import { NoticeCard, NOTICE_LINE } from "@/components/ui/notice-card";
import { ScreenContent } from "@/components/ui/screen-content";
import { Section } from "@/components/ui/section";
import { ScreenHeader } from "@/components/ui/screen-header";
import { SkyOccluder, SkyScrollView } from "@/components/ui/sky-background";
import { Spinner } from "@/components/ui/spinner";
import { VStack } from "@/components/ui/vstack";
import {
  ALARM_PERMISSION,
  ALARM_PERMISSION_TITLE_KEY,
  ALARM_TYPE,
  isNeededPermission,
  type AlarmPermissionId,
} from "@/constants/Alarm";
import { ALARM_HUB_PART } from "@/constants/AlarmHub";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { E2E_ID } from "@/constants/E2E";
import { FEEDBACK_AREA } from "@/constants/Feedback";
import { HAPTIC_FEEDBACK } from "@/constants/Haptics";
import { SECTION_KIND } from "@/constants/Section";
import { BUNDLED_SOUNDS } from "@/constants/sounds";
import { useAlarmArmed } from "@/hooks/useAlarmArmed";
import { useAlarmOn } from "@/hooks/useAlarmOn";
import { useHaptic } from "@/hooks/useHaptic";
import { OpenBesideContext, useOpenDetail } from "@/hooks/useOpenDetail";
import { useVerifiedPlace } from "@/hooks/useVerifiedPlace";
import { useAlarmSettingsStore } from "@/stores/alarmSettings";
import { useDebugModeStore } from "@/stores/debugMode";
import type { AlarmType, AlarmTypeSettings } from "@/types/alarm";
import { Report } from "@/types/feedback";
import { requestAlarmPermission, type AlarmPermission } from "@/utils/alarmPermissions";
import { formatNumberToLocale } from "@/utils/number";
import { taskName } from "@/utils/taskRun";

export const alarmTypeFromParam = (type: unknown): AlarmType =>
  type === ALARM_TYPE.FAJR ? ALARM_TYPE.FAJR : ALARM_TYPE.FRIDAY;

// Titles are ALARM_PERMISSION_TITLE_KEY's: one name per permission.
const PERMISSION_COPY: Record<AlarmPermissionId, { icon: LucideIcon; descriptionKey: string }> = {
  [ALARM_PERMISSION.ALARMKIT]: {
    icon: Bell,
    descriptionKey: "alarm.permission.ios.alarmkit.description",
  },
  [ALARM_PERMISSION.LIVE_ACTIVITIES]: {
    icon: Activity,
    descriptionKey: "alarm.permission.ios.liveActivities.description",
  },
  [ALARM_PERMISSION.NOTIFICATIONS]: {
    icon: Bell,
    descriptionKey: "alarm.permission.android.notifications.description",
  },
  [ALARM_PERMISSION.EXACT_ALARM]: {
    icon: Clock,
    descriptionKey: "alarm.permission.android.exactAlarm.description",
  },
  [ALARM_PERMISSION.FULL_SCREEN]: {
    icon: Maximize,
    descriptionKey: "alarm.permission.android.fullScreen.description",
  },
  [ALARM_PERMISSION.OVERLAY]: {
    icon: Layers,
    descriptionKey: "alarm.permission.android.overlay.description",
  },
  [ALARM_PERMISSION.BATTERY]: {
    icon: BatteryCharging,
    descriptionKey: "alarm.permission.android.battery.description",
  },
};

/** The alarm's wake-up tasks, by name or by count, then its sound. */
const formatConfigSummary = (settings: AlarmTypeSettings, t: TFunction): string => {
  const { tasks, sound } = settings;
  const [first] = tasks;
  const taskPart =
    tasks.length > 1
      ? t("alarm.task.count", { count: tasks.length })
      : first
        ? taskName(first, t)
        : t("alarm.task.none");
  const asset = BUNDLED_SOUNDS[sound];
  const soundName = asset ? t(asset.label) : t("alarm.settings.systemSound");
  return formatNumberToLocale(`${taskPart} · ${soundName}`);
};

/** Header and scrolling body in every state; the route draws the sky. */
const AlarmHubFrame = ({ subtitle, children }: { subtitle?: string; children: ReactNode }) => {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const beside = use(OpenBesideContext);
  // Beside a page opened elsewhere, that page's back leads home; the list has none.
  const back = beside && !beside.listKey ? undefined : { fallback: BACK_DESTINATION.SETTINGS };

  return (
    <>
      {/* The sky runs under the status bar; the content pads itself clear of it. */}
      <SkyScrollView
        contentContainerStyle={{
          flexGrow: 1,
          paddingTop: insets.top,
          paddingBottom: insets.bottom,
        }}>
        <SkyOccluder column>
          <ScreenHeader title={t("alarm.settings.title")} subtitle={subtitle} back={back} />
        </SkyOccluder>
        {children}
      </SkyScrollView>
    </>
  );
};

/**
 * The Alarms hub: its gates, then the alarms. Beside an open alarm it draws the
 * alarms only; the gates stay on the hub's own route.
 */
export const AlarmList = () => {
  const { t } = useTranslation();
  const beside = use(OpenBesideContext);
  const openDetail = useOpenDetail();
  const { fajr, friday } = useAlarmSettingsStore();
  const fajrOn = useAlarmOn(ALARM_TYPE.FAJR);
  const fridayOn = useAlarmOn(ALARM_TYPE.FRIDAY);
  const isDebugMode = useDebugModeStore((s) => s.isEnabled);
  const hapticMedium = useHaptic(HAPTIC_FEEDBACK.MEDIUM);
  const verifiedPlace = useVerifiedPlace();
  const fajrArmed = useAlarmArmed(ALARM_TYPE.FAJR);
  const fridayArmed = useAlarmArmed(ALARM_TYPE.FRIDAY);

  // One read for every list on screen; a hub reads again on each open.
  const {
    isChecking: isCheckingPermissions,
    permissions,
    refreshAfterPrompt,
  } = useAlarmHubPermissions(!beside);
  // Improvements passed with Not now; this hub only, the next one asks again.
  const [passed, setPassed] = useState<ReadonlySet<AlarmPermissionId>>(() => new Set());

  // A missing needed item blocks the alarms; only an improvement can be passed.
  const currentPermission = permissions.find(({ id, granted }) => !granted && !passed.has(id));
  // An empty list means the device cannot ring alarms, so it is not ready.
  const deviceReady = permissions.length > 0 && permissions.every(({ granted }) => granted);
  // Beside an alarm the gates are not drawn, so the row would lead nowhere.
  const anySkipped = !beside && passed.size > 0;
  const cityGate = !beside && !verifiedPlace && !fajrArmed && !fridayArmed;
  const permissionGate = !beside && (isCheckingPermissions || currentPermission !== undefined);
  useReportAlarmList(beside ? null : !cityGate && !permissionGate);

  const handlePermissionRequest = async (permission: AlarmPermission) => {
    hapticMedium();
    // An in-app prompt answers here; a settings screen answers on return.
    await refreshAfterPrompt(() => requestAlarmPermission(permission));
  };

  const alarms = [
    {
      type: ALARM_TYPE.FAJR,
      title: t("alarm.settings.fajrAlarm"),
      icon: Sun,
      on: fajrOn,
      summary: formatConfigSummary(fajr, t),
    },
    {
      type: ALARM_TYPE.FRIDAY,
      title: t("alarm.settings.fridayAlarm"),
      icon: Calendar,
      on: fridayOn,
      summary: formatConfigSummary(friday, t),
    },
  ];

  // Alarms ring at the city's times, so it comes first unless one is armed.
  if (cityGate) {
    return (
      <AlarmHubFrame>
        <AlarmGatePage
          icon={MapPin}
          title={t("alarm.settings.cityNeeded.title")}
          body={t("alarm.settings.cityNeeded.body")}
          action={{
            label: t("alarm.settings.cityNeeded.action"),
            hint: t("a11y.today.locationHint"),
            testID: E2E_ID.ALARM_CHOOSE_CITY,
            onPress: () => router.push(BACK_DESTINATION.SETTINGS_LOCATION.href),
          }}
        />
      </AlarmHubFrame>
    );
  }

  if (!beside && isCheckingPermissions) {
    return (
      <AlarmHubFrame>
        <Box flex={1} alignItems="center" justifyContent="center" padding="$4">
          <Spinner size="large" />
        </Box>
      </AlarmHubFrame>
    );
  }

  if (!beside && currentPermission) {
    const { id } = currentPermission;
    return (
      <AlarmHubFrame>
        <AlarmGatePage
          icon={PERMISSION_COPY[id].icon}
          title={t(ALARM_PERMISSION_TITLE_KEY[id])}
          body={t(PERMISSION_COPY[id].descriptionKey)}
          action={{
            label: currentPermission.canRequestInApp
              ? t("alarm.permission.allow")
              : t("alarm.permission.openSettings"),
            onPress: () => handlePermissionRequest(currentPermission),
          }}
          pass={
            isNeededPermission(id)
              ? undefined
              : {
                  label: t("common.notNow"),
                  onPress: () => setPassed(new Set(passed).add(id)),
                }
          }
          steps={{ items: permissions, current: id }}
        />
      </AlarmHubFrame>
    );
  }

  return (
    <AlarmHubFrame subtitle={t("alarm.hub.intro")}>
      <ScreenContent paddingTop="$2" paddingBottom="$8" gap="$section">
        <FajrAlarmHero />

        <SkyOccluder>
          <VStack gap="$section">
            <Section title={t("alarm.hub.yours")} kind={SECTION_KIND.LABEL}>
              <ListGroup>
                {alarms.map((alarm) => (
                  <AlarmHubRow
                    key={alarm.type}
                    icon={alarm.icon}
                    title={alarm.title}
                    summary={alarm.summary}
                    on={alarm.on}
                    type={alarm.type}
                    selected={
                      beside?.open.route === BACK_DESTINATION.SETTINGS_ALARM_EDITOR.route &&
                      alarmTypeFromParam(beside.open.params.type) === alarm.type
                    }
                    onPress={() =>
                      openDetail(BACK_DESTINATION.SETTINGS_ALARM_EDITOR, { type: alarm.type })
                    }
                  />
                ))}
              </ListGroup>
            </Section>

            {deviceReady ? (
              <NoticeCard
                testID={ALARM_HUB_PART.DEVICE_READY}
                icon={ShieldCheck}
                tone={ICON_TILE_TONE.SUCCESS}
                title={t("alarm.hub.deviceReady.title")}
                lines={[{ text: t("alarm.hub.deviceReady.body"), kind: NOTICE_LINE.BODY }]}
              />
            ) : anySkipped ? (
              // Clearing the passed items brings their pages back, one at a time.
              <ListRow
                icon={ShieldAlert}
                tile
                title={t("alarm.hub.skipped.title")}
                status={t("alarm.hub.skipped.body")}
                hint={t("a11y.alarm.skippedHint")}
                wrapStatus
                onPress={() => setPassed(new Set())}
              />
            ) : null}

            <ListGroup>
              <ListRow
                key="report"
                variant={LIST_ROW_VARIANT.GROUPED}
                icon={MessageSquareWarning}
                title={t("alarm.settings.reportProblem")}
                onPress={() => {
                  hapticMedium();
                  // The form opens on a bug about the alarms; their details go
                  // with the diagnostics, while those stay on.
                  router.push({
                    pathname: BACK_DESTINATION.SETTINGS_FEEDBACK.href,
                    params: { type: Report.BUG, area: FEEDBACK_AREA.ALARMS },
                  });
                }}
              />
            </ListGroup>

            {isDebugMode ? (
              <Button
                intent="outline"
                size="sm"
                onPress={() => router.push("/settings/alarm-debug")}>
                <Button.Text>Debug Panel</Button.Text>
              </Button>
            ) : null}
          </VStack>
        </SkyOccluder>
      </ScreenContent>
    </AlarmHubFrame>
  );
};
