import { Pressable } from "react-native";
import { getTokenValue, YStack } from "tamagui";
import { Check } from "lucide-react-native";

const Chip = ({
  color,
  on,
  ink,
  label,
  onPress,
  target,
}: {
  color: `#${string}`;
  on: boolean;
  ink: `#${string}`;
  label: string;
  onPress: () => void;
  /** The touch box's width in a tiled row, the floor high; none keeps 36 pt. */
  target?: number;
}) => (
  <Pressable
    onPress={onPress}
    hitSlop={target === undefined ? 6 : undefined}
    accessibilityRole="button"
    accessibilityLabel={label}
    accessibilityState={{ selected: on }}
    style={
      target === undefined
        ? { width: 36, height: 36, alignItems: "center", justifyContent: "center" }
        : {
            width: target,
            height: getTokenValue("$target", "size"),
            alignItems: "center",
            justifyContent: "center",
          }
    }>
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
