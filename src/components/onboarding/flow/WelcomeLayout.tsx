import type { ReactNode } from "react";
import { View } from "react-native";

import { OnboardingMark } from "@/components/onboarding/flow/OnboardingMark";
import type { StepProps } from "@/components/onboarding/flow/types";
import { NARROW, PanePair } from "@/components/ui/pane-pair";
import { SkyOccluder, SkyScrollView } from "@/components/ui/sky-background";
import { Text } from "@/components/ui/text";
import { VStack } from "@/components/ui/vstack";
import { PANES } from "@/constants/Panes";
import { usePaneLayout } from "@/hooks/usePaneLayout";

const CENTRED = { flexGrow: 1, justifyContent: "center" } as const;

type Props = Pick<StepProps, "headingRef" | "onHeadingLayout"> & {
  title: string;
  body: string;
  /** The page's ways on, under the heading. */
  children: ReactNode;
};

/** The mark, then the heading, line and ways on; beside it in two panes. */
export const WelcomeLayout = ({ headingRef, onHeadingLayout, title, body, children }: Props) => {
  // Stacked, the columns' padding adds up to one column's padding and gap.
  const paired = usePaneLayout().panes === PANES.TWO;
  return (
    <SkyScrollView contentContainerStyle={CENTRED} showsVerticalScrollIndicator={false}>
      {/* One tree at any width, so a fold or a turn keeps the page. */}
      <PanePair
        narrow={NARROW.STACKED}
        start={
          <VStack
            flexGrow={1}
            justifyContent="center"
            alignItems="center"
            paddingHorizontal="$8"
            paddingTop="$6"
            paddingBottom={paired ? "$6" : 0}>
            <OnboardingMark />
          </VStack>
        }
        end={
          <VStack
            flexGrow={1}
            justifyContent="center"
            alignItems="center"
            paddingHorizontal="$8"
            paddingTop={paired ? "$6" : "$5"}
            paddingBottom="$6"
            gap="$5">
            <SkyOccluder>
              <VStack alignItems="center" gap="$2">
                <View
                  ref={headingRef}
                  onLayout={onHeadingLayout}
                  accessible
                  accessibilityRole="header">
                  <Text size="3xl" bold typography="display" color="$fg" textAlign="center">
                    {title}
                  </Text>
                </View>
                <Text size="lg" typography="body" color="$mutedSky" textAlign="center">
                  {body}
                </Text>
              </VStack>
            </SkyOccluder>

            {children}
          </VStack>
        }
      />
    </SkyScrollView>
  );
};
