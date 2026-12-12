import type { ReactNode } from "react";

import { LIST_ROW_STYLE, LIST_ROW_VARIANT } from "@/components/ui/list-row";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";

const GROUPED = LIST_ROW_STYLE[LIST_ROW_VARIANT.GROUPED];

type Props = { title: string; summary: string; children: ReactNode };

/** A grouped row naming a setting, with its choice full width below. */
export const ChoiceSetting = ({ title, summary, children }: Props) => (
  <VStack gap="$3" {...GROUPED.frame}>
    <VStack>
      <Text {...GROUPED.title} color="$fg">
        {title}
      </Text>
      <Text {...GROUPED.status} color="$muted">
        {summary}
      </Text>
    </VStack>
    {children}
  </VStack>
);
