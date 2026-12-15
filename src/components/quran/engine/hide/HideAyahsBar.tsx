import { ListEnd } from "lucide-react-native";
import { useTranslation } from "react-i18next";

import ReaderIcon from "@/components/quran/ReaderIcon";
import { Button } from "@/components/ui/button";
import { DISABLED_OPACITY } from "@/components/ui/button/intents";
import { HStack } from "@/components/ui/hstack";
import { Pressable } from "@/components/ui/pressable";
import { Text } from "@/components/ui/text";
import { useThemeColor } from "@/components/ui/theme-color";

export const HIDE_AYAHS_BAR = "hide-ayahs-bar";

const ICON_SIZE = 16;

type StepProps = { label: string; onPress: () => void; icon?: boolean; off: boolean };

// A soft accent step, filled like the large tray buttons; dimmed while off.
const Step = ({ label, onPress, icon, off }: StepProps) => {
  const accent = useThemeColor("$accentText");
  return (
    <Pressable
      onPress={onPress}
      disabled={off}
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: off }}
      opacity={off ? DISABLED_OPACITY : 1}
      flex={1}
      flexDirection="row"
      alignItems="center"
      justifyContent="center"
      gap="$tight"
      minHeight="$target"
      paddingHorizontal="$inline"
      borderRadius="$pill"
      backgroundColor="$accentSoft">
      {icon ? (
        <ReaderIcon sf="text.append" lucide={ListEnd} size={ICON_SIZE} color={accent} />
      ) : null}
      <Text size="sm" fontWeight="600" color="$accentText" numberOfLines={1} flexShrink={1}>
        {label}
      </Text>
    </Pressable>
  );
};

type Props = {
  onNextWord: () => void;
  onNextAyah: () => void;
  onShowAll: () => void;
  // Every word in view shows; only Show all is left to do here.
  shownHere?: boolean;
};

/** Hide ayahs' row: show the next word or ayah, or every ayah again. */
const HideAyahsBar = ({ onNextWord, onNextAyah, onShowAll, shownHere = false }: Props) => {
  const { t } = useTranslation();
  const showAll = t("quran.hideAyahs.showAll");
  return (
    <HStack testID={HIDE_AYAHS_BAR} gap="$tight" alignItems="center">
      <Step label={t("quran.hideAyahs.nextWord")} onPress={onNextWord} icon off={shownHere} />
      <Step label={t("quran.hideAyahs.nextAyah")} onPress={onNextAyah} off={shownHere} />
      <Button
        size="sm"
        intent="link"
        tone="accent"
        onPress={onShowAll}
        accessibilityLabel={showAll}>
        <Button.Text>{showAll}</Button.Text>
      </Button>
    </HStack>
  );
};

export default HideAyahsBar;
