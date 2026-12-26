import { Box } from "@/components/ui/box";
import { HStack } from "@/components/ui/hstack";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { useUsageCounts } from "@/hooks/useUsageCounts";

/** The counted things as short bullets; the marks are drawn, so none is read aloud. */
export const UsageCounts = () => {
  const { intro, items, without } = useUsageCounts();
  return (
    <VStack flex={1} gap="$1">
      <Text size="sm" color="$mutedSky">
        {intro}
      </Text>
      {items.map((item) => (
        <HStack key={item} gap="$2" alignItems="flex-start">
          <Box
            width="$1"
            height="$1"
            marginTop="$2"
            borderRadius="$pill"
            backgroundColor="$mutedSky"
          />
          <Text size="sm" color="$mutedSky" flex={1}>
            {item}
          </Text>
        </HStack>
      ))}
      <Text size="sm" color="$mutedSky">
        {without}
      </Text>
    </VStack>
  );
};
