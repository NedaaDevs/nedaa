import { useTranslation } from "react-i18next";
import { ChevronDown } from "lucide-react-native";

import { ReciterMark } from "@/components/quran/listen/ReciterMark";
import { HStack } from "@/components/ui/hstack";
import { Icon } from "@/components/ui/icon";
import { Pressable } from "@/components/ui/pressable";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { QURAN_LISTEN_SIZE, QURAN_LISTEN_TEST_ID } from "@/constants/QuranListen";

type Props = {
  /** The reciter's name, or null while the manifest is read. */
  name: string | null;
  /** The recitation style's label, such as Murattal. */
  style: string | null;
  onChange: () => void;
};

/** The chosen reciter and the way to change it. */
export const ReciterLine = ({ name, style, onChange }: Props) => {
  const { t } = useTranslation();
  const value = [name, style].filter(Boolean).join(" · ");

  return (
    <Pressable
      testID={QURAN_LISTEN_TEST_ID.RECITER}
      onPress={onChange}
      minHeight={QURAN_LISTEN_SIZE.RECITER_MIN_HEIGHT}
      flexDirection="row"
      alignItems="center"
      gap="$3"
      paddingHorizontal="$3"
      paddingVertical="$2"
      borderRadius="$control"
      borderWidth={QURAN_LISTEN_SIZE.CONTROL_BORDER}
      borderColor="$handle"
      backgroundColor="$surface"
      pressStyle={{ backgroundColor: "$pressed" }}
      accessibilityRole="button"
      accessibilityLabel={
        name
          ? t("a11y.quran.listen.reciterControl", { name, style: style ?? "" })
          : t("quran.listen.reciterLabel")
      }
      accessibilityHint={t("a11y.quran.listen.changeReciterHint")}>
      {name ? <ReciterMark name={name} size={QURAN_LISTEN_SIZE.RECITER_MARK} /> : null}
      <VStack flex={1} minWidth={0}>
        <Text size="helper" fontWeight="500" color="$muted">
          {t("quran.listen.reciterLabel")}
        </Text>
        <Text size="lg" fontWeight="600" color="$fg" numberOfLines={1}>
          {value}
        </Text>
      </VStack>
      <HStack alignItems="center" gap="$1" flexShrink={0}>
        <Text size="label" fontWeight="600" color="$accent">
          {t("quran.listen.changeReciter")}
        </Text>
        <Icon as={ChevronDown} size="sm" color="$accent" />
      </HStack>
    </Pressable>
  );
};
