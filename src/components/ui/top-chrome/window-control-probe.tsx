import type { NativeSyntheticEvent, ViewProps } from "react-native";

export type WindowControlClearance = { left: number; right: number };

export type WindowControlProbeProps = ViewProps & {
  onClearanceChange: (event: NativeSyntheticEvent<WindowControlClearance>) => void;
};

export const WindowControlProbe = (_props: WindowControlProbeProps) => null;
