import { useEffect } from "react";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { QadaLedger, useBatchSheets } from "@/components/Qada/QadaLedger";
import { ScreenContent } from "@/components/ui/screen-content";
import { ScreenHeader } from "@/components/ui/screen-header";
import { ScreenSky, SkyOccluder, SkyScrollView } from "@/components/ui/sky-background";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { useScreenshotSeed } from "@/screenshot-mode/useScreenshotSeed";
import { useQadaStore } from "@/stores/qada";

/** What is owed and made up, as a page of its own; the Qada tab opens it from a row. */
const QadaBatches = () => {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const { act, add, sheets } = useBatchSheets();

  // The store is empty in screenshot mode, so the seed fills the ledger.
  const screenshotSeed = useScreenshotSeed("qada-batches");
  const seedScreenshotState = useQadaStore((s) => s.seedScreenshotState);
  useEffect(() => {
    if (screenshotSeed) return seedScreenshotState(screenshotSeed);
  }, [screenshotSeed, seedScreenshotState]);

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
