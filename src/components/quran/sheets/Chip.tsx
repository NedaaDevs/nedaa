import { Pressable } from "react-native";
import { YStack } from "tamagui";
import { Check } from "lucide-react-native";

const Chip = ({
  color,
  on,
  ink,
  label,
  onPress,
}: {
  color: `#${string}`;
  on: boolean;
  ink: `#${string}`;
  label: string;
  onPress: () => void;
}) => (
  <Pressable
    onPress={onPress}
    hitSlop={6}
    accessibilityRole="button"
    accessibilityLabel={label}
    accessibilityState={{ selected: on }}
    style={{ width: 36, height: 36, alignItems: "center", justifyContent: "center" }}>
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
