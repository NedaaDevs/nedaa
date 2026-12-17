import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { useNavigation, useRoute, useRouter } from "expo-router";
import { CommonActions, useNavigationState } from "expo-router/react-navigation";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { QadaLedger, useBatchSheets } from "@/components/Qada/QadaLedger";
import { ScreenContent } from "@/components/ui/screen-content";
import { ScreenHeader } from "@/components/ui/screen-header";
import { ScreenSky, SkyOccluder, SkyScrollView } from "@/components/ui/sky-background";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { PANES } from "@/constants/Panes";
import { useFoldReady } from "@/hooks/useFold";
import { usePaneLayout } from "@/hooks/usePaneLayout";
import { useScreenshotSeed } from "@/screenshot-mode/useScreenshotSeed";
import { useQadaStore } from "@/stores/qada";

/** What is owed and made up, as a page of its own; the Qada tab opens it from a row. */
const QadaBatches = () => {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const navigation = useNavigation();
  const router = useRouter();
  const { key } = useRoute();
  const { act, add, sheets, open } = useBatchSheets();
  // Where two panes fit, the Qada tab shows the ledger beside its counter.
  const besideCounter = usePaneLayout().panes === PANES.TWO;
  // A pushed page mounts before the stack lists it; it closes once listed.
  const stack = useNavigationState((state) => state);
  // An open sheet keeps the page until it closes, so nothing typed is lost.
  const foldReady = useFoldReady();
  const closing = foldReady && besideCounter && !open;

  useEffect(() => {
    if (!closing || !stack.routes.some((route) => route.key === key)) return;
    // A cold link has nothing below: the Qada tab takes its place.
    if (stack.routes.length === 1) {
      router.replace(BACK_DESTINATION.QADA.href);
      return;
    }
    const onTop = stack.routes[stack.index]?.key === key;
    // Only this route leaves, so a page shown above it stays.
    navigation.dispatch(
      CommonActions.reset({
        ...stack,
        routes: stack.routes.filter((route) => route.key !== key),
        index: stack.index - 1,
      })
    );
    // From the top, the Qada tab shows the ledger beside its counter.
    if (onTop) router.navigate(BACK_DESTINATION.QADA.href);
  }, [closing, stack, key, navigation, router]);

  // The store is empty in screenshot mode, so the seed fills the ledger.
  const screenshotSeed = useScreenshotSeed("qada-batches");
  const seedScreenshotState = useQadaStore((s) => s.seedScreenshotState);
  useEffect(() => {
    if (screenshotSeed) return seedScreenshotState(screenshotSeed);
  }, [screenshotSeed, seedScreenshotState]);

  // Drawn nothing while it closes, so the ledger is never mounted twice.
  if (closing) return null;

  return (
    <ScreenSky>
      <SkyScrollView
        contentContainerStyle={{
          flexGrow: 1,
          paddingTop: insets.top,
          paddingBottom: insets.bottom,
        }}>
        <SkyOccluder column>
          <ScreenHeader
            title={t("qada.home.owedAndMadeUp")}
            back={{ fallback: BACK_DESTINATION.QADA }}
          />
        </SkyOccluder>
        <SkyOccluder column>
          <ScreenContent paddingTop="$2" paddingBottom="$8" gap="$section">
            <QadaLedger onAct={act} onAdd={add} />
          </ScreenContent>
        </SkyOccluder>
      </SkyScrollView>
      {sheets}
    </ScreenSky>
  );
};

export default QadaBatches;
