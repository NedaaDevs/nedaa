import { use, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";

import { SideTabsRoomContext } from "@/contexts/SideTabsRoomContext";

/** A ground's content, clear of the side insets and tabs the ground runs under. */
// One view with room or without, so room that arrives late never remounts it.
export const SideRoom = ({ children }: { children?: ReactNode }) => (
  <View style={[styles.fill, use(SideTabsRoomContext)]}>{children}</View>
);

const styles = StyleSheet.create({ fill: { flex: 1 } });
