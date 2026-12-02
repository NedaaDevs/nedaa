import { useTranslation } from "react-i18next";
import { ScrollView } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import { Background } from "@/components/ui/background";
import { ListGroup } from "@/components/ui/list-group";
import { ScreenHeader } from "@/components/ui/screen-header";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { UmrahRecordRow } from "@/components/umrah/UmrahRecordRow";
import { BACK_DESTINATION } from "@/constants/BackDestinations";
import { useUmrahGuideStore } from "@/stores/umrahGuide";

/** Each finished Umrah kept on the device, newest first. */
const UmrahHistoryScreen = () => {
  const { t } = useTranslation();
  const insets = useSafeAreaInsets();
  const history = useUmrahGuideStore((state) => state.history);

  return (
    <Background>
      <ScreenHeader
        variant="bar"
        title={t("umrah.history.title")}
        back={{ fallback: BACK_DESTINATION.UMRAH }}
      />
      <ScrollView contentContainerStyle={{ paddingBottom: insets.bottom }}>
        <VStack padding="$group" paddingBottom="$section">
          {history.length === 0 ? (
            <Text size="sm" typography="body" color="$muted" textAlign="center">
              {t("umrah.history.empty")}
            </Text>
          ) : (
            <ListGroup>
              {history.map((record) => (
                <UmrahRecordRow key={record.id} record={record} />
              ))}
            </ListGroup>
          )}
        </VStack>
      </ScrollView>
    </Background>
  );
};

export default UmrahHistoryScreen;
