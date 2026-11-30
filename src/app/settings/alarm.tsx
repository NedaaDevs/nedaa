import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { Platform } from "react-native";
import { useState, useEffect, useCallback, type ReactNode } from "react";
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
  Volume1,
  type LucideIcon,
} from "lucide-react-native";

import { AlarmGatePage } from "@/components/alarm/hub/AlarmGatePage";
import { AlarmHubRow } from "@/components/alarm/hub/AlarmHubRow";
import { AlarmIssueSheet } from "@/components/alarm/hub/AlarmIssueSheet";
import { FajrAlarmHero } from "@/components/alarm/hub/FajrAlarmHero";
import ReportProblemModal from "@/components/ReportProblemModal";
import { Box } from "@/components/ui/box";
import { Button } from "@/components/ui/button";
import { ICON_TILE_TONE } from "@/components/ui/icon-tile";
import { ListGroup } from "@/components/ui/list-group";
import { ListRow, LIST_ROW_VARIANT } from "@/components/ui/list-row";
import { NoticeCard, NOTICE_LINE } from "@/components/ui/notice-card";
import { ScreenContent } from "@/components/ui/screen-content";
import { Section } from "@/components/ui/section";
import { ScreenHeader } from "@/components/ui/screen-header";
import { ScreenSky, SkyOccluder, SkyScrollView } from "@/components/ui/sky-background";
import { Spinner } from "@/components/ui/spinner";
import { VStack } from "@/components/ui/vstack";
import {
  ALARM_PERMISSION,
  ALARM_PERMISSION_TITLE_KEY,
  ALARM_TYPE,
  alarmSettingsHref,
  isNeededPermission,
  type AlarmPermissionId,
} from "@/constants/Alarm";
import { ALARM_HUB_PART, ALARM_ISSUE_LABEL_KEY } from "@/constants/AlarmHub";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { E2E_ID } from "@/constants/E2E";
import { HAPTIC_FEEDBACK } from "@/constants/Haptics";
import { SECTION_KIND } from "@/constants/Section";
import { BUNDLED_SOUNDS } from "@/constants/sounds";
import { PlatformType } from "@/enums/app";
import { useAlarmArmed } from "@/hooks/useAlarmArmed";
import { useAlarmOn } from "@/hooks/useAlarmOn";
import { useAlarmRingTime } from "@/hooks/useAlarmRingTime";
import { useAppVisibility } from "@/hooks/useAppVisibility";
import { useHaptic } from "@/hooks/useHaptic";
import { useVerifiedPlace } from "@/hooks/useVerifiedPlace";
import { useAlarmSettingsStore } from "@/stores/alarmSettings";
import { useDebugModeStore } from "@/stores/debugMode";
import { AlarmTypeSettings } from "@/types/alarm";
import {
  readAlarmPermissions,
  requestAlarmPermission,
  type AlarmPermission,
} from "@/utils/alarmPermissions";
import {
  getAlarmDiagnosticReport,
  getAlarmSummary,
  copyAlarmReport,
  type IssueCategory,
} from "@/utils/alarmReport";
import { formatNumberToLocale } from "@/utils/number";
import { taskName } from "@/utils/taskRun";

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

/** The Alarms screen's sky, header and scrolling body, in every state. */
const AlarmHubFrame = ({ subtitle, children }: { subtitle?: string; children: ReactNode }) => {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();

  return (
    <ScreenSky>
      {/* The sky runs under the status bar; the content pads itself clear of it. */}
      <SkyScrollView
        contentContainerStyle={{
          flexGrow: 1,
          paddingTop: insets.top,
          paddingBottom: insets.bottom,
        }}>
        <SkyOccluder>
          <ScreenHeader
            title={t("alarm.settings.title")}
            subtitle={subtitle}
            back={{ fallback: BACK_DESTINATION.SETTINGS }}
          />
        </SkyOccluder>
        {children}
      </SkyScrollView>
    </ScreenSky>
  );
};

const AlarmSettings = () => {
  const { t } = useTranslation();
  const { fajr, friday } = useAlarmSettingsStore();
  const fajrOn = useAlarmOn(ALARM_TYPE.FAJR);
  const fridayOn = useAlarmOn(ALARM_TYPE.FRIDAY);
  const fajrRing = useAlarmRingTime(ALARM_TYPE.FAJR);
  const fridayRing = useAlarmRingTime(ALARM_TYPE.FRIDAY);
  const isDebugMode = useDebugModeStore((s) => s.isEnabled);
  const { becameActiveAt } = useAppVisibility();
  const hapticMedium = useHaptic(HAPTIC_FEEDBACK.MEDIUM);
  const verifiedPlace = useVerifiedPlace();
  const fajrArmed = useAlarmArmed(ALARM_TYPE.FAJR);
  const fridayArmed = useAlarmArmed(ALARM_TYPE.FRIDAY);

  const [isCheckingPermissions, setIsCheckingPermissions] = useState(true);
  const [permissions, setPermissions] = useState<AlarmPermission[]>([]);
  // Improvements passed with Not now; this visit only, the next one asks again.
  const [passed, setPassed] = useState<ReadonlySet<AlarmPermissionId>>(() => new Set());
  const [issueSheetOpen, setIssueSheetOpen] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<IssueCategory | null>(null);

  const emailSubject = selectedCategory
    ? `Nedaa Alarm: ${t(ALARM_ISSUE_LABEL_KEY[selectedCategory])}`
    : "Nedaa Alarm";

  const getReportText = useCallback(
    () => getAlarmDiagnosticReport(selectedCategory ?? undefined),
    [selectedCategory]
  );

  const getSummaryText = useCallback(() => getAlarmSummary(selectedCategory!), [selectedCategory]);

  const handleCopy = useCallback(async () => {
    await copyAlarmReport(selectedCategory ?? undefined);
  }, [selectedCategory]);

  // A missing needed item blocks the alarms; only an improvement can be passed.
  const currentPermission = permissions.find(({ id, granted }) => !granted && !passed.has(id));
  // An empty list means the device cannot ring alarms, so it is not ready.
  const deviceReady = permissions.length > 0 && permissions.every(({ granted }) => granted);
  const anySkipped = passed.size > 0;

  // Re-read on every return to the app: most grants happen in system settings.
  useEffect(() => {
    let active = true;
    readAlarmPermissions().then((read) => {
      if (!active) return;
      setPermissions(read);
      setIsCheckingPermissions(false);
    });
    return () => {
      active = false;
    };
  }, [becameActiveAt]);

  const handlePermissionRequest = async (permission: AlarmPermission) => {
    hapticMedium();
    await requestAlarmPermission(permission);
    // An in-app prompt answers here; a settings screen answers on return.
    setPermissions(await readAlarmPermissions());
  };

  const alarms = [
    {
      type: ALARM_TYPE.FAJR,
      title: t("alarm.settings.fajrAlarm"),
      icon: Sun,
      on: fajrOn,
      ring: fajrRing,
      summary: formatConfigSummary(fajr, t),
    },
    {
      type: ALARM_TYPE.FRIDAY,
      title: t("alarm.settings.fridayAlarm"),
      icon: Calendar,
      on: fridayOn,
      ring: fridayRing,
      summary: formatConfigSummary(friday, t),
    },
  ];

  // Alarms ring at the city's times, so it comes first unless one is armed.
  if (!verifiedPlace && !fajrArmed && !fridayArmed) {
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

  if (isCheckingPermissions) {
    return (
      <AlarmHubFrame>
        <Box flex={1} alignItems="center" justifyContent="center" padding="$4">
          <Spinner size="large" />
        </Box>
      </AlarmHubFrame>
    );
  }

  if (currentPermission) {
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
                  onPress: () => setPassed((before) => new Set(before).add(id)),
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
                    ring={alarm.ring}
                    onPress={() => router.push(alarmSettingsHref(alarm.type))}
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
              {/* Only Android plays sounds the user adds. */}
              {Platform.OS === PlatformType.ANDROID ? (
                <ListRow
                  key="custom-sounds"
                  variant={LIST_ROW_VARIANT.GROUPED}
                  icon={Volume1}
                  title={t("notification.customSound.manage")}
                  hint={t("a11y.opens", {
                    name: t(BACK_DESTINATION.SETTINGS_CUSTOM_SOUNDS.title),
                  })}
                  onPress={() => router.push(BACK_DESTINATION.SETTINGS_CUSTOM_SOUNDS.href)}
                />
              ) : null}
              <ListRow
                key="report"
                variant={LIST_ROW_VARIANT.GROUPED}
                icon={MessageSquareWarning}
                title={t("alarm.settings.reportProblem")}
                onPress={() => {
                  hapticMedium();
                  setIssueSheetOpen(true);
                }}
              />
            </ListGroup>

            {isDebugMode ? (
              <Button
                variant="outline"
                size="sm"
                onPress={() => router.push("/settings/alarm-debug")}>
                <Button.Text>Debug Panel</Button.Text>
              </Button>
            ) : null}
          </VStack>
        </SkyOccluder>
      </ScreenContent>

      <AlarmIssueSheet
        isOpen={issueSheetOpen}
        onClose={() => setIssueSheetOpen(false)}
        onPick={(category) => {
          setSelectedCategory(category);
          setIssueSheetOpen(false);
        }}
      />

      <ReportProblemModal
        isOpen={selectedCategory !== null}
        onClose={() => setSelectedCategory(null)}
        emailSubject={emailSubject}
        getReportText={getReportText}
        getSummaryText={getSummaryText}
        feedbackArea="alarms"
        onCopy={handleCopy}
      />
    </AlarmHubFrame>
  );
};

export default AlarmSettings;
