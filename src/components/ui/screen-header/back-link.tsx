import { ChevronLeft, ChevronRight } from "lucide-react-native";

import { useRTL } from "@/contexts/RTLContext";
import { Icon } from "@/components/ui/icon";
import { Pressable } from "@/components/ui/pressable";
import { Text } from "@/components/ui/text";

type Props = {
  onPress: () => void;
  /** What a reader says; the caller translates it. */
  label: string;
  /** The destination's name, shown beside the arrow. */
  name?: string;
};

export const BACK_LINK_START_MARGIN = "$-1.5";

/** A back arrow pointing to the start edge, with the place it returns to. */
export const BackLink = ({ onPress, label, name }: Props) => {
  const { isRTL } = useRTL();
  const Chevron = isRTL ? ChevronRight : ChevronLeft;
  return (
    <Pressable
      onPress={onPress}
      accessibilityLabel={label}
      flexDirection="row"
      alignItems="center"
      gap="$0.5"
      flexShrink={1}
      // The chevron's side bearing hangs outside the title's column.
      marginStart={BACK_LINK_START_MARGIN}>
      <Icon as={Chevron} size="lg" color="$accentText" />
      {name && (
        // A long name truncates on one line rather than push the row's other controls.
        <Text size="label" fontWeight="600" color="$accentText" numberOfLines={1} flexShrink={1}>
          {name}
        </Text>
      )}
    </Pressable>
  );
};
