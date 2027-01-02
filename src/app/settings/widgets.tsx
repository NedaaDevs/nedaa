import { useState, useCallback, useEffect, useRef } from "react";
import { Platform, Alert, LayoutAnimation } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { useFocusEffect } from "expo-router";

// Components
import { ScreenSky, SkyOccluder, SkyScrollView } from "@/components/ui/sky-background";
import { ScreenContent } from "@/components/ui/screen-content";
import { ScreenHeader } from "@/components/ui/screen-header";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { HStack } from "@/components/ui/hstack";
import { Box } from "@/components/ui/box";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Pressable } from "@/components/ui/pressable";
import { Spinner } from "@/components/ui/spinner";
import { Switch } from "@/components/ui/switch";
import { useAppVisibility } from "@/hooks/useAppVisibility";
import { useNativeSettingSwitch } from "@/hooks/useNativeSettingSwitch";
import { MessageToast } from "@/components/feedback/MessageToast";

import { refreshWidgets, CONFIRM_TIMEOUT_MS } from "@/services/widgetRefresh";
import {
  getPlacedWidgetCount,
  getWidgetLastRenderedAt,
  isWidgetRefreshAvailable,
  triggerWidgetReload,
} from "@/services/widgetBridge";

import type { WidgetRefreshResult } from "@/services/widgetRefresh";

// Icons
import {
  Plus,
  Clock,
  BookOpen,
  RotateCcw,
  Info,
  BatteryWarning,
  CircleCheck,
  ChevronDown,
  Moon,
  CalendarRange,
  MapPin,
  Timer,
  Globe,
  Palette,
} from "lucide-react-native";

// Widget module
import {
  isPinningSupported,
  pinWidget,
  isBatteryOptimizationDisabled,
  requestDisableBatteryOptimization,
  isPersistentNotificationEnabled,
  setPersistentNotificationEnabled,
  isShowTimerEnabled,
  setShowTimerEnabled,
  isAppLanguageEnabled,
  setAppLanguageEnabled,
  isPhoneColoursSupported,
  isPhoneColoursEnabled,
  setPhoneColoursEnabled,
  type WidgetType,
} from "expo-widgets";
import { PlatformType } from "@/enums/app";
import { applySettingToggle } from "@/utils/widgets/settingToggle";

type WidgetItem = {
  type: WidgetType;
  nameKey: string;
  descKey: string;
  icon: typeof Clock;
  size: string;
};

const WIDGETS: WidgetItem[] = [
  {
    type: "prayer",
    nameKey: "settings.widgets.prayer",
    descKey: "settings.widgets.prayerDesc",
    icon: Clock,
    size: "4×2",
  },
  {
    type: "athkar",
    nameKey: "settings.widgets.athkar",
    descKey: "settings.widgets.athkarDesc",
    icon: BookOpen,
    size: "2×1",
  },
  {
    type: "qada",
    nameKey: "settings.widgets.qada",
    descKey: "settings.widgets.qadaDesc",
    icon: RotateCcw,
    size: "2×1",
  },
  {
    type: "suhoor_iftar",
    nameKey: "settings.widgets.suhoorIftar",
    descKey: "settings.widgets.suhoorIftarDesc",
    icon: Moon,
    size: "2×2",
  },
  {
    type: "hijri_date",
    nameKey: "settings.widgets.hijriDate",
    descKey: "settings.widgets.hijriDateDesc",
    icon: CalendarRange,
    size: "2×1",
  },
  {
    type: "places",
    nameKey: "places.title",
    descKey: "settings.widgets.placesDesc",
    icon: MapPin,
    size: "4×3",
  },
];

const WidgetCard = ({
  widget,
  canPin,
  t,
}: {
  widget: WidgetItem;
  canPin: boolean;
  t: (key: string) => string;
}) => {
  const [expanded, setExpanded] = useState(false);

  const toggleExpand = () => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setExpanded(!expanded);
  };

  const handlePin = async () => {
    try {
      const success = await pinWidget(widget.type);
      if (!success) {
        Alert.alert(t("settings.widgets.notSupported"));
      }
    } catch (error) {
      Alert.alert("Error", String(error));
    }
  };

  return (
    <Card variant="grouped" borderRadius="$7" borderWidth={1} borderColor="$outline">
      {/* Header row - tappable */}
      <Pressable
        onPress={toggleExpand}
        padding="$4"
        accessibilityRole="button"
        accessibilityState={{ expanded }}
        accessibilityLabel={t(widget.nameKey)}>
        <HStack alignItems="center">
          <Box
            width={40}
            height={40}
            borderRadius="$6"
            backgroundColor="$primarySubtle"
            alignItems="center"
            justifyContent="center">
            <Icon as={widget.icon} size="sm" color="$primary" />
          </Box>
          <VStack flex={1} marginStart="$3">
            <Text size="lg" fontWeight="600">
              {t(widget.nameKey)}
            </Text>
            <Text size="xs" color="$typographySecondary">
              {widget.size}
            </Text>
          </VStack>
          <Icon
            as={ChevronDown}
            size="sm"
            color="$typographySecondary"
            style={{ transform: [{ rotate: expanded ? "180deg" : "0deg" }] }}
          />
        </HStack>
      </Pressable>

      {/* Expanded content */}
      {expanded && (
        <VStack paddingHorizontal="$4" paddingBottom="$4" gap="$3">
          <Text size="sm" color="$typographySecondary">
            {t(widget.descKey)}
          </Text>
          <Button size="md" width="100%" onPress={handlePin} disabled={!canPin}>
            <Button.Icon as={Plus} />
            <Button.Text fontWeight="500">{t("settings.widgets.addToHomeScreen")}</Button.Text>
          </Button>
        </VStack>
      )}
    </Card>
  );
};

// An Android widget setting: icon, what it does, and its switch. The optional
// note is a condition the setting carries, shown under the description.
const WidgetSwitchCard = ({
  icon,
  title,
  description,
  note,
  accessibilityLabel,
  enabled,
  onValueChange,
}: {
  icon: typeof Clock;
  title: string;
  description: string;
  note?: string;
  accessibilityLabel: string;
  enabled: boolean;
  onValueChange: (value: boolean) => void;
}) => (
  <Card variant="grouped" borderRadius="$7" borderWidth={1} borderColor="$outline">
    <HStack padding="$4" alignItems="center" gap="$3">
      <Box
        width={40}
        height={40}
        borderRadius="$6"
        backgroundColor="$primarySubtle"
        alignItems="center"
        justifyContent="center">
        <Icon as={icon} size="sm" color="$primary" />
      </Box>
      <VStack flex={1} gap="$0.5">
        <Text size="lg" fontWeight="600">
          {title}
        </Text>
        <Text size="xs" color="$typographySecondary">
          {description}
        </Text>
        {note ? (
          <Text size="xs" color="$typographySecondary" marginTop="$1">
            {note}
          </Text>
        ) : null}
      </VStack>
      <Switch
        value={enabled}
        onValueChange={onValueChange}
        style={{ minWidth: 44, minHeight: 44 }}
        accessibilityRole="switch"
        accessibilityLabel={accessibilityLabel}
        accessibilityState={{ checked: enabled }}
      />
    </HStack>
  </Card>
);

const REFRESH_TOASTS = {
  confirmed: { key: "settings.widgets.refreshConfirmed", show: MessageToast.showSuccess },
  pending: { key: "settings.widgets.refreshPending", show: MessageToast.showInfo },
  "none-placed": { key: "settings.widgets.refreshNonePlaced", show: MessageToast.showInfo },
  unavailable: { key: "settings.widgets.refreshFailed", show: MessageToast.showError },
} as const satisfies Record<WidgetRefreshResult, { key: string; show: (message: string) => void }>;

const WidgetSettings = () => {
  const insets = useSafeAreaInsets();
  const { t } = useTranslation();
  let canPin = false;
  try {
    canPin = Platform.OS === PlatformType.ANDROID && isPinningSupported();
  } catch {
    canPin = false;
  }
  const [batteryOptDisabled, setBatteryOptDisabled] = useState(true);
  const [persistentNotificationEnabled, setPersistentNotificationEnabledState] = useState(false);
  // True only while the user's grant is pending (dialog open), so returning to
  // the app can confirm success with a toast rather than a silent card swap.
  const awaitingBatteryGrant = useRef(false);
  const { becameActiveAt } = useAppVisibility();

  // Re-read on navigation focus AND every foreground return — the battery
  // dialog is a separate system Activity, so RN navigation focus never fires
  // when the user comes back from it; only the AppState 'active' transition does.
  const refreshBatteryState = useCallback(() => {
    if (Platform.OS !== PlatformType.ANDROID) return;
    const disabled = isBatteryOptimizationDisabled();
    setBatteryOptDisabled(disabled);
    if (disabled && awaitingBatteryGrant.current) {
      awaitingBatteryGrant.current = false;
      MessageToast.showSuccess(t("settings.widgets.batteryOptEnabled"));
    }
  }, [t]);

  useFocusEffect(refreshBatteryState);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- syncs state from a native battery query on foreground return
    refreshBatteryState();
  }, [becameActiveAt, refreshBatteryState]);

  const refreshPersistentNotificationState = useCallback(() => {
    if (Platform.OS !== PlatformType.ANDROID) return;
    setPersistentNotificationEnabledState(isPersistentNotificationEnabled());
  }, []);

  useFocusEffect(refreshPersistentNotificationState);

  const handlePersistentNotification = useCallback(
    async (enabled: boolean) => {
      const previous = persistentNotificationEnabled;
      try {
        const accepted = await applySettingToggle(enabled, previous, {
          setLocalEnabled: setPersistentNotificationEnabledState,
          setNativeEnabled: setPersistentNotificationEnabled,
        });
        if (!accepted && enabled) {
          MessageToast.showError(t("settings.widgets.persistentNotificationDenied"));
        }
      } catch {
        // The helper restores the previous value when the native write fails.
      }
    },
    [persistentNotificationEnabled, t]
  );

  // Android-only settings: the screen reads them back on focus.
  const showTimer = useNativeSettingSwitch(true, isShowTimerEnabled, setShowTimerEnabled);
  const appLanguage = useNativeSettingSwitch(false, isAppLanguageEnabled, setAppLanguageEnabled);
  const phoneColours = useNativeSettingSwitch(false, isPhoneColoursEnabled, setPhoneColoursEnabled);
  // The phone's dynamic colours exist from Android 12, so older phones keep the sky with no row.
  const canUsePhoneColours = isPhoneColoursSupported();
  const { refresh: refreshShowTimer } = showTimer;
  const { refresh: refreshAppLanguage } = appLanguage;
  const { refresh: refreshPhoneColours } = phoneColours;
  const refreshNativeSwitches = useCallback(() => {
    if (Platform.OS !== PlatformType.ANDROID) return;
    refreshShowTimer();
    refreshAppLanguage();
    refreshPhoneColours();
  }, [refreshShowTimer, refreshAppLanguage, refreshPhoneColours]);

  useFocusEffect(refreshNativeSwitches);

  const handleBatteryOptimization = () => {
    awaitingBatteryGrant.current = true;
    requestDisableBatteryOptimization();
  };

  const [refreshing, setRefreshing] = useState(false);

  const handleRefresh = useCallback(async () => {
    if (refreshing) return;
    setRefreshing(true);
    // Outlives the poll window so the outcome replaces it rather than following a
    // gap of silence — the pending path runs slightly past the deadline itself.
    MessageToast.showProgress(t("settings.widgets.refreshStarted"), {
      durationMs: CONFIRM_TIMEOUT_MS + 2000,
    });
    try {
      const result = await refreshWidgets({
        isReloadAvailable: isWidgetRefreshAvailable,
        getPlacedWidgetCount,
        getLastRenderedAt: getWidgetLastRenderedAt,
        reload: triggerWidgetReload,
        now: Date.now,
        sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
      });
      const toast = REFRESH_TOASTS[result];
      toast.show(t(toast.key));
    } finally {
      setRefreshing(false);
    }
  }, [refreshing, t]);

  return (
    <ScreenSky>
      <SkyScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingTop: insets.top, paddingBottom: 40 }}>
        <SkyOccluder column>
          <ScreenHeader title={t("settings.widgets.title")} back />
        </SkyOccluder>
        <SkyOccluder column>
          <ScreenContent gap="$3" paddingTop="$6" paddingBottom="$4">
            {/* Description */}
            <Text size="sm" color="$mutedSky">
              {t("settings.widgets.description")}
            </Text>

            {/* iOS info note */}
            {Platform.OS === PlatformType.IOS && (
              <Card
                flexDirection="row"
                gap="$3"
                borderRadius="$7"
                borderWidth={1}
                borderColor="$outline"
                alignItems="flex-start">
                <Icon as={Info} size="sm" color="$primary" style={{ marginTop: 2 }} />
                <Text size="sm" flex={1}>
                  {t("settings.widgets.iosNote")}
                </Text>
              </Card>
            )}

            {/* Manual escape hatch: rebuild every widget timeline from current data. */}
            <Card.Pressable
              onPress={handleRefresh}
              disabled={refreshing}
              borderRadius="$7"
              borderWidth={1}
              borderColor="$outline"
              accessibilityRole="button"
              accessibilityState={{ disabled: refreshing }}
              accessibilityLabel={t("settings.widgets.refreshNow")}>
              <HStack gap="$3" alignItems="center">
                {refreshing ? (
                  <Spinner size="small" color="$primary" />
                ) : (
                  <Icon as={RotateCcw} size="sm" color="$primary" />
                )}
                <VStack flex={1} gap="$0.5">
                  <Text size="sm" fontWeight="600">
                    {t("settings.widgets.refreshNow")}
                  </Text>
                  <Text size="xs" color="$typographySecondary">
                    {t("settings.widgets.refreshNowDesc")}
                  </Text>
                </VStack>
              </HStack>
            </Card.Pressable>

            {/* Battery optimization banner (Android only) */}
            {Platform.OS === PlatformType.ANDROID && !batteryOptDisabled && (
              <Pressable
                onPress={handleBatteryOptimization}
                padding="$4"
                borderRadius="$7"
                borderWidth={1}
                borderColor="$warning"
                backgroundColor="$warningSubtle"
                accessibilityRole="button"
                accessibilityLabel={t("settings.widgets.batteryOptTitle")}>
                <HStack gap="$3" alignItems="flex-start">
                  <Icon as={BatteryWarning} size="md" color="$warning" style={{ marginTop: 2 }} />
                  <VStack flex={1} gap="$1">
                    <Text size="sm" fontWeight="600">
                      {t("settings.widgets.batteryOptTitle")}
                    </Text>
                    <Text size="xs" color="$typographySecondary">
                      {t("settings.widgets.batteryOptDesc")}
                    </Text>
                  </VStack>
                </HStack>
              </Pressable>
            )}

            {Platform.OS === PlatformType.ANDROID && batteryOptDisabled && (
              <Card
                flexDirection="row"
                gap="$2"
                paddingHorizontal="$4"
                paddingVertical="$3"
                borderRadius="$7"
                borderWidth={1}
                borderColor="$outline"
                alignItems="center">
                <Icon as={CircleCheck} size="sm" color="$success" />
                <Text size="xs" color="$typographySecondary" flex={1}>
                  {t("settings.widgets.batteryOptDone")}
                </Text>
              </Card>
            )}

            {/* Notification shade card (Android only) */}
            {Platform.OS === PlatformType.ANDROID && (
              <WidgetSwitchCard
                icon={Clock}
                title={t("settings.widgets.persistentNotification")}
                description={t("settings.widgets.persistentNotificationDesc")}
                accessibilityLabel={t("a11y.settings.widgets.persistentNotification")}
                enabled={persistentNotificationEnabled}
                onValueChange={handlePersistentNotification}
              />
            )}

            {/* Widget look: the sky or the phone's colours (Android 12 and later) */}
            {Platform.OS === PlatformType.ANDROID && canUsePhoneColours && (
              <WidgetSwitchCard
                icon={Palette}
                title={t("settings.widgets.phoneColours")}
                description={t("settings.widgets.phoneColoursDesc")}
                accessibilityLabel={t("settings.widgets.phoneColours")}
                enabled={phoneColours.enabled}
                onValueChange={phoneColours.onValueChange}
              />
            )}

            {/* Widget language: the app's or the phone's (Android only) */}
            {Platform.OS === PlatformType.ANDROID && (
              <WidgetSwitchCard
                icon={Globe}
                title={t("settings.widgets.appLanguage")}
                description={t("settings.widgets.appLanguageDesc")}
                // The note covers the language this switch can make differ, and
                // only while Show Timer is on: off, there is no timer to explain.
                note={
                  appLanguage.enabled && showTimer.enabled
                    ? t("settings.widgets.appLanguageTimerNote")
                    : undefined
                }
                accessibilityLabel={t("settings.widgets.appLanguage")}
                enabled={appLanguage.enabled}
                onValueChange={appLanguage.onValueChange}
              />
            )}

            {/* Prayer widget countdown (Android only) */}
            {Platform.OS === PlatformType.ANDROID && (
              <WidgetSwitchCard
                icon={Timer}
                title={t("settings.widgets.showTimer")}
                description={t("settings.widgets.showTimerDesc")}
                accessibilityLabel={t("settings.widgets.showTimer")}
                enabled={showTimer.enabled}
                onValueChange={showTimer.onValueChange}
              />
            )}

            {/* Android widget list */}
            {Platform.OS === PlatformType.ANDROID && (
              <VStack gap="$2">
                {WIDGETS.map((widget) => (
                  <WidgetCard key={widget.type} widget={widget} canPin={canPin} t={t} />
                ))}

                {!canPin && (
                  <Text size="xs" color="$mutedSky" textAlign="center" marginTop="$2">
                    {t("settings.widgets.notSupported")}
                  </Text>
                )}
              </VStack>
            )}
          </ScreenContent>
        </SkyOccluder>
      </SkyScrollView>
    </ScreenSky>
  );
};

export default WidgetSettings;
