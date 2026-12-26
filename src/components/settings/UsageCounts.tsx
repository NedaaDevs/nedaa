import { Box } from "@/components/ui/box";
import { HStack } from "@/components/ui/hstack";
import { Text, type TextProps } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { useUsageCounts } from "@/hooks/useUsageCounts";

/** The text on the sky, where a screen sets no other. */
const ON_SKY = { size: "sm", color: "$mutedSky" } as const;

type Props = { type?: Pick<TextProps, "size" | "fontWeight" | "typography" | "color"> };

/** The counted things as short bullets; the marks are drawn, so none is read aloud. */
export const UsageCounts = ({ type = ON_SKY }: Props) => {
  const { intro, items, without } = useUsageCounts();
  return (
    <VStack gap="$1">
      <Text {...type}>{intro}</Text>
      {items.map((item) => (
        <HStack key={item} gap="$2" alignItems="flex-start">
          <Box
            width="$1"
            height="$1"
            marginTop="$2"
            borderRadius="$pill"
            backgroundColor={type.color}
          />
          <Text {...type} flex={1}>
            {item}
          </Text>
        </HStack>
      ))}
      <Text {...type}>{without}</Text>
    </VStack>
  );
};
