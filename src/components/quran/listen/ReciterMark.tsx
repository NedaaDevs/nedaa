import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";

/** The letter's size against the mark's. */
const LETTER_SCALE = 0.44;

type Props = {
  /** The reciter's name in the shown script; its first letter is drawn. */
  name: string;
  size: number;
};

/** A reciter's first letter in a tinted circle, where a photo would sit. */
export const ReciterMark = ({ name, size }: Props) => (
  <VStack
    width={size}
    height={size}
    borderRadius="$pill"
    backgroundColor="$tile"
    borderWidth={1}
    borderColor="$accentLine"
    alignItems="center"
    justifyContent="center"
    flexShrink={0}
    accessibilityElementsHidden
    importantForAccessibility="no-hide-descendants">
    <Text fontSize={Math.round(size * LETTER_SCALE)} fontWeight="600" color="$accent" glyph>
      {Array.from(name.trim())[0] ?? ""}
    </Text>
  </VStack>
);
