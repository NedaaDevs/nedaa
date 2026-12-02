import { useTranslation } from "react-i18next";

import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Text } from "@/components/ui/text";
import { QURAN_LISTEN_TEST_ID } from "@/constants/QuranListen";

type Props = { onOpen: () => void };

/** In place of the reciter line until a reciter is chosen. */
export const FirstVisitCard = ({ onOpen }: Props) => {
  const { t } = useTranslation();
  return (
    <Card testID={QURAN_LISTEN_TEST_ID.FIRST_VISIT} gap="$2">
      <Text size="lg" fontWeight="700" color="$fg" accessibilityRole="header">
        {t("quran.listen.reciterSheet.title")}
      </Text>
      <Text size="md" color="$muted">
        {t("quran.listen.firstVisit.help")}
      </Text>
      <Button
        action="primary"
        variant="solid"
        marginTop="$2"
        onPress={onOpen}
        accessibilityRole="button"
        accessibilityLabel={t("quran.listen.firstVisit.action")}>
        <Button.Text>{t("quran.listen.firstVisit.action")}</Button.Text>
      </Button>
    </Card>
  );
};
