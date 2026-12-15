import { ListEnd } from "lucide-react-native";
import { use } from "react";
import { useTranslation } from "react-i18next";

import { HidePillBoxContext } from "@/components/quran/engine/hide/pillHeight";
import ReaderIcon from "@/components/quran/ReaderIcon";
import { Button } from "@/components/ui/button";
import { DISABLED_OPACITY } from "@/components/ui/button/intents";
import { HStack } from "@/components/ui/hstack";
import { resolveIconSize } from "@/components/ui/icon/sizing";
import { spaceValue } from "@/components/ui/media";
import { Pressable } from "@/components/ui/pressable";
import { Text } from "@/components/ui/text";
import { useThemeColor } from "@/components/ui/theme-color";

export const HIDE_AYAHS_BAR = "hide-ayahs-bar";

const ICON_SIZE = resolveIconSize("sm");

type StepProps = {
  label: string;
  onPress: () => void;
  icon?: boolean;
  off: boolean;
  // No fill: Show all, beside the two steps in the pill.
  plain?: boolean;
};

// A soft accent step, filled like the large tray buttons; dimmed while off.
// In the pill it draws to the pill's height inside the pill's touch box.
const Step = ({ label, onPress, icon, off, plain = false }: StepProps) => {
  const accent = useThemeColor("$accentText");
  const box = use(HidePillBoxContext);
  const face = (
    <>
      {icon ? (
        <ReaderIcon sf="text.append" lucide={ListEnd} size={ICON_SIZE} color={accent} />
      ) : null}
      <Text size="sm" fontWeight="600" color="$accentText" numberOfLines={1} flexShrink={1}>
        {label}
      </Text>
    </>
  );
  const press = {
    onPress,
    disabled: off,
    accessibilityRole: "button",
    accessibilityLabel: label,
    accessibilityState: { disabled: off },
    opacity: off ? DISABLED_OPACITY : 1,
  } as const;
  if (box !== null) {
    const tight = spaceValue("$tight");
    return (
      <Pressable
        {...press}
        flex={plain ? undefined : 1}
        // The box ends at the frame's foot; past it no finger can reach.
        height={box.height}
        minHeight={box.height}
        paddingTop={box.above + tight}>
        <HStack
          height={box.drawn - 2 * tight}
          alignItems="center"
          justifyContent="center"
          gap="$tight"
          paddingHorizontal="$inline"
          borderRadius="$pill"
          backgroundColor={plain ? undefined : "$accentSoft"}>
          {face}
        </HStack>
      </Pressable>
    );
  }
  return (
    <Pressable
      {...press}
      flex={1}
      flexDirection="row"
      alignItems="center"
      justifyContent="center"
      gap="$tight"
      minHeight="$target"
      paddingHorizontal="$inline"
      borderRadius="$pill"
      backgroundColor="$accentSoft">
      {face}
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
  const inPill = use(HidePillBoxContext) !== null;
  if (inPill) {
    return (
      <HStack testID={HIDE_AYAHS_BAR} gap="$tight" paddingHorizontal="$tight">
        <Step label={t("quran.hideAyahs.nextWord")} onPress={onNextWord} icon off={shownHere} />
        <Step label={t("quran.hideAyahs.nextAyah")} onPress={onNextAyah} off={shownHere} />
        <Step label={showAll} onPress={onShowAll} off={false} plain />
      </HStack>
    );
  }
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
