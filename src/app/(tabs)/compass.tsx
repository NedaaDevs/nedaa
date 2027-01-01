import { type ComponentProps, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useIsFocused } from "expo-router";
import { Info } from "lucide-react-native";
import { useTranslation } from "react-i18next";
import type { TFunction } from "i18next";

import {
  CompassDetails,
  type CompassDetailsProps,
  CompassDetailsSheet,
} from "@/components/compass/CompassDetailsSheet";
import { CompassDial } from "@/components/compass/CompassDial";
import { CompassOverlay } from "@/components/compass/CompassOverlay";
import { QiblaBearing } from "@/components/compass/QiblaBearing";
import { Box } from "@/components/ui/box";
import { CALLOUT_TONE, Callout } from "@/components/ui/callout";
import { centredAt, EXPANDED_WIDTH } from "@/components/ui/expanded";
import { HStack } from "@/components/ui/hstack";
import { SpokenStatus } from "@/components/ui/live-region";
import { NARROW, PanePair } from "@/components/ui/pane-pair";
import { PILL_TONE, Pill, type PillTone } from "@/components/ui/pill";
import { ScreenContent, screenGutterWidth } from "@/components/ui/screen-content";
import { ScreenHeader } from "@/components/ui/screen-header";
import { ScreenSky, SkyOccluder, SkyScrollView } from "@/components/ui/sky-background";
import { StatePanel } from "@/components/ui/state-panel";
import { Text } from "@/components/ui/text";
import { TextAction } from "@/components/ui/text-action";
import { VStack } from "@/components/ui/vstack";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { HAPTIC_FEEDBACK } from "@/constants/Haptics";
import { PANES } from "@/constants/Panes";
import { QIBLA_LARGE, QIBLA_LARGE_PART } from "@/constants/QiblaLarge";
import { STATE_PANEL_KIND, type StatePanelKind } from "@/constants/StatePanel";
import {
  CompassLocationSource,
  CompassNorthReference,
  CompassOverlayVariant,
  CompassReliabilityIssue,
  QiblaGuidanceKind,
  QiblaTrustLevel,
  QiblaTurnSide,
  type CompassLocationSourceValue,
  type CompassReliabilityIssueValue,
} from "@/enums/compass";
import { LocationMode } from "@/enums/location";
import { useAppVisibility } from "@/hooks/useAppVisibility";
import { useCompass } from "@/hooks/useCompass";
import { useCompassLocation } from "@/hooks/useCompassLocation";
import { useDelayedFlag } from "@/hooks/useDelayedFlag";
import { DEVICE_CLASS, useDeviceClass } from "@/hooks/useDeviceClass";
import { useHaptic } from "@/hooks/useHaptic";
import { useQiblaHaptics } from "@/hooks/useQiblaHaptics";
import { useQiblaLarge } from "@/hooks/useQiblaLarge";
import { useMinuteClock } from "@/hooks/useMinuteClock";
import { usePaneLayout, usePaneWidth } from "@/hooks/usePaneLayout";
import { useNewestPlace } from "@/hooks/usePlace";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { useTabBarInset } from "@/hooks/useTabBarInset";
import { useScreenshotSeed } from "@/screenshot-mode/useScreenshotSeed";
import { useLocationStore } from "@/stores/location";
import type { CompassLocationFix } from "@/types/compass";
import { AppLogger } from "@/utils/appLogger";
import {
  calculateBearingUncertaintyDegrees,
  calculateDistanceToMecca,
  calculateQiblaDirection,
  getCalibrationOverlayVisible,
  getCompassSensorReliability,
  getHeadingReliabilityIssue,
  getNativeCompassReliabilityIssue,
  getTiltOverlayVisible,
  getTranslatedCompassDirection,
  manualLocationToFix,
} from "@/utils/compass";
import { fixAgeOf } from "@/utils/fixAge";
import { LTR_ISOLATE } from "@/utils/digits";
import { formatNumberToLocale } from "@/utils/number";
import { formatDegrees } from "@/utils/qiblaDegrees";
import { getQiblaDialSize } from "@/utils/qiblaDialGeometry";
import {
  getQiblaGuidance,
  getQiblaTrust,
  getQiblaWedgeHalfWidth,
  getSpokenTurnDegrees,
  type QiblaGuidance,
  type QiblaTrust,
} from "@/utils/qiblaGuidance";

const log = AppLogger.create("compass");

/** The headline's size, the gap under it and the gap between the parts, per amount of room. */
const LOOK = {
  compact: { headline: "headline", words: "$2", body: "$5" },
  large: { headline: "heading", words: "$3", body: "$5" },
  roomy: { headline: "display", words: "$3", body: "$7" },
} as const;

const CALIBRATE_OVERLAY_DELAY_MS = 1_000;
const TILT_OVERLAY_DELAY_MS = 500;

const getSensorIssue = (
  compass: ReturnType<typeof useCompass>,
  requiresTrueNorth: boolean
): CompassReliabilityIssueValue | null => {
  if (!compass.isAvailable) return CompassReliabilityIssue.SENSOR_UNAVAILABLE;
  if (!compass.isActive) return CompassReliabilityIssue.SENSOR_STARTING;
  const nativeIssue = getNativeCompassReliabilityIssue(compass.error);
  if (nativeIssue) return nativeIssue;

  return getHeadingReliabilityIssue(
    {
      heading: compass.heading,
      accuracyDegrees: compass.accuracyDegrees,
      isValid: compass.isValid,
      northReference: compass.northReference,
      timestamp: compass.timestamp,
    },
    { now: compass.observedAt, requiresTrueNorth }
  );
};

/** The instruction under the dial, in words. */
const instructionText = (guidance: QiblaGuidance, t: TFunction): string => {
  switch (guidance.kind) {
    case QiblaGuidanceKind.TURN:
      return guidance.side === QiblaTurnSide.RIGHT
        ? t("compass.hint.turnRight")
        : t("compass.hint.turnLeft");
    case QiblaGuidanceKind.AROUND:
      return t("compass.guide.turnAround");
    case QiblaGuidanceKind.ALIGNED:
      return t("compass.guide.aligned");
    case QiblaGuidanceKind.CLOSE:
      return t("compass.guide.close");
  }
};

/** The instruction as spoken: a turn in its held 10° step. */
const spokenInstruction = (
  guidance: QiblaGuidance,
  turnStep: number | null,
  t: TFunction
): string => {
  if (guidance.kind !== QiblaGuidanceKind.TURN || turnStep === null) {
    return instructionText(guidance, t);
  }
  const count = turnStep;
  return guidance.side === QiblaTurnSide.RIGHT
    ? t("a11y.compass.turnRight", { count })
    : t("a11y.compass.turnLeft", { count });
};

/** The log's state when no issue blocks the reading. */
const RELIABILITY_READY = "ready" as const;

/** The panel's look: a wait, a missing sensor, or a failure with a way on. */
const panelKindFor = (issue: CompassReliabilityIssueValue): StatePanelKind => {
  if (issue === CompassReliabilityIssue.SENSOR_STARTING) return STATE_PANEL_KIND.LOADING;
  if (issue === CompassReliabilityIssue.SENSOR_UNAVAILABLE) return STATE_PANEL_KIND.UNAVAILABLE;
  return STATE_PANEL_KIND.ERROR;
};

type TrustLabel = {
  text: string;
  spoken: string;
  tone: PillTone;
  dot: boolean;
};

/** The trust pill: its words, its spoken form and its tone. */
const trustLabel = ({ level, degrees }: QiblaTrust, t: TFunction): TrustLabel => {
  switch (level) {
    case QiblaTrustLevel.GOOD:
      return {
        text: t("compass.trust.good", { degrees: formatNumberToLocale(`${degrees}`) }),
        spoken: t("a11y.compass.trustGood", { count: degrees }),
        tone: PILL_TONE.NEUTRAL,
        dot: true,
      };
    case QiblaTrustLevel.LOW: {
      if (degrees === null) {
        const text = t("compass.trust.lowUnbounded");
        return { text, spoken: text, tone: PILL_TONE.WARN, dot: false };
      }
      return {
        text: t("compass.trust.low", { degrees: formatNumberToLocale(`${degrees}`) }),
        spoken: t("a11y.compass.trustLow", { count: degrees }),
        tone: PILL_TONE.WARN,
        dot: false,
      };
    }
    case QiblaTrustLevel.UNKNOWN: {
      const text = t("compass.trust.unknown");
      return { text, spoken: text, tone: PILL_TONE.NEUTRAL, dot: false };
    }
    case QiblaTrustLevel.CALIBRATE: {
      const text = t("compass.sensorReliability.needsCalibration");
      return { text, spoken: text, tone: PILL_TONE.WARN, dot: false };
    }
  }
};

type PaneDialProps = Omit<ComponentProps<typeof CompassDial>, "size"> & {
  /** The large layout's diameter; the pane's own where absent. */
  largeSize?: number;
};

/** The dial at the size of the pane it draws in. */
const PaneDial = ({ largeSize, ...props }: PaneDialProps) => {
  const width = usePaneWidth();
  const expanded = useDeviceClass() === DEVICE_CLASS.EXPANDED;
  const size = getQiblaDialSize({ availableWidth: width, gutter: screenGutterWidth(), expanded });
  return <CompassDial {...props} size={largeSize ?? size} />;
};

const CompassScreen = () => {
  const { t } = useTranslation();
  // The chosen city the bearing is from, named as everywhere else.
  const chosenCity = useNewestPlace().city;
  const insets = useSafeAreaInsets();
  const tabBarInset = useTabBarInset();
  const large = useQiblaLarge();
  const hasDetailsPane = usePaneLayout().panes === PANES.TWO && !large;
  const isFocused = useIsFocused();
  const { isActive: isAppActive } = useAppVisibility();
  const now = useMinuteClock();
  const qiblaSeed = useScreenshotSeed("qibla");
  const isScreenshotMode = qiblaSeed !== null;
  const location = useCompassLocation({
    active: isFocused && isAppActive && !isScreenshotMode,
  });
  const hapticSelection = useHaptic(HAPTIC_FEEDBACK.SELECTION);
  const reduceMotion = useReducedMotion();
  const [sensorRestartKey, setSensorRestartKey] = useState(0);
  const [detailsOpen, setDetailsOpen] = useState(false);
  // The pane stands in for the sheet, so a fold back leaves it closed.
  if (hasDetailsPane && detailsOpen) setDetailsOpen(false);
  const [compassOnly, setCompassOnly] = useState(false);
  const locationMode = useLocationStore((state) => state.locationMode);
  const manualLocation = useLocationStore((state) => state.manualLocation);
  const manualChosenAt = useLocationStore((state) => state.manualLocationChosenAt);

  // A chosen city stands in without a device fix; a live fix wins. Stamped
  // with the choice time so it stays stable and the sensor does not restart.
  const manualFix = useMemo(
    () =>
      locationMode === LocationMode.MANUAL && manualLocation && manualChosenAt !== null
        ? manualLocationToFix(manualLocation, manualChosenAt)
        : null,
    [locationMode, manualLocation, manualChosenAt]
  );

  const effectiveFix: CompassLocationFix | null = qiblaSeed
    ? {
        latitude: qiblaSeed.lat,
        longitude: qiblaSeed.lng,
        accuracyMeters: 3,
        altitude: null,
        timestamp: 1,
      }
    : (location.fix ?? manualFix);
  const usesChosenCity = !qiblaSeed && !location.fix && manualFix !== null;

  // A chosen city reports as SAVED: fine for a bearing, not a live reading.
  const resolveLocationSource = (): CompassLocationSourceValue => {
    if (qiblaSeed) return CompassLocationSource.FRESH;
    if (location.fix) return location.source;
    return manualFix ? CompassLocationSource.SAVED : location.source;
  };
  const locationSource = resolveLocationSource();

  const compassPaused = isScreenshotMode || !isFocused || !isAppActive;
  const liveCompass = useCompass({
    paused: compassPaused,
    location: effectiveFix,
    locationFromProvider: location.fix !== null,
    restartKey: sensorRestartKey,
  });
  const compass = qiblaSeed
    ? {
        heading: qiblaSeed.heading,
        accuracyDegrees: 3,
        northReference: CompassNorthReference.TRUE,
        isAvailable: true,
        isActive: true,
        isValid: true,
        timestamp: 1,
        observedAt: 1,
        source: "cl_location" as const,
        error: null,
        tiltDegrees: null,
      }
    : liveCompass;

  // Compass-only drops the Qibla when true north cannot be resolved, so the
  // magnetic dial shows instead of a blocking panel.
  const requiresTrueNorth = effectiveFix !== null && !compassOnly;
  const sensorIssue = getSensorIssue(compass, requiresTrueNorth);

  // Unusable accuracy shows the calibrate overlay, not a blocking panel.
  const sensorUnreliable =
    getNativeCompassReliabilityIssue(compass.error) === CompassReliabilityIssue.SENSOR_UNCALIBRATED;

  // Each overlay's hysteresis reads its own last state, kept as state and
  // updated during render so a sample is judged against the one before it.
  const [calibrateRaw, setCalibrateRaw] = useState(false);
  const nextCalibrateRaw = getCalibrationOverlayVisible(
    compass.accuracyDegrees,
    sensorUnreliable,
    calibrateRaw
  );
  if (nextCalibrateRaw !== calibrateRaw) setCalibrateRaw(nextCalibrateRaw);
  const showCalibrate = useDelayedFlag(nextCalibrateRaw, CALIBRATE_OVERLAY_DELAY_MS);

  const [tiltRaw, setTiltRaw] = useState(false);
  const nextTiltRaw = getTiltOverlayVisible(compass.tiltDegrees, tiltRaw);
  if (nextTiltRaw !== tiltRaw) setTiltRaw(nextTiltRaw);
  const showHoldFlat = useDelayedFlag(nextTiltRaw, TILT_OVERLAY_DELAY_MS) && !showCalibrate;

  const blockingIssue =
    sensorIssue === CompassReliabilityIssue.SENSOR_UNCALIBRATED ? null : sensorIssue;
  const isReady = blockingIssue === null;

  const hasTrueNorth =
    compass.northReference === CompassNorthReference.TRUE ||
    compass.northReference === CompassNorthReference.TRUE_COMPUTED;
  // The bearing and distance hold for any compass, so they show without a sensor.
  const qiblaBearing = effectiveFix
    ? calculateQiblaDirection(effectiveFix.latitude, effectiveFix.longitude)
    : null;
  const distanceKm = effectiveFix
    ? calculateDistanceToMecca(effectiveFix.latitude, effectiveFix.longitude)
    : null;
  const qiblaDirection = isReady && hasTrueNorth ? qiblaBearing : null;
  const bearingUncertainty =
    effectiveFix && distanceKm !== null
      ? calculateBearingUncertaintyDegrees(effectiveFix.accuracyMeters, distanceKm * 1_000)
      : 0;

  const trust = getQiblaTrust({
    headingAccuracyDegrees: compass.accuracyDegrees,
    bearingUncertaintyDegrees: bearingUncertainty,
    calibrating: showCalibrate,
  });
  const canAlign = qiblaDirection !== null && trust.level === QiblaTrustLevel.GOOD;

  // The last guidance holds each band (aligned, turn around) until the heading
  // clears its outer edge; stored only when the kind changes.
  const [previousGuidance, setPreviousGuidance] = useState<QiblaGuidance | null>(null);
  const guidance =
    qiblaDirection === null
      ? null
      : getQiblaGuidance({
          heading: compass.heading,
          qiblaDirection,
          canAlign,
          previous: previousGuidance,
        });
  if (guidance?.kind !== previousGuidance?.kind) setPreviousGuidance(guidance);

  // The spoken step holds near its edges; stored only when it moves.
  const [previousTurnStep, setPreviousTurnStep] = useState<number | null>(null);
  const turnStep =
    guidance?.kind === QiblaGuidanceKind.TURN
      ? getSpokenTurnDegrees(guidance.degrees, previousTurnStep)
      : null;
  if (turnStep !== previousTurnStep) setPreviousTurnStep(turnStep);

  useQiblaHaptics({
    heading: compass.heading,
    target: qiblaDirection,
    graded: canAlign,
    active: !compassPaused && isReady && compass.isValid && !showCalibrate && !showHoldFlat,
  });

  const reliabilityKey = `${locationSource}:${blockingIssue ?? RELIABILITY_READY}:${showCalibrate}:${compass.source}:${compass.northReference}`;
  const previousReliabilityKey = useRef<string | null>(null);
  useEffect(() => {
    if (previousReliabilityKey.current === reliabilityKey) return;
    previousReliabilityKey.current = reliabilityKey;
    log.i(
      "Reliability",
      `state=${blockingIssue ?? RELIABILITY_READY} calibrateOverlay=${showCalibrate} location=${locationSource} source=${compass.source} northReference=${compass.northReference}`
    );
  }, [
    blockingIssue,
    compass.northReference,
    compass.source,
    locationSource,
    reliabilityKey,
    showCalibrate,
  ]);

  const requestLocation = useCallback(() => {
    void hapticSelection();
    if (location.needsSettings) {
      void location.openSettings();
      return;
    }
    void location.refresh();
  }, [hapticSelection, location]);
  const retrySensor = useCallback(() => {
    void hapticSelection();
    setSensorRestartKey((value) => value + 1);
  }, [hapticSelection]);
  const enableCompassOnly = useCallback(() => {
    void hapticSelection();
    setCompassOnly(true);
  }, [hapticSelection]);
  const openDetails = useCallback(() => {
    void hapticSelection();
    setDetailsOpen(true);
  }, [hapticSelection]);

  const headingRounded = Math.round(compass.heading) % 360;
  const headingDirection = getTranslatedCompassDirection(compass.heading, t);
  const headingText = `${formatDegrees(headingRounded)} ${headingDirection}`;
  const northReferenceLabel = t(
    compass.northReference === CompassNorthReference.MAGNETIC
      ? "compass.northReference.magnetic"
      : compass.northReference === CompassNorthReference.TRUE_COMPUTED
        ? "compass.northReference.trueComputed"
        : "compass.northReference.true"
  );
  const sensorAccuracyText =
    compass.accuracyDegrees !== null && Number.isFinite(compass.accuracyDegrees)
      ? // The figure alone, isolated so Arabic keeps "±5°" in order.
        `${LTR_ISOLATE.OPEN}${t("compass.accuracyDegrees", {
          degrees: formatNumberToLocale(`${Math.round(compass.accuracyDegrees)}`),
        })}${LTR_ISOLATE.CLOSE}`
      : t("compass.accuracyUnknown");
  const sensorReliabilityText = t(
    `compass.sensorReliability.${getCompassSensorReliability(compass.accuracyDegrees)}`
  );
  const distanceText =
    distanceKm === null
      ? null
      : `${formatNumberToLocale(`${Math.round(distanceKm)}`)} ${t("compass.km")}`;
  const bearingRounded = qiblaBearing === null ? null : Math.round(qiblaBearing) % 360;
  const qiblaText =
    qiblaBearing === null || bearingRounded === null
      ? null
      : `${formatDegrees(bearingRounded)} ${getTranslatedCompassDirection(qiblaBearing, t)}`;
  const savedAge =
    effectiveFix && locationSource === CompassLocationSource.SAVED && !usesChosenCity
      ? fixAgeOf(effectiveFix.timestamp, now.getTime())
      : null;
  const savedAgeText = savedAge
    ? t(`compass.locationSavedAge.${savedAge.unit}`, { count: savedAge.count })
    : null;
  const locationText = effectiveFix
    ? [
        t("compass.locationAccuracyMeters", {
          meters: formatNumberToLocale(`${Math.round(effectiveFix.accuracyMeters)}`),
        }),
        savedAgeText,
      ]
        .filter(Boolean)
        .join(" · ")
    : null;
  // Where the bearing came from, when it is not a live reading: the city by name.
  const placeHelper =
    usesChosenCity && manualLocation
      ? t("compass.source.city", { city: chosenCity })
      : savedAgeText;
  const isNearKaaba = distanceKm !== null && distanceKm < 1;

  const trustText = guidance ? trustLabel(trust, t) : null;
  const spokenGuidance = guidance ? spokenInstruction(guidance, turnStep, t) : null;
  const dialLabel =
    spokenGuidance && trustText
      ? t("a11y.sentences", { first: spokenGuidance, second: trustText.spoken })
      : t("a11y.compass.dial", { count: headingRounded, reference: northReferenceLabel });

  // Settings when the system will not ask again; none while a fix is coming.
  const locationAction = location.isRefreshing
    ? undefined
    : {
        label: t(
          location.needsSettings ? "compass.action.openSettings" : "compass.action.allowLocation"
        ),
        hint: t(
          location.needsSettings
            ? "a11y.compass.openSettingsHint"
            : "a11y.compass.allowLocationHint"
        ),
        onPress: requestLocation,
      };
  const panelKind = blockingIssue ? panelKindFor(blockingIssue) : null;
  const panel =
    blockingIssue && panelKind
      ? {
          kind: panelKind,
          title: t(`compass.issue.${blockingIssue}.title`),
          body:
            blockingIssue === CompassReliabilityIssue.SENSOR_UNAVAILABLE && qiblaBearing !== null
              ? t("compass.noSensor.body")
              : t(`compass.issue.${blockingIssue}.body`),
          // A wait has no way on, and retrying cannot add a missing sensor.
          action:
            panelKind === STATE_PANEL_KIND.ERROR
              ? {
                  label: t("compass.action.retry"),
                  hint: t("a11y.compass.retryHint"),
                  onPress: retrySensor,
                }
              : undefined,
        }
      : null;

  const words =
    guidance && trustText && !panel
      ? { instruction: instructionText(guidance, t), trust: trustText }
      : null;
  // A message takes the dial's place at full width, so it stays over the bearing.
  const beside = large !== null && large.beside && !panel;
  const look = large ? (large.roomy ? LOOK.roomy : LOOK.large) : LOOK.compact;
  const compactGap = words ? "$4" : "$5";
  const largeGap = beside && large.roomy ? "$10" : "$6";

  const scrollContent = { flexGrow: 1, paddingTop: insets.top, paddingBottom: tabBarInset };
  const start = (
    <SkyScrollView
      contentContainerStyle={scrollContent}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled">
      <SkyOccluder column={!beside}>
        <ScreenHeader
          column={!beside}
          title={t(BACK_DESTINATION.COMPASS.title)}
          back={{ to: BACK_DESTINATION.TOOLS }}
          actions={
            hasDetailsPane
              ? undefined
              : [
                  {
                    icon: Info,
                    label: t("compass.details.title"),
                    hint: t("a11y.compass.details"),
                    onPress: openDetails,
                  },
                ]
          }
        />
      </SkyOccluder>

      <ScreenContent
        flex={1}
        fullWidth={beside}
        paddingTop="$4"
        paddingBottom={large ? "$4" : "$8"}
        justifyContent={large ? "center" : undefined}>
        {/* One tree for both ways it runs: a rotation keeps the dial's state. */}
        <VStack
          testID={large ? QIBLA_LARGE_PART.ROOT : undefined}
          flexDirection={beside ? "row" : "column"}
          alignItems="center"
          justifyContent={beside ? "center" : undefined}
          gap={large ? largeGap : compactGap}
          {...(beside ? {} : centredAt(EXPANDED_WIDTH.DIALOG))}>
          {panel ? (
            <VStack width="100%">
              <SkyOccluder>
                <VStack gap="$3">
                  <StatePanel
                    kind={panel.kind}
                    title={panel.title}
                    body={panel.body}
                    action={panel.action}
                  />
                  {blockingIssue === CompassReliabilityIssue.TRUE_NORTH_UNAVAILABLE && (
                    <Box alignSelf="center">
                      <TextAction
                        label={t("compass.action.compassOnly")}
                        hint={t("a11y.compass.compassOnlyHint")}
                        onPress={enableCompassOnly}
                      />
                    </Box>
                  )}
                </VStack>
              </SkyOccluder>
            </VStack>
          ) : (
            <SkyOccluder>
              <Box>
                <PaneDial
                  largeSize={large?.dial}
                  heading={compass.heading}
                  qiblaDirection={qiblaDirection}
                  guidance={guidance}
                  wedgeHalfWidth={guidance ? getQiblaWedgeHalfWidth(trust) : null}
                  reduceMotion={reduceMotion}
                  dimmed={showCalibrate || showHoldFlat}
                  accessibilityLabel={dialLabel}
                  translateDirection={t}
                  headingDirection={headingDirection}
                />
                {showCalibrate && (
                  <CompassOverlay
                    variant={CompassOverlayVariant.CALIBRATE}
                    reduceMotion={reduceMotion}
                    large={large?.largeHint}
                  />
                )}
                {showHoldFlat && (
                  <CompassOverlay
                    variant={CompassOverlayVariant.HOLD_FLAT}
                    reduceMotion={reduceMotion}
                    large={large?.largeHint}
                  />
                )}
              </Box>
            </SkyOccluder>
          )}

          <VStack
            gap={look.body}
            {...(beside ? { flex: 1, maxWidth: QIBLA_LARGE.words } : { width: "100%" })}>
            {/* The dial already speaks these, so readers skip the repeat. */}
            {words && (
              <SkyOccluder style={{ alignSelf: beside ? "flex-start" : "center" }}>
                <VStack
                  alignItems={beside ? "flex-start" : "center"}
                  gap={look.words}
                  accessibilityElementsHidden
                  importantForAccessibility="no-hide-descendants">
                  <Text
                    size={look.headline}
                    fontWeight="600"
                    color="$fg"
                    textAlign={beside ? undefined : "center"}
                    // A second line would move the dial of a centred page.
                    {...(large && !beside ? { numberOfLines: 1, adjustsFontSizeToFit: true } : {})}>
                    {words.instruction}
                  </Text>
                  <HStack>
                    <Pill tone={words.trust.tone} dot={words.trust.dot}>
                      {words.trust.text}
                    </Pill>
                  </HStack>
                </VStack>
              </SkyOccluder>
            )}
            {!panel && <SpokenStatus message={compassPaused ? null : spokenGuidance} />}

            {effectiveFix === null && !panel && (
              <SkyOccluder>
                <Callout
                  tone={CALLOUT_TONE.INFO}
                  body={
                    location.isRefreshing ? t("compass.locating") : t("compass.locationOff.body")
                  }
                  action={locationAction}
                />
              </SkyOccluder>
            )}

            {qiblaText !== null && bearingRounded !== null && (
              <SkyOccluder>
                <VStack gap="$2">
                  <QiblaBearing
                    bearingText={qiblaText}
                    bearingDegrees={bearingRounded}
                    distanceText={distanceText}
                    large={large !== null}
                  />
                  {placeHelper !== null && (
                    <Text size="helper" color="$mutedSky">
                      {placeHelper}
                    </Text>
                  )}
                </VStack>
              </SkyOccluder>
            )}

            {isNearKaaba && (
              <SkyOccluder>
                <Text
                  size={look.headline}
                  fontWeight="600"
                  color="$accentText"
                  textAlign={beside ? undefined : "center"}>
                  {t("compass.nearKaaba")}
                </Text>
              </SkyOccluder>
            )}
          </VStack>
        </VStack>
      </ScreenContent>
    </SkyScrollView>
  );

  // One gate for the pane and the sheet: the compass rows only while it is usable.
  const details: CompassDetailsProps = {
    sensor: isReady
      ? {
          headingText,
          accuracyText: sensorAccuracyText,
          reliabilityText: sensorReliabilityText,
          northReferenceText: northReferenceLabel,
        }
      : null,
    locationText,
    isRefreshing: location.isRefreshing,
    canRefreshLocation: !isScreenshotMode,
    onRefreshLocation: requestLocation,
  };

  const end = hasDetailsPane ? (
    <SkyScrollView contentContainerStyle={scrollContent} keyboardShouldPersistTaps="handled">
      <ScreenContent paddingTop="$4" paddingBottom="$8">
        <SkyOccluder>
          <CompassDetails {...details} secondaryColor="$mutedSky" />
        </SkyOccluder>
      </ScreenContent>
    </SkyScrollView>
  ) : null;

  return (
    <ScreenSky>
      <PanePair start={start} end={end} narrow={NARROW.START} />
      {!hasDetailsPane && (
        // Empty while closed: the sheet re-measures on every content change.
        <CompassDetailsSheet
          open={detailsOpen}
          onOpenChange={setDetailsOpen}
          {...(detailsOpen
            ? details
            : { ...details, sensor: null, locationText: null, isRefreshing: false })}
        />
      )}
    </ScreenSky>
  );
};

export default CompassScreen;
