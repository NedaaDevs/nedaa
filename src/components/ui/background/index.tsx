import { styled, YStack } from "tamagui";

/** The plain ground, for the few screens that must not show the sky. */
export const OpaqueBackground = styled(YStack, {
  name: "OpaqueBackground",
  flex: 1,
  width: "100%",
  height: "100%",
  backgroundColor: "$bg",
});
