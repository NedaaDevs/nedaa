import type { SFSymbol } from "expo-symbols";
import { AudioLines, BookOpen, Undo2, type LucideIcon } from "lucide-react-native";

import ReaderIcon from "@/components/quran/ReaderIcon";
import { ICON_SIZES } from "@/components/ui/icon/sizing";
import { Material, MATERIAL } from "@/components/ui/material";
import { Pressable } from "@/components/ui/pressable";
import { Text } from "@/components/ui/text";
import { useThemeColor } from "@/components/ui/theme-color";

type ReturnIcon = { sf: SFSymbol; lucide: LucideIcon };

// The icon of each place a pill returns to.
export const RETURN_ICON = {
  RECITATION: { sf: "waveform", lucide: AudioLines },
  PAGE: { sf: "arrow.uturn.backward", lucide: Undo2 },
  PLACE: { sf: "book", lucide: BookOpen },
} as const satisfies Record<string, ReturnIcon>;

type ReturnPillProps = {
  // Names the place a press returns to.
  label: string;
  icon: ReturnIcon;
  onPress: () => void;
};

/** A pill over the page that returns the reader to a place they left. */
const ReturnPill = ({ label, icon, onPress }: ReturnPillProps) => {
  const ink = useThemeColor("$accent");
  return (
    <Material material={MATERIAL.BAR} radius="$pill" ring alignSelf="center">
      <Pressable
        onPress={onPress}
        accessibilityRole="button"
        accessibilityLabel={label}
        flexDirection="row"
        alignItems="center"
        gap="$tight"
        paddingHorizontal="$group">
        <ReaderIcon sf={icon.sf} lucide={icon.lucide} size={ICON_SIZES.md} color={ink} />
        <Text size="sm" fontWeight="600" color="$fg" numberOfLines={1}>
          {label}
        </Text>
      </Pressable>
    </Material>
  );
};

export default ReturnPill;
