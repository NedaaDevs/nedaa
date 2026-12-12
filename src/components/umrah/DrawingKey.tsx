import { useTranslation } from "react-i18next";

import { HStack } from "@/components/ui/hstack";
import { NumberBadge } from "@/components/ui/number-badge";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";

/** One row of a key: its line, after a bold term when it names a place. */
export type DrawingKeyRow = { term?: string; text: string };

/** The numbered list under a drawing; row N explains the drawing's badge N. */
export const DrawingKey = ({ rows }: { rows: readonly DrawingKeyRow[] }) => {
  const { t } = useTranslation();
  return (
    <VStack gap="$2.5">
      {rows.map(({ term, text }, index) => {
        const line = term ? `${t(term)} ${t(text)}` : t(text);
        return (
          <HStack key={text} gap="$3" alignItems="flex-start" accessible accessibilityLabel={line}>
            <NumberBadge n={index + 1} size="md" />
            <Text size="sm" typography="body" color="$fg" flex={1} importantForAccessibility="no">
              {term ? <Text bold>{`${t(term)} `}</Text> : null}
              {t(text)}
            </Text>
          </HStack>
        );
      })}
    </VStack>
  );
};
