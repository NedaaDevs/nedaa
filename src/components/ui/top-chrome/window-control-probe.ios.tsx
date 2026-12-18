import { requireNativeView } from "expo";

import type { WindowControlProbeProps } from "@/components/ui/top-chrome/window-control-probe";

export const WindowControlProbe = requireNativeView<WindowControlProbeProps>("ExpoDiagnostics");
