import { View } from "react-native";

import type { WindowControlProbeProps } from "@/components/ui/top-chrome/window-control-probe";

export const WINDOW_CONTROL_PROBE_ID = "window-control-probe";

export const WindowControlProbe = (props: WindowControlProbeProps) => (
  <View {...props} testID={WINDOW_CONTROL_PROBE_ID} />
);
