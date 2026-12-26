import { useState } from "react";
import { router } from "expo-router";
import { Bug, X } from "lucide-react-native";

import { DaySimulatorButton } from "@/components/today/DaySimulator";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/ui/icon";
import { Pressable } from "@/components/ui/pressable";
import { VStack } from "@/components/ui/vstack";
import { DEBUG_COPY, DEBUG_SCREEN } from "@/constants/DebugScreens";
import { useDebugModeStore } from "@/stores/debugMode";

/** Today's debug options behind one floating button, in debug mode only. */
export const DebugMenu = ({ bottom }: { bottom: number }) => {
  const debug = useDebugModeStore((state) => state.isEnabled);
  const [open, setOpen] = useState(false);
  if (!debug) return null;

  return (
    // Full width, so `flex-end` is the end edge in both directions.
    <VStack
      position="absolute"
      left={0}
      right={0}
      bottom={bottom}
      paddingHorizontal="$4"
      paddingBottom="$2"
      gap="$2"
      alignItems="flex-end"
      pointerEvents="box-none">
      {open ? (
        <VStack
          gap="$2"
          padding="$3"
          borderRadius="$card"
          borderWidth={1}
          borderColor="$accentEdge"
          backgroundColor="$bg">
          <DaySimulatorButton onStart={() => setOpen(false)} />
          {Object.values(DEBUG_SCREEN).map(({ route, href, label }) => (
            <Button
              key={route}
              size="sm"
              intent="outline"
              accessibilityRole="button"
              accessibilityLabel={label}
              onPress={() => {
                setOpen(false);
                router.push(href);
              }}>
              <Button.Text>{label}</Button.Text>
            </Button>
          ))}
        </VStack>
      ) : null}
      <Pressable
        onPress={() => setOpen((shown) => !shown)}
        accessibilityRole="button"
        accessibilityLabel={DEBUG_COPY.TODAY_MENU}
        accessibilityState={{ expanded: open }}
        alignItems="center"
        justifyContent="center"
        borderRadius="$pill"
        borderWidth={1}
        borderColor="$accentEdge"
        backgroundColor="$bg">
        <Icon as={open ? X : Bug} size="md" />
      </Pressable>
    </VStack>
  );
};
