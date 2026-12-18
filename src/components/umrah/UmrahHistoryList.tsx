import {
  createContext,
  use,
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentProps,
  type ReactNode,
} from "react";
import { useIsFocused, useRoute, type Stack } from "expo-router";
import type { NativeScrollEvent, NativeSyntheticEvent, ScrollViewInstance } from "react-native";
import { useTranslation } from "react-i18next";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { History, Smartphone } from "lucide-react-native";

import { Box } from "@/components/ui/box";
import { Card } from "@/components/ui/card";
import { HStack } from "@/components/ui/hstack";
import { Icon } from "@/components/ui/icon";
import { IconTile, ICON_TILE_TONE } from "@/components/ui/icon-tile";
import { ListGroup } from "@/components/ui/list-group";
import { ScreenContent } from "@/components/ui/screen-content";
import { ScreenHeader } from "@/components/ui/screen-header";
import { SkyOccluder, SkyScrollView } from "@/components/ui/sky-background";
import { StatePanel } from "@/components/ui/state-panel";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { UmrahRecordRow } from "@/components/umrah/UmrahRecordRow";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { BelowFixedBar } from "@/contexts/UnderStatusBarContext";
import { OpenBesideContext, useOpenDetail } from "@/hooks/useOpenDetail";
import { useUmrahGuideStore } from "@/stores/umrahGuide";

/** Test ids for the parts tests reach. */
export const UMRAH_HISTORY_PART = {
  DEVICE: "umrah-history-device",
  SCROLL: "umrah-history-scroll",
} as const;

/** Test id of the prompt that fills the page pane before a record opens. */
export const UMRAH_HISTORY_FIRST = "umrah-history-first";

const { UMRAH, UMRAH_RECORD } = BACK_DESTINATION;

type HistoryOffset = { y: number; source: symbol };
const HistoryOffsets = createContext<Map<string, HistoryOffset> | null>(null);
type StackLayout = NonNullable<ComponentProps<typeof Stack>["layout"]>;

export const historyStackLayout: StackLayout = ({ state, children }) => (
  <HistoryOffsetOwner routes={state.routes}>{children}</HistoryOffsetOwner>
);

const HistoryOffsetOwner = ({
  routes,
  children,
}: {
  routes: readonly { key: string }[];
  children: ReactNode;
}) => {
  const [offsets] = useState(() => new Map<string, HistoryOffset>());
  useEffect(() => {
    for (const key of offsets.keys()) {
      if (!routes.some((route) => route.key === key)) offsets.delete(key);
    }
  }, [offsets, routes]);
  return <HistoryOffsets value={offsets}>{children}</HistoryOffsets>;
};

const useHistoryScroll = (key: string | undefined) => {
  const offsets = use(HistoryOffsets);
  const focused = useIsFocused();
  const view = useRef<ScrollViewInstance>(null);
  const [source] = useState(() => Symbol());
  const restore = useCallback(() => {
    if (!focused || !key || !view.current) return;
    const offset = offsets?.get(key);
    if (offset && offset.source !== source) {
      view.current.scrollTo({ y: offset.y, animated: false });
    }
  }, [focused, key, offsets, source]);
  useLayoutEffect(restore, [restore]);

  const remember = ({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) => {
    if (!focused || !key) return;
    offsets?.set(key, { y: nativeEvent.contentOffset.y, source });
  };
  return { view, restore, remember };
};

/** Each finished Umrah kept on the device, newest first. */
export const UmrahHistoryList = () => {
  const { t } = useTranslation();
  const openDetail = useOpenDetail();
  const beside = use(OpenBesideContext);
  const route = useRoute();
  const { view, restore, remember } = useHistoryScroll(beside ? beside.listKey : route.key);
  const history = useUmrahGuideStore((state) => state.history);
  const failed = useUmrahGuideStore((state) => state.historyFailed);
  const loadHistory = useUmrahGuideStore((state) => state.loadHistory);
  const insets = useSafeAreaInsets();
  const isOpen = (id: string) =>
    beside?.open.route === UMRAH_RECORD.route && beside.open.params.id === id;

  return (
    <>
      <Box paddingTop={insets.top}>
        <SkyOccluder>
          <ScreenHeader variant="bar" title={t("umrah.history.title")} back={{ fallback: UMRAH }} />
        </SkyOccluder>
      </Box>
      <BelowFixedBar>
        <SkyScrollView
          ref={view}
          onScrollEndDrag={remember}
          onMomentumScrollEnd={remember}
          onContentSizeChange={restore}
          testID={UMRAH_HISTORY_PART.SCROLL}
          contentContainerStyle={{ paddingBottom: insets.bottom }}>
          <SkyOccluder column>
            <ScreenContent gap="$group" paddingTop="$2" paddingBottom="$section">
              {failed ? (
                <StatePanel
                  title={t("umrah.history.loadFailedTitle")}
                  body={t("umrah.history.loadFailedBody")}
                  action={{ label: t("umrah.finish.tryAgain"), onPress: loadHistory }}
                />
              ) : null}
              {history.length > 0 ? (
                <ListGroup>
                  {history.map((record) => (
                    <UmrahRecordRow
                      key={record.id}
                      record={record}
                      selected={isOpen(record.id)}
                      onPress={() => openDetail(UMRAH_RECORD, { id: record.id })}
                    />
                  ))}
                </ListGroup>
              ) : failed ? null : (
                <Empty />
              )}
              <DeviceNote />
            </ScreenContent>
          </SkyOccluder>
        </SkyScrollView>
      </BelowFixedBar>
    </>
  );
};

/** Whether any finished Umrah is listed to open. */
export const useHasUmrahHistory = () => useUmrahGuideStore((state) => state.history.length > 0);

/** What fills the page pane beside the list until a record opens. */
export const UmrahHistoryFirst = () => {
  const { t } = useTranslation();
  return (
    <VStack
      testID={UMRAH_HISTORY_FIRST}
      flex={1}
      alignItems="center"
      justifyContent="center"
      gap="$2"
      paddingHorizontal="$4">
      <Icon as={History} size="lg" color="$mutedSky" />
      <Text size="sm" typography="helper" color="$mutedSky" textAlign="center">
        {t("umrah.history.choose")}
      </Text>
    </VStack>
  );
};

/** What will appear here, before the first Umrah is kept. */
const Empty = () => {
  const { t } = useTranslation();
  return (
    <VStack alignItems="center" gap="$2" paddingVertical="$8" paddingHorizontal="$4">
      <IconTile icon={History} tone={ICON_TILE_TONE.ACCENT} />
      <Text size="md" bold color="$fg" textAlign="center" accessibilityRole="header">
        {t("umrah.history.emptyTitle")}
      </Text>
      <Text size="sm" typography="helper" color="$mutedSky" textAlign="center">
        {t("umrah.history.emptyBody")}
      </Text>
    </VStack>
  );
};

/** Where past Umrahs are kept: on this device, never sent. */
const DeviceNote = () => {
  const { t } = useTranslation();
  return (
    <Card variant="outline" testID={UMRAH_HISTORY_PART.DEVICE}>
      <HStack gap="$2" alignItems="flex-start">
        <Icon as={Smartphone} size="sm" color="$mutedSky" />
        <Text flex={1} size="label" typography="helper" color="$mutedSky">
          {t("umrah.history.device")}
        </Text>
      </HStack>
    </Card>
  );
};
