import { TriangleAlert } from "lucide-react-native";

import { Box } from "@/components/ui/box";
import { HStack } from "@/components/ui/hstack";
import { Icon } from "@/components/ui/icon";
import { SpokenStatus } from "@/components/ui/live-region";
import { Text } from "@/components/ui/text";

export const ERROR_LINE_PART = { ICON: "error-line-icon" } as const;

type Props = {
  /** What went wrong and what can be done instead. */
  message: string;
  /** Also says the message to a screen reader as it appears or changes. */
  announce?: boolean;
  testID?: string;
};

/** A warning sign beside a sentence: the problem shown in words, not colour. */
export const ErrorLine = ({ message, announce = false, testID }: Props) => (
  <HStack testID={testID} gap="$1.5" alignItems="flex-start">
    <Box testID={ERROR_LINE_PART.ICON} marginTop="$0.5">
      <Icon as={TriangleAlert} size="md" color="$warn" />
    </Box>
    <Text size="md" fontWeight="500" color="$fg" flex={1} selectable>
      {message}
    </Text>
    {announce && <SpokenStatus message={message} />}
  </HStack>
);
