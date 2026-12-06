import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Pressable } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useIsFocused } from "expo-router";
import { Info, LocateFixed } from "lucide-react-native";
import { useTranslation } from "react-i18next";

import { ScreenHeader } from "@/components/ui/screen-header";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { CompassDetailsSheet } from "@/components/compass/CompassDetailsSheet";
import { CompassDial } from "@/components/compass/CompassDial";
import { CompassIssueCard } from "@/components/compass/CompassIssueCard";
import { CompassOverlay } from "@/components/compass/CompassOverlay";
import { Box } from "@/components/ui/box";
import { HStack } from "@/components/ui/hstack";
import { Icon } from "@/components/ui/icon";
import { ScreenContent } from "@/components/ui/screen-content";
import { ScreenSky, SkyOccluder, SkyScrollView } from "@/components/ui/sky-background";
import { Spinner } from "@/components/ui/spinner";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import {
  CompassLocationSource,
  CompassNorthReference,
  CompassReliabilityIssue,
  type CompassLocationSourceValue,
  type CompassReliabilityIssueValue,
} from "@/enums/compass";
import { LocationMode } from "@/enums/location";
import { useAppVisibility } from "@/hooks/useAppVisibility";
import { useCompass } from "@/hooks/useCompass";
import { useCompassLocation } from "@/hooks/useCompassLocation";
import { useDelayedFlag } from "@/hooks/useDelayedFlag";
import { useHaptic } from "@/hooks/useHaptic";
import { useMinuteClock } from "@/hooks/useMinuteClock";
import { HAPTIC_FEEDBACK } from "@/constants/Haptics";
import { useScreenshotSeed } from "@/screenshot-mode/useScreenshotSeed";
import { useLocationStore } from "@/stores/location";
import type { CompassLocationFix } from "@/types/compass";
import { AppLogger } from "@/utils/appLogger";
import {
  angleDifference,
  calculateBearingUncertaintyDegrees,
  calculateDistanceToMecca,
  calculateQiblaDirection,
  manualLocationToFix,
  canProvideAlignmentFeedback,
  getCalibrationOverlayVisible,
  getCompassSensorReliability,
  getDetentIndex,
  getHeadingReliabilityIssue,
  getNativeCompassReliabilityIssue,
  getQiblaHapticStep,
  getQiblaProximityState,
  getTiltOverlayVisible,
  getTranslatedCompassDirection,
  getTurnDirection,
  type QiblaHapticStep,
  type QiblaProximityState,
} from "@/utils/compass";
import { fixAgeOf } from "@/utils/fixAge";
import { formatNumberToLocale } from "@/utils/number";
import { useFontFamily } from "@/contexts/FontContext";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { useTabBarInset } from "@/hooks/useTabBarInset";

const log = AppLogger.create("compass");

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

const CompassScreen = () => {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const tabBarInset = useTabBarInset();
  const dialFontFamily = useFontFamily("regular");
  const isFocused = useIsFocused();
  const { isActive: isAppActive } = useAppVisibility();
  const now = useMinuteClock();
  const qiblaSeed = useScreenshotSeed("qibla");
  const isScreenshotMode = qiblaSeed !== null;
  const location = useCompassLocation({
    active: isFocused && isAppActive && !isScreenshotMode,
  });
  const hapticSelection = useHaptic(HAPTIC_FEEDBACK.SELECTION);
  const hapticLight = useHaptic(HAPTIC_FEEDBACK.LIGHT);
  const hapticMedium = useHaptic(HAPTIC_FEEDBACK.MEDIUM);
  const reduceMotion = useReducedMotion();
  const [sensorRestartKey, setSensorRestartKey] = useState(0);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [compassOnly, setCompassOnly] = useState(false);
  const previousHapticStep = useRef<QiblaHapticStep>(0);
  const previousDetentIndex = useRef<number | null>(null);
  const locationMode = useLocationStore((state) => state.locationMode);
  const manualLocation = useLocationStore((state) => state.manualLocation);
  const manualChosenAt = useLocationStore((state) => state.manualLocationChosenAt);

  // A chosen city stands in when no device fix is available, so the Qibla still works
  // for someone who never granted location permission. A live fix still wins: it is
  // precise, whereas a city centre is only accurate to a few kilometres. The fix is
  // stamped with when the city was chosen, which keeps it stable across renders — a
  // fix rebuilt every frame would restart the compass sensor.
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

  // A manual stand-in reports as SAVED: usable for a bearing, but not a live reading.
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

  // Compass-only mode is the user's escape hatch when true north cannot be resolved
  // (native heading magnetic and the declination model unavailable): drop the Qibla
  // requirement and show the magnetic dial rather than a blocking card.
  const requiresTrueNorth = effectiveFix !== null && !compassOnly;
  const sensorIssue = getSensorIssue(compass, requiresTrueNorth);

  // Unusable accuracy drives the calibrate overlay, not a blocking card. Any native error
  // that maps to the uncalibrated issue (sensor_unreliable, invalid_accuracy) counts.
  const sensorUnreliable =
    getNativeCompassReliabilityIssue(compass.error) === CompassReliabilityIssue.SENSOR_UNCALIBRATED;
  /* eslint-disable react-hooks/refs -- hysteresis is a pure fn of the ref's own previous value,
     mutated in place during render so each frame sees the latest reading without an extra effect tick */
  const calibrateRawRef = useRef(false);
  calibrateRawRef.current = getCalibrationOverlayVisible(
    compass.accuracyDegrees,
    sensorUnreliable,
    calibrateRawRef.current
  );
  const showCalibrate = useDelayedFlag(calibrateRawRef.current, CALIBRATE_OVERLAY_DELAY_MS);

  const tiltRawRef = useRef(false);
  tiltRawRef.current = getTiltOverlayVisible(compass.tiltDegrees, tiltRawRef.current);
  const showHoldFlat = useDelayedFlag(tiltRawRef.current, TILT_OVERLAY_DELAY_MS) && !showCalibrate;
  /* eslint-enable react-hooks/refs */

  const blockingIssue =
    sensorIssue === CompassReliabilityIssue.SENSOR_UNCALIBRATED ? null : sensorIssue;
  const isStartingSensor = blockingIssue === CompassReliabilityIssue.SENSOR_STARTING;
  const isReady = blockingIssue === null;

  const hasTrueNorth =
    compass.northReference === CompassNorthReference.TRUE ||
    compass.northReference === CompassNorthReference.TRUE_COMPUTED;
  const hasQibla = isReady && effectiveFix !== null && hasTrueNorth;
  const qiblaDirection =
    hasQibla && effectiveFix
      ? calculateQiblaDirection(effectiveFix.latitude, effectiveFix.longitude)
      : null;
  const distanceKm =
    hasQibla && effectiveFix
      ? calculateDistanceToMecca(effectiveFix.latitude, effectiveFix.longitude)
      : null;
  const bearingUncertainty =
    effectiveFix && distanceKm !== null
      ? calculateBearingUncertaintyDegrees(effectiveFix.accuracyMeters, distanceKm * 1_000)
      : 0;
  const canAlign =
    isReady &&
    qiblaDirection !== null &&
    !showCalibrate &&
    canProvideAlignmentFeedback(compass.accuracyDegrees, bearingUncertainty);
  const proximityState: QiblaProximityState = canAlign
    ? getQiblaProximityState(compass.heading, qiblaDirection)
    : "searching";

  // Motion haptics: ambient detent ticks give the dial a notched feel while searching,
  // a light ladder escalates toward the Qibla, and a medium pulse marks the lock. Detents
  // yield to the approach cues near the target so the two never overlap. useHaptic is a
  // no-op when the global haptics preference is off.
  useEffect(() => {
    const active = isReady && compass.isValid && !showCalibrate && !showHoldFlat;
    if (!active) {
      previousHapticStep.current = 0;
      previousDetentIndex.current = null;
      return;
    }

    let nearQibla = false;
    if (canAlign && qiblaDirection !== null) {
      const previousStep = previousHapticStep.current;
      const step = getQiblaHapticStep(
        angleDifference(compass.heading, qiblaDirection),
        previousStep
      );
      previousHapticStep.current = step;
      nearQibla = step > 0;
      if (step > previousStep) void (step >= 3 ? hapticMedium() : hapticLight());
    } else {
      previousHapticStep.current = 0;
    }

    const nextDetent = getDetentIndex(compass.heading, previousDetentIndex.current);
    if (
      !nearQibla &&
      previousDetentIndex.current !== null &&
      nextDetent !== previousDetentIndex.current
    ) {
      void hapticSelection();
    }
    previousDetentIndex.current = nextDetent;
  }, [
    canAlign,
    compass.heading,
    compass.isValid,
    hapticLight,
    hapticMedium,
    hapticSelection,
    isReady,
    qiblaDirection,
    showCalibrate,
    showHoldFlat,
  ]);

  const reliabilityKey = `${locationSource}:${blockingIssue ?? "ready"}:${showCalibrate}:${compass.source}:${compass.northReference}`;
  const previousReliabilityKey = useRef<string | null>(null);
  useEffect(() => {
    if (previousReliabilityKey.current === reliabilityKey) return;
    previousReliabilityKey.current = reliabilityKey;
    log.i(
      "Reliability",
      `state=${blockingIssue ?? "ready"} calibrateOverlay=${showCalibrate} location=${locationSource} source=${compass.source} northReference=${compass.northReference}`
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

  const turnDirection =
    qiblaDirection === null ? null : getTurnDirection(compass.heading, qiblaDirection);
  const hintText =
    proximityState === "aligned"
      ? t("compass.facingQibla")
      : turnDirection === "right"
        ? t("compass.hint.turnRight")
        : turnDirection === "left"
          ? t("compass.hint.turnLeft")
          : "";

  const headingRounded = Math.round(compass.heading) % 360;
  const headingText = `${formatNumberToLocale(`${headingRounded}`)}° ${getTranslatedCompassDirection(compass.heading, t)}`;
  const northReferenceLabel = t(
    compass.northReference === CompassNorthReference.MAGNETIC
      ? "compass.northReference.magnetic"
      : compass.northReference === CompassNorthReference.TRUE_COMPUTED
        ? "compass.northReference.trueComputed"
        : "compass.northReference.true"
  );
  const sensorAccuracyText =
    compass.accuracyDegrees !== null && Number.isFinite(compass.accuracyDegrees)
      ? t("compass.accuracyDegrees", {
          degrees: formatNumberToLocale(`${Math.round(compass.accuracyDegrees)}`),
        })
      : t("compass.accuracyUnknown");
  const sensorReliabilityText = t(
    `compass.sensorReliability.${getCompassSensorReliability(compass.accuracyDegrees)}`
  );
  const distanceText =
    distanceKm === null
      ? null
      : `${formatNumberToLocale(`${Math.round(distanceKm)}`)} ${t("compass.km")}`;
  const qiblaText =
    qiblaDirection === null
      ? null
      : `${formatNumberToLocale(`${Math.round(qiblaDirection) % 360}`)}° ${getTranslatedCompassDirection(qiblaDirection, t)}`;
  const savedAge =
    effectiveFix && locationSource === CompassLocationSource.SAVED
      ? fixAgeOf(effectiveFix.timestamp, now.getTime())
      : null;
  const locationText = effectiveFix
    ? [
        t("compass.locationAccuracyMeters", {
          meters: formatNumberToLocale(`${Math.round(effectiveFix.accuracyMeters)}`),
        }),
        savedAge ? t(`compass.locationSavedAge.${savedAge.unit}`, { count: savedAge.count }) : null,
      ]
        .filter(Boolean)
        .join(" · ")
    : null;
  const isNearKaaba = distanceKm !== null && distanceKm < 1;
  const showOverlay = showCalibrate || showHoldFlat;

  return (
    <ScreenSky>
      <SkyScrollView
        contentContainerStyle={{ flexGrow: 1, paddingTop: insets.top, paddingBottom: tabBarInset }}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled">
        <SkyOccluder column>
          <ScreenHeader title={t("compass.title")} back={{ to: BACK_DESTINATION.TOOLS }} />
        </SkyOccluder>

        <ScreenContent
          flex={1}
          width="100%"
          alignItems="center"
          justifyContent="center"
          gap="$5"
          paddingTop="$4"
          paddingBottom="$8">
          {isStartingSensor ? (
            <SkyOccluder>
              <VStack alignItems="center" gap="$4" accessibilityLiveRegion="polite">
                <Spinner size="large" />
                <Text color="$mutedSky" textAlign="center">
                  {t("compass.issue.sensor_starting.body")}
                </Text>
              </VStack>
            </SkyOccluder>
          ) : blockingIssue ? (
            <SkyOccluder>
              <CompassIssueCard
                title={t(`compass.issue.${blockingIssue}.title`)}
                body={t(`compass.issue.${blockingIssue}.body`)}
                action="retry"
                onAction={retrySensor}
                secondaryAction={
                  blockingIssue === CompassReliabilityIssue.TRUE_NORTH_UNAVAILABLE
                    ? "compassOnly"
                    : null
                }
                onSecondaryAction={enableCompassOnly}
              />
            </SkyOccluder>
          ) : (
            <>
              <SkyOccluder>
                <Text
                  color={proximityState === "aligned" ? "$primary" : "$mutedSky"}
                  size="lg"
                  fontWeight={proximityState === "aligned" ? "700" : "500"}
                  minHeight={28}
                  accessibilityLiveRegion="polite">
                  {hintText}
                </Text>
              </SkyOccluder>

              <SkyOccluder>
                <Box>
                  <CompassDial
                    fontFamily={dialFontFamily}
                    heading={compass.heading}
                    qiblaDirection={qiblaDirection}
                    proximityState={proximityState}
                    reduceMotion={reduceMotion}
                    dimmed={showOverlay}
                    accessibilityLabel={t("a11y.compass.dial", {
                      count: headingRounded,
                      reference: northReferenceLabel,
                    })}
                    translateDirection={t}
                  />
                  {showCalibrate && (
                    <CompassOverlay variant="calibrate" reduceMotion={reduceMotion} />
                  )}
                  {showHoldFlat && (
                    <CompassOverlay variant="holdFlat" reduceMotion={reduceMotion} />
                  )}
                </Box>
              </SkyOccluder>

              {distanceText !== null && (
                <SkyOccluder>
                  <Text color="$mutedSky" size="sm">
                    {distanceText.concat(" · ", t("compass.details.distance"))}
                  </Text>
                </SkyOccluder>
              )}

              {effectiveFix === null && (
                <SkyOccluder>
                  <Pressable
                    onPress={requestLocation}
                    disabled={location.isRefreshing}
                    accessibilityRole="button"
                    accessibilityLabel={t("a11y.compass.enableLocation")}
                    style={{ minHeight: 44, justifyContent: "center" }}>
                    <HStack alignItems="center" gap="$2">
                      {location.isRefreshing ? (
                        <Spinner size="small" />
                      ) : (
                        <Icon as={LocateFixed} size="sm" color="$primary" />
                      )}
                      <Text color="$primary" size="md" fontWeight="600">
                        {location.isRefreshing
                          ? t("compass.locating")
                          : t("compass.enableLocation")}
                      </Text>
                    </HStack>
                  </Pressable>
                </SkyOccluder>
              )}

              {isNearKaaba && (
                <SkyOccluder>
                  <Text color="$primary" size="lg" bold textAlign="center">
                    {t("compass.nearKaaba")}
                  </Text>
                </SkyOccluder>
              )}

              <SkyOccluder>
                <Pressable
                  onPress={openDetails}
                  accessibilityRole="button"
                  accessibilityLabel={t("compass.details.title")}
                  accessibilityHint={t("a11y.compass.details")}
                  style={{
                    minWidth: 44,
                    minHeight: 44,
                    alignItems: "center",
                    justifyContent: "center",
                  }}>
                  <Icon as={Info} size="md" color="$mutedSky" />
                </Pressable>
              </SkyOccluder>
            </>
          )}
        </ScreenContent>
      </SkyScrollView>

      {/* Freeze content while closed: the fit-mode sheet re-measures on content change, and these
          strings would otherwise churn on every sensor sample. */}
      <CompassDetailsSheet
        open={detailsOpen}
        onOpenChange={setDetailsOpen}
        headingText={detailsOpen ? headingText : ""}
        qiblaText={detailsOpen ? qiblaText : null}
        distanceText={detailsOpen ? distanceText : null}
        sensorAccuracyText={detailsOpen ? sensorAccuracyText : ""}
        sensorReliabilityText={detailsOpen ? sensorReliabilityText : ""}
        northReferenceText={detailsOpen ? northReferenceLabel : ""}
        locationText={detailsOpen ? locationText : null}
        isRefreshing={detailsOpen ? location.isRefreshing : false}
        canRefreshLocation={!isScreenshotMode}
        onRefreshLocation={requestLocation}
      />
    </ScreenSky>
  );
};

export default CompassScreen;
