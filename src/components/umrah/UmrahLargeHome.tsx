import type { ReactNode } from "react";

import { Box } from "@/components/ui/box";
import { Button } from "@/components/ui/button";
import { HStack } from "@/components/ui/hstack";
import { centredAt } from "@/components/ui/expanded";
import { ScreenContent } from "@/components/ui/screen-content";
import { SkyOccluder } from "@/components/ui/sky-background";
import { VStack } from "@/components/ui/vstack";
import { UmrahResumeOnSky, type UmrahResumeProps } from "@/components/umrah/UmrahResumeCard";
import { UmrahRiteCards } from "@/components/umrah/UmrahRiteList";
import { UmrahRiteDrawing } from "@/components/umrah/UmrahRiteDrawing";
import { UMRAH_LARGE } from "@/constants/UmrahLarge";
import { UMRAH_RESUME, type Gender } from "@/enums/umrah";
import type { UmrahLarge } from "@/utils/umrahLarge";

/** Test ids for the large layout's parts. */
export const UMRAH_LARGE_PART = {
  ROOT: "umrah-large",
  DRAWING: "umrah-large-drawing",
  WORDS: "umrah-large-words",
} as const;

type Props = UmrahResumeProps & {
  large: UmrahLarge;
  audience: Gender | null;
  /** The way on; null where the words bring their own choices. */
  action: { label: string; onPress: () => void } | null;
  /** The rows under the rites. */
  children: ReactNode;
};

/** The Umrah home where a large drawing of the rite fits over the four rites. */
export const UmrahLargeHome = ({ large, audience, action, children, ...standing }: Props) => {
  const { beside, column, drawing: room, ring } = large;

  const drawing = (
    <Box testID={UMRAH_LARGE_PART.DRAWING} width={room}>
      <SkyOccluder style={{ alignSelf: "center", width: "100%" }}>
        <UmrahRiteDrawing
          progress={standing.progress}
          audience={audience}
          room={room}
          size={ring}
        />
      </SkyOccluder>
    </Box>
  );
  const words = (
    <SkyOccluder testID={UMRAH_LARGE_PART.WORDS} style={centredAt(UMRAH_LARGE.action)}>
      <UmrahResumeOnSky centred={!beside} {...standing} />
    </SkyOccluder>
  );
  const button = action ? (
    <Box {...centredAt(UMRAH_LARGE.action)}>
      <Button
        size="lg"
        onPress={action.onPress}
        accessibilityRole="button"
        accessibilityLabel={action.label}>
        <Button.Text>{action.label}</Button.Text>
      </Button>
    </Box>
  ) : null;
  // Choices sit under the drawing, as the button does.
  const choices = standing.resume === UMRAH_RESUME.LONG_ABSENCE;

  return (
    <ScreenContent
      testID={UMRAH_LARGE_PART.ROOT}
      maxWidth={column}
      flexGrow={1}
      justifyContent="space-between"
      gap="$section"
      paddingVertical="$group">
      {beside ? (
        <HStack flexGrow={1} alignItems="center" style={{ gap: UMRAH_LARGE.gap }}>
          {drawing}
          <VStack flex={1} minWidth={0} gap="$group">
            {words}
            {button}
          </VStack>
        </HStack>
      ) : (
        <VStack flexGrow={1} justifyContent="space-evenly" gap="$group">
          {choices ? null : words}
          {drawing}
          {choices ? words : null}
          {button}
        </VStack>
      )}
      <VStack gap="$group">
        <UmrahRiteCards progress={standing.progress} />
        {children}
      </VStack>
    </ScreenContent>
  );
};
