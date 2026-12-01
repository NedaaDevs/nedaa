import { useTranslation } from "react-i18next";
import { Check } from "lucide-react-native";

import { Icon } from "@/components/ui/icon";
import { Pressable } from "@/components/ui/pressable";
import { Text } from "@/components/ui/text";
import { QURAN_LISTEN_SIZE, QURAN_LISTEN_TEST_ID } from "@/constants/QuranListen";

/** The check beside the chip's words while it is on. */
const CHECK = 18;

type Props = {
  on: boolean;
  /** Held on while offline: only the device's surahs can play. */
  locked: boolean;
  onToggle: () => void;
};

/** Keeps the surah list to the surahs saved on this device. */
export const OnDeviceChip = ({ on, locked, onToggle }: Props) => {
  const { t } = useTranslation();

  return (
    <Pressable
      testID={QURAN_LISTEN_TEST_ID.FILTER}
      onPress={onToggle}
      disabled={locked}
      flexDirection="row"
      alignItems="center"
      gap="$1.5"
      paddingHorizontal="$3"
      flexShrink={0}
      borderRadius="$chip"
      borderWidth={QURAN_LISTEN_SIZE.CONTROL_BORDER}
      borderColor={on ? "$fg" : "$handle"}
      backgroundColor={on ? "$fg" : "transparent"}
      opacity={locked ? 0.75 : 1}
      accessibilityRole="button"
      accessibilityLabel={t("a11y.quran.listen.onDeviceFilter")}
      accessibilityState={{ selected: on, disabled: locked }}>
      {on ? <Icon as={Check} size={CHECK} color="$bg" /> : null}
      <Text size="md" fontWeight="600" color={on ? "$bg" : "$fg"} numberOfLines={1}>
        {t("quran.listen.onDevice")}
      </Text>
    </Pressable>
  );
};
