import { useTranslation } from "react-i18next";
import type { LucideIcon } from "lucide-react-native";

import { Icon } from "@/components/ui/icon";
import { ScreenContent } from "@/components/ui/screen-content";
import { SkyOccluder } from "@/components/ui/sky-background";
import { Text } from "@/components/ui/text";
import { QURAN_LISTEN_TEST_ID } from "@/constants/QuranListen";

type Props = { icon: LucideIcon; title: string; body: string };

/** A centred note in place of rows: an icon, a title and a line of help. */
export const ListNote = ({ icon, title, body }: Props) => {
  const { t } = useTranslation();
  return (
    <SkyOccluder column>
      <ScreenContent
        testID={QURAN_LISTEN_TEST_ID.EMPTY}
        alignItems="center"
        gap="$2"
        paddingTop="$9"
        paddingBottom="$section"
        accessible
        accessibilityLabel={t("a11y.sentences", { first: title, second: body })}>
        <Icon as={icon} size="lg" color="$mutedSky" />
        <Text size="xl" fontWeight="700" color="$fg" textAlign="center">
          {title}
        </Text>
        <Text size="label" color="$mutedSky" textAlign="center">
          {body}
        </Text>
      </ScreenContent>
    </SkyOccluder>
  );
};
