import {
  useLayoutEffect,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
  type RefObject,
} from "react";
import { useTranslation } from "react-i18next";
import { Platform, View, type ScrollViewInstance, type ViewInstance } from "react-native";
import { router, useLocalSearchParams, useRoute } from "expo-router";
import { useNavigation, useNavigationState } from "expo-router/react-navigation";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { HelpCircle } from "lucide-react-native";

import {
  EmergencyQuietSettings,
  GentleWakeUpSettings,
  SnoozeSettings,
  SoundPicker,
  TaskPicker,
  TimingSettings,
  VibrationSettings,
  VolumeSlider,
  type TaskTrialTarget,
} from "@/components/alarm";
import AlarmGuide from "@/components/alarm/AlarmGuide";
import { AlarmList, alarmTypeFromParam } from "@/components/alarm/hub/AlarmList";
import { ChoiceCaption } from "@/components/alarm/ChoiceCaption";
import { PaneRoute } from "@/components/navigation/PaneRoute";
import { Box } from "@/components/ui/box";
import { BUTTON_INTENT, Button, type ButtonIntent } from "@/components/ui/button";
import { ListGroup } from "@/components/ui/list-group";
import { LIST_ROW_STYLE, LIST_ROW_VARIANT, ListRow } from "@/components/ui/list-row";
import { NARROW, PanePair } from "@/components/ui/pane-pair";
import { ScreenContent } from "@/components/ui/screen-content";
import { ScreenHeader } from "@/components/ui/screen-header";
import { Section } from "@/components/ui/section";
import { ScreenSky, SkyOccluder, SkyScrollView } from "@/components/ui/sky-background";
import { SwitchGroup } from "@/components/ui/switch-group";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import {
  ALARM_PREVIEW_STATE,
  ALARM_TYPE,
  PREVIEW_ALARM_SECONDS,
  type AlarmPreviewState,
} from "@/constants/Alarm";
import {
  ALARM_GUIDE_RETURN,
  ALARM_GUIDE_ROW_TEST_ID,
  ALARM_TASK_SECTION_TEST_ID,
  type AlarmGuideReturn,
} from "@/constants/AlarmGuide";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { E2E_ID } from "@/constants/E2E";
import { HAPTIC_FEEDBACK } from "@/constants/Haptics";
import { SECTION_KIND } from "@/constants/Section";
import { TASK_TRIAL_PARAM, TASK_TRIAL_PATH } from "@/constants/WakeTaskShell";
import { PANES } from "@/constants/Panes";
import { PlatformType } from "@/enums/app";
import { useAlarmGuide } from "@/hooks/useAlarmGuide";
import { useAlarmOn } from "@/hooks/useAlarmOn";
import { useAlarmTypeSettings } from "@/hooks/useAlarmTypeSettings";
import { useHaptic } from "@/hooks/useHaptic";
import { OpenBesideContext, type OpenPage } from "@/hooks/useOpenDetail";
import { usePaneLayout } from "@/hooks/usePaneLayout";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { useStatusBarFade } from "@/hooks/useStatusBarFade";
import type { AlarmType } from "@/types/alarm";
import { canTurnOnAlarm } from "@/utils/alarmReadiness";
import { schedulePreviewAlarm } from "@/utils/alarmScheduler";
import { toScheduledAlarmType } from "@/utils/alarmTypes";
import { layoutFocus } from "@/utils/layoutFocus";

const GROUPED_FRAME = LIST_ROW_STYLE[LIST_ROW_VARIANT.GROUPED].frame;
const PREVIEW_FAILED_MS = 3000;

/** Filled when ready, quiet while it counts down, in danger once it fails. */
const PREVIEW_INTENT = {
  [ALARM_PREVIEW_STATE.IDLE]: BUTTON_INTENT.PRIMARY,
  [ALARM_PREVIEW_STATE.PENDING]: BUTTON_INTENT.OUTLINE,
  [ALARM_PREVIEW_STATE.FAILED]: BUTTON_INTENT.DESTRUCTIVE,
} as const satisfies Record<AlarmPreviewState, ButtonIntent>;

/** A block in a list group, inset as the group's rows are. */
const Pane = ({ children }: { children: ReactNode }) => (
  <VStack
    gap="$3"
    paddingHorizontal={GROUPED_FRAME.paddingHorizontal}
    paddingVertical={GROUPED_FRAME.paddingVertical}>
    {children}
  </VStack>
);

type EditorProps = {
  alarmType: AlarmType;
  pendingEnable: RefObject<Map<AlarmType, symbol>>;
  /** The alarm the screen shows now; null once the person has left. */
  shownRef: RefObject<AlarmType | null>;
};

const AlarmEditor = ({ alarmType, pendingEnable, shownRef }: EditorProps) => {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
  const fajr = alarmType === ALARM_TYPE.FAJR;
  // Previews fire by scheduled type ("jummah"), not the settings key ("friday").
  const scheduledType = toScheduledAlarmType(alarmType);
  const hapticSelection = useHaptic(HAPTIC_FEEDBACK.SELECTION);

  const { settings, update, setEnabled } = useAlarmTypeSettings(alarmType);
  const shownOn = useAlarmOn(alarmType);
  const reduceMotion = useReducedMotion();

  const guide = useAlarmGuide();
  const scroller = useRef<ScrollViewInstance>(null);
  const enableRow = useRef<ViewInstance>(null);
  const guideRow = useRef<ViewInstance>(null);
  const [pickerTitle] = useState(layoutFocus);
  // The content's top in the scroll view, and the picker's top in the content.
  const contentY = useRef(0);
  const pickerY = useRef(0);
  const [guideReturn, setGuideReturn] = useState<AlarmGuideReturn>(ALARM_GUIDE_RETURN.TOP);

  const showGuide = () => {
    setGuideReturn(ALARM_GUIDE_RETURN.ROW);
    guide.show();
  };

  // Where the status-bar fade ends; 0 on a screen padded below the bar.
  const fade = useStatusBarFade();
  const fadeEnd = fade ? fade.hidden + fade.ramp : 0;

  const tryTaskFromGuide = () => {
    setGuideReturn(ALARM_GUIDE_RETURN.PICKER);
    scroller.current?.scrollTo({
      // The picker's title rests just below the fade.
      y: Math.max(0, contentY.current + pickerY.current - fadeEnd),
      animated: !reduceMotion,
    });
    guide.close();
  };

  const [previewState, setPreviewState] = useState<AlarmPreviewState>(ALARM_PREVIEW_STATE.IDLE);
  // Seconds left in the pending window, ticked down live for the button label.
  const [previewRemaining, setPreviewRemaining] = useState(PREVIEW_ALARM_SECONDS);
  const previewVisit = useRef(0);
  const previewIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const previewFailTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearPreviewTimers = () => {
    if (previewIntervalRef.current) clearInterval(previewIntervalRef.current);
    if (previewFailTimerRef.current) clearTimeout(previewFailTimerRef.current);
  };

  useLayoutEffect(
    () => () => {
      previewVisit.current += 1;
      clearPreviewTimers();
    },
    []
  );

  const handlePreviewAlarm = async () => {
    if (previewState === ALARM_PREVIEW_STATE.PENDING) return;
    hapticSelection();
    clearPreviewTimers();

    const visit = previewVisit.current;
    const id = await schedulePreviewAlarm(scheduledType, PREVIEW_ALARM_SECONDS);
    if (visit !== previewVisit.current) return;
    if (id) {
      setPreviewState(ALARM_PREVIEW_STATE.PENDING);
      setPreviewRemaining(PREVIEW_ALARM_SECONDS);
      const startedAt = Date.now();
      previewIntervalRef.current = setInterval(() => {
        const left = Math.round(PREVIEW_ALARM_SECONDS - (Date.now() - startedAt) / 1000);
        if (left <= 0) {
          clearPreviewTimers();
          setPreviewState(ALARM_PREVIEW_STATE.IDLE);
        } else {
          setPreviewRemaining(left);
        }
      }, 1000);
    } else {
      setPreviewState(ALARM_PREVIEW_STATE.FAILED);
      previewFailTimerRef.current = setTimeout(
        () => setPreviewState(ALARM_PREVIEW_STATE.IDLE),
        PREVIEW_FAILED_MS
      );
    }
  };

  const handleEnabledToggle = async (enabled: boolean) => {
    const pending = pendingEnable.current;
    if (enabled && pending.has(alarmType)) return;
    hapticSelection();
    if (!enabled) {
      pending.delete(alarmType);
      await setEnabled(false);
      return;
    }

    const request = Symbol();
    pending.set(alarmType, request);
    const ready = await canTurnOnAlarm();
    if (pending.get(alarmType) !== request) return;
    pending.delete(alarmType);
    if (ready) {
      await setEnabled(true);
      return;
    }

    const shown = shownRef.current;
    const state = navigation.getState();
    if (
      (shown === null || shown === alarmType) &&
      state?.routes[state.index]?.name !== BACK_DESTINATION.SETTINGS_FEEDBACK.route
    ) {
      router.push(BACK_DESTINATION.SETTINGS_ALARM.href);
    }
  };

  const openTrial = (target: TaskTrialTarget) =>
    router.push({
      pathname: TASK_TRIAL_PATH,
      params: { [TASK_TRIAL_PARAM.ALARM_TYPE]: alarmType, [TASK_TRIAL_PARAM.TASK]: target },
    });

  const previewText =
    previewState === ALARM_PREVIEW_STATE.PENDING
      ? t("alarm.settings.previewAlarmPending", { seconds: previewRemaining })
      : previewState === ALARM_PREVIEW_STATE.FAILED
        ? t("alarm.settings.previewAlarmFailed")
        : null;

  return (
    // The sky runs under the status bar; the content pads itself clear of it.
    <ScreenSky>
      <SkyScrollView
        ref={scroller}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          flexGrow: 1,
          paddingTop: insets.top,
          paddingBottom: insets.bottom,
        }}>
        <SkyOccluder column>
          <ScreenHeader
            title={fajr ? t("alarm.settings.fajrAlarm") : t("alarm.settings.fridayAlarm")}
            subtitle={
              fajr
                ? t("alarm.settings.fajrEnableDescription")
                : t("alarm.settings.fridayEnableDescription")
            }
            back={{ fallback: BACK_DESTINATION.SETTINGS_ALARM }}
          />
        </SkyOccluder>

        <View onLayout={({ nativeEvent }) => (contentY.current = nativeEvent.layout.y)}>
          <SkyOccluder column>
            <ScreenContent paddingTop="$2" paddingBottom="$8" gap="$section">
              <ListGroup>
                <SwitchGroup
                  ref={enableRow}
                  testID={E2E_ID.ALARM_ENABLE_SWITCH}
                  variant={LIST_ROW_VARIANT.GROUPED}
                  label={t("alarm.settings.enableAlarm")}
                  value={shownOn}
                  onValueChange={(enabled) => void handleEnabledToggle(enabled)}
                />
              </ListGroup>

              {shownOn && (
                <>
                  <Section title={t("alarm.settings.timing")} kind={SECTION_KIND.LABEL}>
                    <ListGroup>
                      <Pane>
                        <Text size="sm" color="$muted">
                          {fajr
                            ? t("alarm.settings.timingDescriptionFajr")
                            : t("alarm.settings.timingDescriptionFriday")}
                        </Text>
                        <TimingSettings
                          value={settings.timing}
                          alarmType={alarmType}
                          onChange={(timing) => update({ timing })}
                        />
                      </Pane>
                    </ListGroup>
                  </Section>

                  <Section title={t("alarm.settings.sound")} kind={SECTION_KIND.LABEL}>
                    <ListGroup>
                      <Pane>
                        <SoundPicker
                          value={settings.sound}
                          onChange={(sound) => update({ sound })}
                        />
                      </Pane>
                      <Pane>
                        <ChoiceCaption>{t("alarm.settings.volume")}</ChoiceCaption>
                        <VolumeSlider
                          value={settings.volume}
                          onChange={(volume) => update({ volume })}
                        />
                      </Pane>
                      {/* iOS rings at the system's alarm volume, so it has no ramp. */}
                      {Platform.OS === PlatformType.ANDROID && (
                        <GentleWakeUpSettings
                          value={settings.gentleWakeUp}
                          onChange={(gentleWakeUp) => update({ gentleWakeUp })}
                        />
                      )}
                    </ListGroup>
                  </Section>

                  <Box
                    testID={ALARM_TASK_SECTION_TEST_ID}
                    onLayout={({ nativeEvent }) => {
                      pickerY.current = nativeEvent.layout.y;
                    }}>
                    <Section
                      title={t("alarm.task.picker")}
                      kind={SECTION_KIND.LABEL}
                      titleFocus={pickerTitle}>
                      <ListGroup>
                        <Pane>
                          <TaskPicker
                            tasks={settings.tasks}
                            onChange={(tasks) => update({ tasks })}
                            onTry={openTrial}
                          />
                        </Pane>
                        <Pane>
                          <ChoiceCaption>{t("alarm.quiet.settings.title")}</ChoiceCaption>
                          <EmergencyQuietSettings />
                        </Pane>
                      </ListGroup>
                    </Section>
                  </Box>

                  <Section title={t("alarm.editor.snoozeVibration")} kind={SECTION_KIND.LABEL}>
                    <ListGroup>
                      <SnoozeSettings
                        value={settings.snooze}
                        onChange={(snooze) => update({ snooze })}
                      />
                      <VibrationSettings
                        value={settings.vibration}
                        onChange={(vibration) => update({ vibration })}
                      />
                    </ListGroup>
                  </Section>

                  {/* A full rehearsal with the saved settings of this alarm. */}
                  <Section title={t("alarm.settings.previewAlarm")} kind={SECTION_KIND.LABEL}>
                    <ListGroup>
                      <Pane>
                        <Text size="sm" color="$muted">
                          {t("alarm.settings.previewAlarmHint")}
                        </Text>
                        <Button
                          size="lg"
                          minHeight="$target"
                          intent={PREVIEW_INTENT[previewState]}
                          disabled={previewState === ALARM_PREVIEW_STATE.PENDING}
                          onPress={handlePreviewAlarm}
                          accessibilityRole="button"
                          accessibilityLabel={t("a11y.alarm.previewAlarm", {
                            seconds: PREVIEW_ALARM_SECONDS,
                          })}
                          accessibilityState={{
                            disabled: previewState === ALARM_PREVIEW_STATE.PENDING,
                          }}>
                          <Button.Text>
                            {previewText ?? t("alarm.settings.previewAlarm")}
                          </Button.Text>
                        </Button>
                      </Pane>
                    </ListGroup>
                  </Section>
                </>
              )}

              <ListGroup>
                <ListRow
                  ref={guideRow}
                  testID={ALARM_GUIDE_ROW_TEST_ID}
                  variant={LIST_ROW_VARIANT.GROUPED}
                  icon={HelpCircle}
                  title={t("alarm.guide.row")}
                  hint={t("a11y.alarm.guide.rowHint")}
                  onPress={showGuide}
                />
              </ListGroup>
            </ScreenContent>
          </SkyOccluder>
        </View>
      </SkyScrollView>

      <AlarmGuide
        open={guide.open}
        onClose={guide.close}
        onTryTask={shownOn ? tryTaskFromGuide : undefined}
        finalFocusRef={
          guideReturn === ALARM_GUIDE_RETURN.ROW
            ? guideRow
            : guideReturn === ALARM_GUIDE_RETURN.PICKER
              ? pickerTitle.ref
              : enableRow
        }
      />
    </ScreenSky>
  );
};

type BesideOpenerProps = { route: ReturnType<typeof useRoute>; children: ReactElement };

/** An editor opened elsewhere: the alarms beside it, its opener still behind. */
const BesideOpener = ({ route, children }: BesideOpenerProps) => {
  const two = usePaneLayout().panes === PANES.TWO;
  const open: OpenPage = { route: route.name, params: { ...route.params } };
  return (
    <ScreenSky>
      <PanePair
        start={
          two ? (
            <OpenBesideContext value={{ open, pageKey: route.key }}>
              <AlarmList />
            </OpenBesideContext>
          ) : null
        }
        end={children}
        narrow={NARROW.END}
      />
    </ScreenSky>
  );
};

/** One alarm's settings; the alarm list sits beside it where two panes fit. */
const AlarmTypeSettingsScreen = () => {
  const route = useRoute();
  const { type } = useLocalSearchParams<{ type: string }>();
  const alarmType = alarmTypeFromParam(type);
  const pendingEnable = useRef(new Map<AlarmType, symbol>());
  const shownRef = useRef<AlarmType | null>(alarmType);
  useLayoutEffect(() => {
    shownRef.current = alarmType;
  }, [alarmType]);
  useLayoutEffect(
    () => () => {
      shownRef.current = null;
    },
    []
  );
  // From the hub's row, the hub is behind; anything else opened it directly.
  const fromHub = useNavigationState((state) => {
    const at = state.routes.findIndex(({ key }) => key === route.key);
    return at > 0 && state.routes[at - 1]?.name === BACK_DESTINATION.SETTINGS_ALARM.route;
  });
  // Another alarm from the list is a new page, so a rehearsal's countdown
  // ends as it does on leaving; its settings are already saved.
  const editor = (
    <AlarmEditor
      key={alarmType}
      alarmType={alarmType}
      pendingEnable={pendingEnable}
      shownRef={shownRef}
    />
  );
  // PaneRoute puts the hub under a direct open, so back would skip the opener.
  return fromHub ? (
    <PaneRoute route={route} besideList={<AlarmList />}>
      {editor}
    </PaneRoute>
  ) : (
    <BesideOpener route={route}>{editor}</BesideOpener>
  );
};

export default AlarmTypeSettingsScreen;
