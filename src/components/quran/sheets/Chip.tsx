import { Pressable } from "react-native";
import { YStack } from "tamagui";
import { Check } from "lucide-react-native";

import { touchBox } from "@/components/ui/pressable/touchPad";

const SIDE = 36;
const FIXED = {
  width: SIDE,
  height: SIDE,
  alignItems: "center",
  justifyContent: "center",
} as const;

const Chip = ({
  color,
  on,
  ink,
  label,
  onPress,
  target = false,
}: {
  color: `#${string}`;
  on: boolean;
  ink: `#${string}`;
  label: string;
  onPress: () => void;
  /** Grows the touch box to the floor; the 36 pt footprint stays. */
  target?: boolean;
}) => (
  <Pressable
    onPress={onPress}
    hitSlop={target ? undefined : 6}
    accessibilityRole="button"
    accessibilityLabel={label}
    accessibilityState={{ selected: on }}
    style={target ? touchBox(SIDE) : FIXED}>
    <YStack
      width={34}
      height={34}
      borderRadius={17}
      borderWidth={on ? 2.5 : 0}
      borderColor={ink}
      alignItems="center"
      justifyContent="center">
      <YStack
        width={25}
        height={25}
        borderRadius={13}
        backgroundColor={color}
        alignItems="center"
        justifyContent="center">
        {on ? <Check size={14} color="#fff" /> : null}
      </YStack>
    </YStack>
  </Pressable>
);

export default Chip;
