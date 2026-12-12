import { useTranslation } from "react-i18next";
import { WifiOff } from "lucide-react-native";

import { HStack } from "@/components/ui/hstack";
import { Icon } from "@/components/ui/icon";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { QURAN_LISTEN_SIZE, QURAN_LISTEN_TEST_ID } from "@/constants/QuranListen";

type Props = {
  /** What still works offline, under the title. */
  body?: string;
};

/** Says Listen is offline; the one renderer for that note on every Listen surface. */
export const OfflineNote = ({ body }: Props) => {
  const { t } = useTranslation();
  const title = t("quran.listen.offline.title");
  return (
    <HStack
      testID={QURAN_LISTEN_TEST_ID.OFFLINE}
      gap="$3"
      alignItems={body ? "flex-start" : "center"}
      paddingVertical="$3"
      paddingHorizontal="$3.5"
      borderRadius="$card"
      backgroundColor="$surface"
      borderWidth={QURAN_LISTEN_SIZE.CONTROL_BORDER}
      borderColor="$handle"
      accessible
      accessibilityRole="summary"
      accessibilityLabel={body ? t("a11y.sentences", { first: title, second: body }) : title}>
      <Icon as={WifiOff} size="md" color="$fg" />
      <VStack flex={1} minWidth={0}>
        <Text size="label" fontWeight="600" color="$fg">
          {title}
        </Text>
        {body ? (
          <Text size="md" color="$muted">
            {body}
          </Text>
        ) : null}
      </VStack>
    </HStack>
  );
};
