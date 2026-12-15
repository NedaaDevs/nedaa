import type { ReactNode } from "react";

import { LIST_ROW_STYLE, LIST_ROW_VARIANT } from "@/components/ui/list-row";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";

/** A row on its own, or a row in a list group's card. */
type ChoiceSettingVariant = typeof LIST_ROW_VARIANT.PLAIN | typeof LIST_ROW_VARIANT.GROUPED;

type Props = {
  title: string;
  summary?: string;
  variant?: ChoiceSettingVariant;
  children: ReactNode;
};

/** A row naming a setting, with its choice full width below. */
export const ChoiceSetting = ({
  title,
  summary,
  variant = LIST_ROW_VARIANT.GROUPED,
  children,
}: Props) => {
  const row = LIST_ROW_STYLE[variant];
  return (
    <VStack gap="$3" {...row.frame}>
      <VStack>
        <Text {...row.title} color="$fg">
          {title}
        </Text>
        {summary ? (
          <Text {...row.status} color="$muted">
            {summary}
          </Text>
        ) : null}
      </VStack>
      {children}
    </VStack>
  );
};
