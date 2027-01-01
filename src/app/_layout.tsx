import "@/localization/i18n";

import { useEffect } from "react";
import { Stack, useSegments } from "expo-router";
import { View } from "react-native";
import { isQuranSegments } from "@/utils/safeArea";
import * as SplashScreen from "expo-splash-screen";

import { TamaguiProvider } from "tamagui";
import { useTheme } from "@/components/ui/theme-color";
import { ScreenStatusBar } from "@/components/ui/screen-status-bar";
import tamaguiConfig from "../../tamagui.config";
import { GestureHandlerRootView } from "react-native-gesture-handler";
import { BottomSheetModalProvider } from "@gorhom/bottom-sheet";
import { FontProvider } from "@/contexts/FontContext";
import { RTLProvider } from "@/contexts/RTLContext";

import { BACK_DESTINATION, TAB_GROUP } from "@/constants/BackDestinations";
import { fontLanguageOf } from "@/constants/Fonts";
import { Face } from "@/components/ui/text/face";
import { ROOT_FRAME_ID } from "@/constants/Navigation";
import { ONBOARDING_PATH } from "@/constants/Onboarding";
import { SPLASH_EXIT } from "@/constants/Splash";
import { useAppStore } from "@/stores/app";
import { useQuranStore } from "@/stores/quran";
import { useShownQuranTheme } from "@/hooks/useResolvedQuranTheme";
import { QURAN_THEME_COLORS } from "@/constants/Quran";
import { AlertLaunchContext } from "@/contexts/AlertLaunchContext";
import { LivePhaseContext } from "@/contexts/LivePhaseContext";
import { PhaseContext, usePrayerPhaseSource } from "@/contexts/PhaseContext";
import { SchemeContext } from "@/contexts/SchemeContext";
import type { Phase } from "@/constants/Phase";
import { FoldProvider } from "@/hooks/useFold";
import { useRootAppearance } from "@/hooks/useRootAppearance";
import { ThemeTransitionProvider } from "@/components/ui/theme-transition";

import { ToastHost } from "@/components/ToastHost";
import { ActionsheetOverlay } from "@/components/ui/actionsheet";
import { useAppCovered, useSheetLayerUp } from "@/components/ui/actionsheet/cover";
import { OnboardingGate } from "@/components/onboarding/flow/OnboardingGate";
import { SplashHandover } from "@/components/splash/SplashHandover";
import { historyStackLayout } from "@/components/umrah/UmrahHistoryList";
import { rootScreenLayout } from "@/components/navigation/screen-edge";
import CrashReportPrompt from "@/components/CrashReportPrompt";
import { FeedbackPromptHost } from "@/components/feedback-prompts/FeedbackPromptHost";
import WhatsNewSheet from "@/components/WhatsNewSheet";

import { useInitialSetup } from "@/hooks/useInitialSetup";
import { usePlaceNameRefresh } from "@/hooks/usePlaceNameRefresh";
import { useLoadFonts } from "@/config/fonts";
import { useNotificationListeners } from "@/hooks/useNotificationListeners";
import { useControlScreens } from "@/hooks/useControlScreens";
import { useNotificationResponses } from "@/hooks/useNotificationResponses";
import { useAlarmDeepLink } from "@/hooks/useAlarmDeepLink";
import { useLaunchSource } from "@/hooks/useLaunchSource";
import { useScreenTrail } from "@/hooks/useScreenTrail";
import { useOnboardingPath } from "@/hooks/useOnboardingPath";
import { ScreenshotModeWrapper } from "@/screenshot-mode/ScreenshotModeWrapper";
import { installScreenshotRouter } from "@/screenshot-mode/router";
import { IS_SCREENSHOT_MODE } from "@/screenshot-mode/flag";
import { usePreferencesHydrated } from "@/hooks/usePreferencesHydrated";

import { trackAppSession } from "@/utils/reviewPrompt";
import { registerDevMenu } from "@/utils/devMenu";
import { installCrashHandler } from "@/utils/crashHandler";

import "@/tasks/backgroundRefresh";

/** For Viewing db in dev */
// import { useDrizzleStudio } from "expo-drizzle-studio-plugin";
// import * as SQLite from "expo-sqlite";
// import { ATHKAR_DB_NAME, DB_NAME } from "@/constants/DB";

// const db = SQLite.openDatabaseSync(DB_NAME);

// Before the first render, so an error while the app loads is caught too.
installCrashHandler();

SplashScreen.setOptions(SPLASH_EXIT.FADE);
SplashScreen.preventAutoHideAsync();

function AppShell({ launchedByAlert }: { launchedByAlert: boolean }) {
  const theme = useTheme();
  const { path, alertLaunch } = useOnboardingPath(launchedByAlert);

  const segments = useSegments();
  const isQuranScreen = isQuranSegments(segments);
  const shownQuranTheme = useShownQuranTheme();
  const readerActive = useQuranStore((s) => s.readerActive);
  // The immersive reader is the visible Quran surface (vs. the version/download
  // chrome, which follows the app theme like everything else).
  const readerImmersive = isQuranScreen && readerActive;
  const safeAreaBg = readerImmersive
    ? QURAN_THEME_COLORS[shownQuranTheme].background
    : theme.background.val;
  const showOnboarding = path !== null && !IS_SCREENSHOT_MODE;
  const gatePath = showOnboarding ? path : null;
  const appCovered = useAppCovered();
  const sheetLayerUp = useSheetLayerUp();

  useScreenTrail();
  useNotificationListeners();
  // The first run has no tabs to open; the upgrade path keeps the app mounted.
  useNotificationResponses(gatePath !== ONBOARDING_PATH.FIRST_RUN);
  useControlScreens(gatePath !== ONBOARDING_PATH.FIRST_RUN);
  useAlarmDeepLink();

  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      {/* A binary without FoldProvider's native view draws the unimplemented-view placeholder. */}
      <FoldProvider>
        {/* An open sheet draws the toast in its own layer, so a reader reaches it. */}
        <ActionsheetOverlay value={<ToastHost />}>
          <BottomSheetModalProvider>
            {/* TalkBack skips the app under an open sheet; iOS uses the sheet layer. */}
            {/* Kept native: flattened, it would move the whole app each time a sheet covers it. */}
            <View
              testID={ROOT_FRAME_ID}
              collapsable={false}
              style={{ flex: 1, backgroundColor: safeAreaBg }}
              importantForAccessibility={appCovered ? "no-hide-descendants" : "auto"}>
              <ScreenStatusBar />

              <AlertLaunchContext value={alertLaunch}>
                <OnboardingGate path={gatePath}>
                  <Stack
                    screenOptions={{ headerShown: false }}
                    layout={historyStackLayout}
                    screenLayout={rootScreenLayout}>
                    {/* The Mushaf turns pages by swipe; iOS's back swipe would leave it. */}
                    <Stack.Screen name={TAB_GROUP} options={{ gestureEnabled: false }} />
                    {/* Focus counts by swipes; iOS's edge swipe would close it. */}
                    <Stack.Screen
                      name={BACK_DESTINATION.ATHKAR_FOCUS.route}
                      options={{ gestureEnabled: false }}
                    />
                    {/* Back moves one question; iOS's edge swipe would leave them all. */}
                    <Stack.Screen
                      name={BACK_DESTINATION.FEEDBACK_QUESTIONS.route}
                      options={{ gestureEnabled: false }}
                    />
                  </Stack>
                </OnboardingGate>
                <CrashReportPrompt />
                <FeedbackPromptHost />
              </AlertLaunchContext>
              <WhatsNewSheet />
            </View>
          </BottomSheetModalProvider>
        </ActionsheetOverlay>
        {sheetLayerUp ? null : <ToastHost />}
      </FoldProvider>
    </GestureHandlerRootView>
  );
}

/** The app in the theme it shows; a light/dark flip waits for its dissolve. */
const AppTheme = ({
  livePhase,
  launchedByAlert,
}: {
  livePhase: Phase | undefined;
  launchedByAlert: boolean;
}) => {
  const locale = useAppStore((state) => state.locale);
  const { phase, scheme, theme } = useRootAppearance(livePhase);

  return (
    <PhaseContext value={phase}>
      <LivePhaseContext value={phase}>
        <SchemeContext value={scheme}>
          <TamaguiProvider config={tamaguiConfig} defaultTheme={theme}>
            <Face language={fontLanguageOf(locale)}>
              <RTLProvider>
                <FontProvider>
                  <AppShell launchedByAlert={launchedByAlert} />
                </FontProvider>
              </RTLProvider>
            </Face>
          </TamaguiProvider>
        </SchemeContext>
      </LivePhaseContext>
    </PhaseContext>
  );
};

export default function RootLayout() {
  const hasHydrated = useAppStore((state) => state.hasHydrated);

  const [fontsLoaded, fontError] = useLoadFonts();
  const prefsHydrated = usePreferencesHydrated();
  const launch = useLaunchSource();
  useInitialSetup();
  usePlaceNameRefresh();

  const phase = usePrayerPhaseSource();

  useEffect(() => {
    trackAppSession();
  }, []);

  useEffect(() => {
    registerDevMenu();
  }, []);

  useEffect(() => {
    return installScreenshotRouter();
  }, []);

  // Both persisted stores gate the first frame: the app store carries theme
  // and first-run state; the preferences store carries the text-size preset
  // and offer flag, which must not render as defaults and then reflow.
  const storesReady = (fontsLoaded || fontError) && hasHydrated && prefsHydrated;
  // The launch source decides whether the upgrade path covers the first frame.
  const isReady = storesReady && launch.ready;

  if (!isReady) {
    return null;
  }

  return (
    <ScreenshotModeWrapper>
      <ThemeTransitionProvider>
        <AppTheme livePhase={phase} launchedByAlert={launch.launchedByAlert} />
      </ThemeTransitionProvider>
      {/* Last, so it covers the app. */}
      <SplashHandover fromIcon={launch.fromIcon} phase={phase} />
    </ScreenshotModeWrapper>
  );
}
