import { useEffect, useEffectEvent, useState } from "react";
import { useTranslation } from "react-i18next";
import { useIsFocused, useLocalSearchParams, useRouter } from "expo-router";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { CollectionSessionScreen } from "@/components/athkar/session/CollectionSessionScreen";
import { Box } from "@/components/ui/box";
import { ScreenHeader } from "@/components/ui/screen-header";
import { useHoldBackTitle } from "@/components/ui/screen-header/heldTitles";
import { ScreenSky, SkyOccluder } from "@/components/ui/sky-background";
import { StatePanel } from "@/components/ui/state-panel";
import { SESSION_SOURCE } from "@/constants/AthkarSession";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { useCollectionTitle } from "@/hooks/useCollectionTitle";
import { useInitializeAthkarStores } from "@/hooks/useInitializeAthkarStores";
import { parseCollectionSource } from "@/utils/athkarSessionSource";

/** A saved topic or custom group, read on its own screen above My Athkar. */
const AthkarCollectionRoute = () => {
  const { t } = useTranslation();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const source = parseCollectionSource(useLocalSearchParams());
  const title = useCollectionTitle(source);
  const focused = useIsFocused();
  // A cold start opens here before anything has loaded the collections.
  const { isMyAthkarInit, isCustomInit, myAthkarFailed, customFailed, retry } =
    useInitializeAthkarStores();
  const hisn = source?.kind === SESSION_SOURCE.HISN;
  const loaded = hisn ? isMyAthkarInit : isCustomInit;
  // A load that failed is settled: it shows the error, a retry and a way back.
  const failed = !loaded && (hisn ? myAthkarFailed : customFailed);
  // A retry clears the failure while it loads; the header stays until it ends.
  const [stalled, setStalled] = useState(false);
  if (failed && !stalled) setStalled(true);
  if (loaded && stalled) setStalled(false);
  // A screen opened above this one names it by its title.
  useHoldBackTitle(title);

  const leave = () => {
    if (router.canGoBack()) router.back();
    else router.navigate(BACK_DESTINATION.ATHKAR.href);
  };

  // A collection that is gone closes, once no screen above it is open; one
  // still loading is not gone.
  const gone = source === null || (loaded && title === null);
  const leaveGone = useEffectEvent(leave);
  useEffect(() => {
    if (gone && focused) leaveGone();
  }, [gone, focused]);

  return (
    // The sky runs under the status bar; the screen pads its own top.
    <ScreenSky>
      <SkyOccluder style={{ flex: 1 }}>
        <Box flex={1} paddingTop={insets.top} paddingBottom={insets.bottom}>
          {source && title !== null ? (
            <CollectionSessionScreen source={source} title={title} onBack={leave} />
          ) : failed || (stalled && !loaded) ? (
            <>
              <ScreenHeader
                variant="bar"
                title={t("athkar.myAthkar")}
                back={{ onPress: leave, name: t("athkar.myAthkar") }}
              />
              <Box flex={1} paddingHorizontal="$4" paddingTop="$3">
                {failed ? (
                  <StatePanel
                    title={t("athkar.session.loadError.title")}
                    body={t("athkar.session.loadError.body")}
                    action={{ label: t("common.retry"), onPress: () => void retry() }}
                  />
                ) : (
                  <Box
                    flex={1}
                    accessible
                    accessibilityLabel={t("athkar.loading.initializing")}
                    accessibilityState={{ busy: true }}
                  />
                )}
              </Box>
            </>
          ) : null}
        </Box>
      </SkyOccluder>
    </ScreenSky>
  );
};

export default AthkarCollectionRoute;
