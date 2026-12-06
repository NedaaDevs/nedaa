import { useTranslation } from "react-i18next";
import { useRouter } from "expo-router";
import { ScrollView } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { History, Smartphone } from "lucide-react-native";

import { Background } from "@/components/ui/background";
import { Card } from "@/components/ui/card";
import { HStack } from "@/components/ui/hstack";
import { Icon } from "@/components/ui/icon";
import { IconTile, ICON_TILE_TONE } from "@/components/ui/icon-tile";
import { ListGroup } from "@/components/ui/list-group";
import { ScreenContent } from "@/components/ui/screen-content";
import { ScreenHeader } from "@/components/ui/screen-header";
import { StatePanel } from "@/components/ui/state-panel";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { UmrahRecordRow } from "@/components/umrah/UmrahRecordRow";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { useUmrahGuideStore } from "@/stores/umrahGuide";

/** Test ids for the parts tests reach. */
export const UMRAH_HISTORY_PART = { DEVICE: "umrah-history-device" } as const;

/** Each finished Umrah kept on the device, newest first. */
const UmrahHistoryScreen = () => {
  const { t } = useTranslation();
  const router = useRouter();
  const history = useUmrahGuideStore((state) => state.history);
  const failed = useUmrahGuideStore((state) => state.historyFailed);
  const loadHistory = useUmrahGuideStore((state) => state.loadHistory);
  const insets = useSafeAreaInsets();
  const open = (id: string) => router.push({ pathname: "/umrah/record", params: { id } });

  return (
    <Background>
      <ScreenHeader
        variant="bar"
        title={t("umrah.history.title")}
        back={{ fallback: BACK_DESTINATION.UMRAH }}
      />
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom }}>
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
                <UmrahRecordRow key={record.id} record={record} onPress={() => open(record.id)} />
              ))}
            </ListGroup>
          ) : failed ? null : (
            <Empty />
          )}
          <DeviceNote />
        </ScreenContent>
      </ScrollView>
    </Background>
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
      <Text size="sm" typography="helper" color="$muted" textAlign="center">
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
        <Icon as={Smartphone} size="sm" color="$muted" />
        <Text flex={1} size="label" typography="helper" color="$muted">
          {t("umrah.history.device")}
        </Text>
      </HStack>
    </Card>
  );
};

export default UmrahHistoryScreen;
