import { Redirect } from "expo-router";

import { useDebugModeStore } from "@/stores/debugMode";

type BodyModule = typeof import("@/components/dev/DevLockHoldBody");

// Debug mode: holds an App Group database's write lock on demand.
// With debug mode off the route goes home and never requires the body.
const DevLockHold = () => {
  const isDebugEnabled = useDebugModeStore((s) => s.isEnabled);
  if (!isDebugEnabled) return <Redirect href="/" />;
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { default: Body } = require("@/components/dev/DevLockHoldBody") as BodyModule;
  return <Body />;
};

export default DevLockHold;
